"""
浏览器端验收：真实点击走完三幕，检查场景切换、选择、指标变化与结局。
前置：在仓库根目录运行 `python -m http.server 8765 --directory prototype/drama`。
运行：python prototype/drama/verify-browser.py
"""

from pathlib import Path
import os
import sys

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8765"
ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / ".screenshots"
CHROMIUM_CANDIDATES = [os.environ.get("PLAYWRIGHT_CHROMIUM_PATH")]

# 走向 A 结局的选择序列：第一幕 A/A，第二幕 坦白/折中，第三幕 倾听/尊重
CHOICES = [0, 0, 1, 0, 0, 0]

passes = []
failures = []
console_errors = []


def check(condition, message):
    if condition:
        passes.append(message)
    else:
        failures.append(message)


def chromium_executable():
    for candidate in CHROMIUM_CANDIDATES:
        if candidate and Path(candidate).exists():
            return candidate

    browser_root = Path.home() / "AppData" / "Local" / "ms-playwright"
    for candidate in sorted(browser_root.glob("chromium-*/chrome-win64/chrome.exe"), reverse=True):
        if candidate.exists():
            return str(candidate)
    return None


def main():
    SHOTS.mkdir(exist_ok=True)

    with sync_playwright() as playwright:
        executable = chromium_executable()
        launch_options = {"executable_path": executable} if executable else {}
        browser = playwright.chromium.launch(**launch_options)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)

        page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)
        page.on("pageerror", lambda error: console_errors.append(str(error)))

        page.goto(URL, wait_until="networkidle")
        page.wait_for_selector("#cover")
        check(page.locator(".cover-title").inner_text() == "都是为你好", "封面标题正确")
        check(page.locator(".cover-acts article").count() == 3, "封面展示三幕")
        page.screenshot(path=str(SHOTS / "drama_cover.png"))

        page.click("#startBtn")
        page.wait_for_selector("#cover.is-hidden", state="attached")
        page.wait_for_timeout(500)

        check(page.evaluate("document.body.dataset.scene") == "dining", "第一幕进入餐桌场景")
        check(page.locator("#speaker").inner_text() == "旁白", "首个节点为旁白")

        image_loaded = page.evaluate("""async () => {
          const urls = [
            './assets/scenes/act1_dining.jpg',
            './assets/scenes/act2_bedroom.jpg',
            './assets/scenes/act3_living.jpg',
            './assets/characters/mom_body.png',
            './assets/characters/xiaoyu_body.png'
          ];
          return await Promise.all(urls.map((url) => new Promise((resolve) => {
            const image = new Image();
            image.onload = () => resolve(image.naturalWidth > 0);
            image.onerror = () => resolve(false);
            image.src = url;
          })));
        }""")
        check(all(image_loaded), f"Flow 场景图与人物头像全部加载成功（{image_loaded}）")
        check(page.locator('.scene-photo[data-photo="dining"]').is_visible(), "第一幕使用 Flow 餐桌场景图")

        for _ in range(10):
            if page.locator("#speaker").inner_text() == "妈妈":
                break
            page.locator("#dialoguePanel").click(position={"x": 46, "y": 36})
            page.wait_for_timeout(130)

        check(page.locator("#speaker").inner_text() == "妈妈", "对白推进到妈妈发言")
        check(page.locator(".character").count() == 2, "场景内完整呈现两位人物立绘")
        check(page.locator(".character-mom").is_visible() and page.locator(".character-child").is_visible(),
              "妈妈与小宇立绘均在场景中可见")
        check(page.locator(".character-mom.is-speaking").count() == 1, "妈妈发言时立绘进入说话状态")

        mom_box = page.locator(".character-mom").bounding_box()
        before_left = page.locator(".character-mom").evaluate("el => parseFloat(el.style.left)")
        page.mouse.move(mom_box["x"] + mom_box["width"] / 2, mom_box["y"] + mom_box["height"] * 0.4)
        page.mouse.down()
        page.mouse.move(mom_box["x"] + mom_box["width"] / 2 + 90, mom_box["y"] + mom_box["height"] * 0.4, steps=6)
        page.mouse.up()
        page.wait_for_timeout(200)
        after_left = page.locator(".character-mom").evaluate("el => parseFloat(el.style.left)")
        check(after_left > before_left + 1, f"拖动可调整立绘站位（{before_left:.1f}% → {after_left:.1f}%）")

        child_box = page.locator(".character-child").bounding_box()
        state_before = page.locator(".character-child").get_attribute("data-state")
        page.mouse.click(child_box["x"] + child_box["width"] / 2, child_box["y"] + child_box["height"] * 0.25)
        page.wait_for_timeout(200)
        state_after = page.locator(".character-child").get_attribute("data-state")
        check(state_before != state_after, f"点击立绘可切换神态（{state_before} → {state_after}）")

        page.screenshot(path=str(SHOTS / "drama_act1.png"))

        choice_count = 0
        act_end_count = 0
        scenes = []
        last_choice_prompt = ""

        for step in range(900):
            if page.locator("#replayBtn").count() > 0:
                break

            if page.locator(".choice").count() > 0:
                prompt = page.locator("#dialogueText").inner_text()
                if prompt != last_choice_prompt:
                    last_choice_prompt = prompt
                    if choice_count == 0:
                        check(page.locator(".character").count() == 2, "选择节点时两位立绘仍在场景内")
                        page.screenshot(path=str(SHOTS / "drama_choice.png"))
                index = CHOICES[choice_count] if choice_count < len(CHOICES) else 0
                page.locator(".choice").nth(index).click()
                choice_count += 1
                page.wait_for_timeout(220)
                continue

            if page.locator("#nextActBtn").count() > 0 and page.locator("#nextActBtn").is_visible():
                act_end_count += 1
                scenes.append(page.evaluate("document.body.dataset.scene"))
                if act_end_count == 1:
                    page.screenshot(path=str(SHOTS / "drama_act1_end.png"))
                page.locator("#nextActBtn").click()
                page.wait_for_timeout(750)
                if act_end_count < 3:
                    page.screenshot(path=str(SHOTS / f"drama_act{act_end_count + 1}.png"))
                continue

            page.locator("#dialoguePanel").click(position={"x": 46, "y": 36})
            page.wait_for_timeout(105)
        else:
            failures.append("超过 900 步仍未进入结局")

        check(choice_count == 6, f"完整经过 6 个选择点（实际 {choice_count}）")
        check(act_end_count == 3, f"完整经过 3 次幕落（实际 {act_end_count}）")
        check(scenes == ["dining", "bedroom", "living"], f"三幕场景依次切换（实际 {scenes}）")
        check(page.locator("#replayBtn").count() > 0, "终局出现重新开始按钮")
        check(page.locator(".ending-title").inner_text() == "留一盏灯", "高分路径抵达 A 结局《留一盏灯》")
        check(page.evaluate("document.body.dataset.ended") == "true", "终局状态标记正确")
        check(page.locator(".recap-item").count() == 6, "结局页回顾六个选择")

        stat_values = page.locator(".ending-stat strong").all_inner_texts()
        check(len(stat_values) == 3, "结局页展示三项指标")
        check(all(0 <= int(value) <= 100 for value in stat_values), f"指标均在 0–100（{stat_values}）")

        page.screenshot(path=str(SHOTS / "drama_ending.png"))

        # 重新走一遍：检查状态与场景是否真正重置
        page.click("#replayBtn")
        page.wait_for_timeout(600)
        check(page.locator(".choice").count() == 0, "重开后回到对话而非残留选择")
        check(page.evaluate("document.body.dataset.scene") == "dining", "重开后回到第一幕餐桌")
        check(page.evaluate("document.body.dataset.ended") == "false", "重开后清除终局标记")

        # 移动端尺寸检查
        mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        mobile.goto(URL, wait_until="networkidle")
        mobile.click("#startBtn")
        mobile.wait_for_timeout(500)
        overflow = mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(overflow <= 1, f"移动端无横向溢出（溢出 {overflow}px）")

        for _ in range(140):
            if mobile.locator(".choice").count() > 0:
                break
            mobile.locator("#dialoguePanel").click(position={"x": 28, "y": 30})
            mobile.wait_for_timeout(80)

        check(mobile.locator(".choice").count() == 3, "移动端选择卡片完整显示 3 项")
        check(mobile.locator("#dialoguePanel").is_visible(), "移动端对白面板可见")
        check(mobile.locator(".character-mom").is_visible() and mobile.locator(".character-child").is_visible(),
              "移动端两位立绘仍在场景中")
        mobile.screenshot(path=str(SHOTS / "drama_mobile_choice.png"))
        mobile.close()

        browser.close()

    check(len(console_errors) == 0, f"浏览器控制台无报错（{console_errors[:3]}）")

    for message in passes:
        print("[PASS] " + message)
    for message in failures:
        print("[FAIL] " + message)

    if failures:
        print(f"\n验收失败：{len(failures)} 项")
        sys.exit(1)

    print(f"\n验收通过：{len(passes)} 项检查，0 项失败。")


if __name__ == "__main__":
    main()

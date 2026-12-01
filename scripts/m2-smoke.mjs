#!/usr/bin/env node
/**
 * M2 端到端冒烟：用系统 Chrome/Edge（playwright-core，不下载浏览器）验证
 * 纯静态站点在「单人 + AI」与「同屏热座」两种模式下都能从 R0 打到 R13，
 * 并检查刷新续玩、Console 零报错、无 404。
 *
 * 用法：
 *   node scripts/m2-smoke.mjs [--base=http://127.0.0.1:4173] [--mode=solo|hotseat|both] [--headed]
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const webRequire = createRequire(path.join(root, 'web', 'package.json'));
const { chromium } = webRequire('playwright-core');

const args = new Map(
  process.argv.slice(2).map((item) => {
    const [key, value] = item.replace(/^--/, '').split('=');
    return [key, value ?? 'true'];
  }),
);

const base = args.get('base') ?? 'http://127.0.0.1:4173';
const modeArg = args.get('mode') ?? 'both';
const headed = args.get('headed') === 'true';

const BROWSER_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const READY_TEXTS = [
  '已阅，进入下一阶段',
  '结束沟通',
  '锁定本回合行动',
  '跳过演出并继续',
  '关闭成绩单',
  '进入下一节点',
  '继续',
];

const VOLUNTEER_END = '结束志愿博弈，进入结算';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const executablePath = await findBrowser();
  const browser = await chromium.launch({ executablePath, headless: !headed, args: ['--no-sandbox', '--disable-gpu'] });
  const results = [];
  try {
    const modes = modeArg === 'both' ? ['solo', 'hotseat'] : [modeArg];
    for (const mode of modes) {
      results.push(await runMode(browser, mode));
    }
  } finally {
    await browser.close();
  }

  let failed = false;
  for (const result of results) {
    console.log('');
    console.log(`===== ${result.mode} =====`);
    console.log(`结局：${result.endingTitle}（${result.endingId}）· 分数 ${result.score}`);
    console.log(`回合推进步数：${result.steps}；刷新续玩：${result.resumed ? '已验证' : '未触发'}`);
    console.log(`志愿锁死阶段：${result.volunteerSeen ? '已验证' : '未捕获'}`);
    console.log(`Console 报错：${result.consoleErrors.length}；404：${result.notFound.length}`);
    for (const error of result.consoleErrors) {
      console.log(`  [console] ${error}`);
    }
    for (const url of result.notFound) {
      console.log(`  [404] ${url}`);
    }
    if (result.consoleErrors.length > 0 || result.notFound.length > 0 || !result.resumed || !result.volunteerSeen) {
      failed = true;
    }
  }

  if (failed) {
    console.error('');
    console.error('M2 冒烟：失败。');
    process.exitCode = 1;
    return;
  }
  console.log('');
  console.log('M2 冒烟：通过。');
}

async function findBrowser() {
  for (const candidate of BROWSER_PATHS) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // 继续查找。
    }
  }
  throw new Error('未找到系统 Chrome / Edge，无法执行浏览器冒烟。');
}

async function runMode(browser, mode) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    const original = window.setTimeout;
    window.setTimeout = function patched(fn, delay, ...rest) {
      const scaled = typeof delay === 'number' ? Math.min(delay, 40) : 0;
      return original.call(window, fn, scaled, ...rest);
    };
    if (window.localStorage.getItem('afyg_web_settings_v1') === null) {
      window.localStorage.setItem(
        'afyg_web_settings_v1',
        JSON.stringify({
          lowStimulation: false,
          lowAnxietyColor: false,
          masterVolume: 0.8,
          ambienceVolume: 0.6,
          sfxVolume: 0.7,
          timerMode: 'relaxed',
          hotseatSkipCurtain: true,
        }),
      );
    }
  });

  const page = await context.newPage();
  const consoleErrors = [];
  const notFound = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() === 404) {
      notFound.push(response.url());
    }
  });

  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.boot-screen', { timeout: 15000 });
  await clickText(page, '进入主菜单');
  await page.waitForSelector('.menu-screen', { timeout: 10000 });
  await clickText(page, '开始新对局');
  await page.waitForSelector('.lobby-screen', { timeout: 10000 });

  if (mode === 'solo') {
    await page.locator('input[name="lobby-mode"][value="solo"]').check();
    await page.locator('select.select-input').nth(0).selectOption('child');
  } else {
    await page.locator('input[name="lobby-mode"][value="hotseat"]').check();
    await page.locator('select.select-input').nth(1).selectOption('pct');
  }
  await page.locator('input.text-input').fill('20261201');
  await clickText(page, '入学报到');

  let resumed = false;
  let volunteerSeen = false;
  let steps = 0;
  let idle = 0;
  let endingInfo = null;

  const maxSteps = mode === 'solo' ? 900 : 1500;
  while (steps < maxSteps) {
    steps += 1;

    if (await page.locator('.pass-curtain .btn').count()) {
      await page.locator('.pass-curtain .btn').first().click();
      await sleep(20);
      continue;
    }

    if (await page.locator('.echo-section').count()) {
      endingInfo = await readEnding(page);
      break;
    }

    if (!resumed && (await page.locator('.game-screen .round-badge').count())) {
      const badge = (await page.locator('.game-screen .round-badge').first().textContent())?.trim() ?? '';
      const roundNumber = Number.parseInt(badge.replace(/[^0-9]/g, ''), 10);
      if (roundNumber >= 3) {
        await page.reload({ waitUntil: 'load' });
        await page.waitForSelector('.menu-screen', { timeout: 10000 });
        await clickText(page, '继续上次对局');
        await page.waitForSelector('.game-screen, .review-screen', { timeout: 10000 });
        resumed = true;
        idle = 0;
        continue;
      }
    }

    if (await page.locator('.stage-title', { hasText: '志愿锁死博弈' }).count()) {
      volunteerSeen = true;
      if (await clickText(page, VOLUNTEER_END)) {
        await sleep(30);
        continue;
      }
    }

    // 系统阶段优先选择最后一个（通常是温和）事件选项，避免测试路线自行触发心理崩溃。
    if (await page.locator('.option-row input[type="radio"]').count()) {
      await page.evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('.option-row input[type="radio"]'));
        const last = inputs[inputs.length - 1];
        if (last !== undefined) {
          last.click();
        }
      });
    }

    const clicked = await clickFirstText(page, READY_TEXTS);
    if (clicked !== null) {
      idle = 0;
      await sleep(25);
      continue;
    }

    // 当前真人席位已就绪（或刷新后默认停在已就绪席位）时，切到另一位真人继续。
    const switched = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.seat-tab:not(.ai)'));
      const target = tabs.find((tab) => !tab.classList.contains('active'));
      if (target === undefined) {
        return false;
      }
      target.click();
      return true;
    });
    if (switched) {
      idle = 0;
      await sleep(25);
      continue;
    }

    if (await page.locator('.ending-title').count()) {
      const buttons = await page.locator('button', { hasText: '返回主菜单' }).count();
      if (buttons > 0) {
        endingInfo = await readEnding(page);
        break;
      }
    }

    idle += 1;
    if (idle > 120) {
      const phase = (await page.locator('.phase-name').first().textContent().catch(() => null))
        ?? (await page.locator('.review-header .screen-subtitle').first().textContent().catch(() => null))
        ?? 'unknown';
      const round = (await page.locator('.round-badge').first().textContent().catch(() => null))
        ?? (await page.locator('.review-header .screen-title').first().textContent().catch(() => null))
        ?? 'unknown';
      await page.screenshot({ path: path.join(os.tmpdir(), `afyg-smoke-${mode}-stuck.png`), fullPage: true });
      throw new Error(`${mode} 模式卡住：round=${round} phase=${phase}。截图见系统临时目录。`);
    }
    await sleep(40);
  }

  if (endingInfo === null) {
    await page.screenshot({ path: path.join(os.tmpdir(), `afyg-smoke-${mode}-noend.png`), fullPage: true });
    throw new Error(`${mode} 模式在 ${steps} 步内未到达回响结局。`);
  }

  await context.close();
  return { mode, steps, resumed, volunteerSeen, ...endingInfo, consoleErrors, notFound };
}

async function readEnding(page) {
  const title = (await page.locator('.ending-title').first().textContent())?.trim() ?? '';
  const scoreText = (await page.locator('.ending-score').first().textContent().catch(() => '')) ?? '';
  const echoCount = await page.locator('.echo-card').count();
  if (title.length === 0) {
    throw new Error('到达回响阶段但未找到结局标题。');
  }
  if (echoCount !== 3) {
    throw new Error(`回响卡数量应为 3，实际 ${echoCount}。`);
  }
  return {
    endingTitle: title,
    endingId: title,
    score: scoreText.replace(/[^0-9]/g, ''),
  };
}

async function clickText(page, text) {
  const clicked = await clickFirstText(page, [text]);
  if (clicked === null) {
    throw new Error(`未找到可点击按钮：${text}`);
  }
  return true;
}

async function clickFirstText(page, texts) {
  return page.evaluate((wanted) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const hit = buttons.find((button) => !button.disabled && wanted.includes((button.textContent ?? '').trim()));
    if (hit === undefined) {
      return null;
    }
    hit.click();
    return (hit.textContent ?? '').trim();
  }, texts);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

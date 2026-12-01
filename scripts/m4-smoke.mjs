#!/usr/bin/env node
/**
 * M4 端到端冒烟：在 `vite preview` 的生产构建上验证
 * 1) 单人分别扮演 家长 / 孩子 / 班主任 各打一局到 R13；
 * 2) `Epilogue_Settlement` 不可见真相时间轴与回响卡，进入 `R13_Epilogue_Review` 后
 *    真相时间轴（12 行）与 3 张回响卡同时出现；
 * 3) 热座交接幕布真实遮挡屏幕中心，确认后消失；
 * 4) Console 零报错、零 404，dist 产物无绝对 `/art/` 与 `/assets/` 路径。
 *
 * 用法：
 *   node scripts/m4-smoke.mjs [--base=http://127.0.0.1:4173] [--headed]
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
const headed = args.get('headed') === 'true';
const only = args.get('only');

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
  const dist = await verifyDistAssets();
  console.log(`产物检查：dist/index.html 与 ${dist.assets} 个 assets 文件均为相对路径。`);

  const executablePath = await findBrowser();
  const browser = await chromium.launch({ executablePath, headless: !headed, args: ['--no-sandbox', '--disable-gpu'] });
  const results = [];
  try {
    if (only === 'settings') {
      results.push(await runSettingsCheck(browser));
    } else {
      for (const role of ['parent', 'child', 'teacher']) {
        results.push(await runSolo(browser, role));
      }
      results.push(await runHotseat(browser));
      results.push(await runSettingsCheck(browser));
    }
  } finally {
    await browser.close();
  }

  let failed = false;
  for (const result of results) {
    console.log('');
    console.log(`===== ${result.label} =====`);
    if (result.kind === 'game') {
      console.log(`结局：${result.endingTitle} · 分数 ${result.score}`);
      console.log(`回合推进步数：${result.steps}；志愿锁死阶段：${result.volunteerSeen ? '已验证' : '未捕获'}`);
      console.log(`结算门控：${result.settlementChecked ? '已验证' : '未触发'}；真相时间轴：${result.truthRows} 行；真相复盘回响卡：${result.truthEchoes}`);
      if (result.curtainChecked !== undefined) {
        console.log(`交接幕布：${result.curtainChecked ? '已验证遮挡' : '未触发'}`);
      }
      console.log(`结局图鉴：${result.endingCards} 张（锁定 ${result.lockedCards}）· 已解锁记录 ${result.unlockedStatus}`);
    } else {
      console.log(`存档导出/导入/清空：${result.settingsChecked ? '已验证' : '未通过'}`);
    }
    console.log(`Console 报错：${result.consoleErrors.length}；404：${result.notFound.length}`);
    for (const error of result.consoleErrors) {
      console.log(`  [console] ${error}`);
    }
    for (const url of result.notFound) {
      console.log(`  [404] ${url}`);
    }
    const gameFailed = result.kind === 'game' && (
      !result.volunteerSeen ||
      !result.settlementChecked ||
      result.truthRows !== 12 ||
      result.truthEchoes !== 3 ||
      result.endingCards !== 12 ||
      (result.curtainChecked !== undefined && !result.curtainChecked)
    );
    const settingsFailed = result.kind === 'settings' && !result.settingsChecked;
    if (result.consoleErrors.length > 0 || result.notFound.length > 0 || gameFailed || settingsFailed) {
      failed = true;
    }
  }

  if (failed) {
    console.error('');
    console.error('M4 冒烟：失败。');
    process.exitCode = 1;
    return;
  }
  console.log('');
  console.log('M4 冒烟：通过。');
}

async function verifyDistAssets() {
  const distDir = path.join(root, 'web', 'dist');
  const html = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
  if (/(src|href)="\//.test(html)) {
    throw new Error('dist/index.html 存在绝对资源路径。');
  }
  const assetDir = path.join(distDir, 'assets');
  const files = await fs.readdir(assetDir);
  const absoluteArt = /["'`(]\/art\//;
  for (const file of files) {
    const text = await fs.readFile(path.join(assetDir, file), 'utf8');
    if (absoluteArt.test(text)) {
      throw new Error(`dist/assets/${file} 含硬编码的绝对 /art/ 路径。`);
    }
    if (/["'`(]\/assets\//.test(text)) {
      throw new Error(`dist/assets/${file} 含硬编码的绝对 /assets/ 路径。`);
    }
  }
  return { assets: files.length };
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

async function newPage(browser, { hotseat }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((isHotseat) => {
    const original = window.setTimeout;
    window.setTimeout = function patched(fn, delay, ...rest) {
      const scaled = typeof delay === 'number' ? Math.min(delay, 40) : 0;
      return original.call(window, fn, scaled, ...rest);
    };
    window.localStorage.setItem(
      'afyg_web_settings_v1',
      JSON.stringify({
        lowStimulation: false,
        lowAnxietyColor: false,
        masterVolume: 0.6,
        ambienceVolume: 0.5,
        sfxVolume: 0.6,
        timerMode: 'relaxed',
        hotseatSkipCurtain: !isHotseat,
      }),
    );
  }, hotseat);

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

  return { context, page, consoleErrors, notFound };
}

async function runSolo(browser, role) {
  const { context, page, consoleErrors, notFound } = await newPage(browser, { hotseat: false });
  await clickText(page, '开始新对局');
  await page.waitForSelector('.lobby-screen', { timeout: 10000 });
  await page.locator('input[name="lobby-mode"][value="solo"]').check();
  await page.locator('.lobby-form select.select-input').first().selectOption(role);
  await page.locator('input.text-input').fill('20261201');
  await clickText(page, '入学报到');
  await page.waitForSelector('.game-screen, .review-screen', { timeout: 10000 });

  const result = { kind: 'game', label: `solo · ${role}`, consoleErrors, notFound, truthRows: 0, truthEchoes: 0 };
  await playToEnd(page, result);
  await context.close();
  return result;
}

async function runHotseat(browser) {
  const { context, page, consoleErrors, notFound } = await newPage(browser, { hotseat: true });
  await clickText(page, '开始新对局');
  await page.waitForSelector('.lobby-screen', { timeout: 10000 });
  await page.locator('input[name="lobby-mode"][value="hotseat"]').check();
  await page.locator('.lobby-form select.select-input').nth(1).selectOption('pct');
  await page.locator('input.text-input').fill('20261201');
  await clickText(page, '入学报到');
  await page.waitForSelector('.game-screen, .review-screen', { timeout: 10000 });

  const result = { kind: 'game', label: 'hotseat · pct', consoleErrors, notFound, truthRows: 0, truthEchoes: 0, curtainChecked: false };
  await playToEnd(page, result, true);
  await context.close();
  return result;
}

async function runSettingsCheck(browser) {
  const { context, page, consoleErrors, notFound } = await newPage(browser, { hotseat: false });
  const result = { kind: 'settings', label: 'settings · 存档', consoleErrors, notFound, settingsChecked: false };
  const fail = (message) => {
    throw new Error(`设置页：${message}`);
  };

  await openSettings(page);
  if ((await page.locator('.save-meta').count()) !== 0) {
    fail('空存档时不应显示存档信息。');
  }

  // 导入一份最小合法存档。
  const temp = path.join(os.tmpdir(), 'afyg-m4-import-save.json');
  await fs.writeFile(
    temp,
    JSON.stringify({
      schemaVersion: 1,
      savedAt: '2026-12-01T08:00:00.000Z',
      playMode: 'solo_ai',
      humanRoles: [1],
      setup: { seed: 20261201, mode: 3, players: [] },
      intentLog: [],
    }),
    'utf8',
  );
  await page.locator('input[type="file"]').setInputFiles(temp);
  await page.waitForSelector('.menu-screen', { timeout: 5000 });
  const stored = await page.evaluate(() => window.localStorage.getItem('afyg_web_autosave_v1'));
  if (stored === null) {
    fail('导入后未写入自动存档。');
  }

  await openSettings(page);
  const meta = (await page.locator('.save-meta').first().textContent())?.trim() ?? '';
  if (!meta.includes('2026-12-01')) {
    fail(`存档信息异常：${meta}`);
  }

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }),
    clickFirstText(page, ['导出存档']),
  ]);
  const filename = download.suggestedFilename();
  if (!filename.startsWith('afyg-save-')) {
    fail(`导出文件名异常：${filename}`);
  }

  page.once('dialog', (dialog) => {
    void dialog.accept();
  });
  if (!(await clickFirstText(page, ['清空存档']))) {
    fail('未找到清空存档按钮。');
  }
  await page.waitForFunction(() => window.localStorage.getItem('afyg_web_autosave_v1') === null, null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('.save-meta') === null, null, { timeout: 5000 });
  if ((await page.locator('.settings-screen').count()) !== 1) {
    fail('清空后设置页未保留。');
  }

  await fs.unlink(temp).catch(() => {});
  result.settingsChecked = true;
  await context.close();
  return result;
}

async function playToEnd(page, result, expectCurtain = false) {
  let steps = 0;
  let idle = 0;
  let endingInfo = null;
  const maxSteps = expectCurtain ? 1600 : 1100;

  while (steps < maxSteps) {
    steps += 1;

    if (await page.locator('.pass-curtain').count()) {
      if (expectCurtain && !result.curtainChecked) {
        await verifyCurtain(page);
        result.curtainChecked = true;
      }
      await page.locator('.pass-curtain .btn').first().click();
      await page.waitForFunction(() => document.querySelector('.pass-curtain') === null, null, { timeout: 3000 });
      idle = 0;
      await sleep(25);
      continue;
    }

    if (await page.locator('.ending-block').count()) {
      endingInfo = await readEnding(page);
      break;
    }

    if (await page.locator('.stage-title', { hasText: '志愿锁死博弈' }).count()) {
      result.volunteerSeen = true;
      if (await clickFirstText(page, [VOLUNTEER_END])) {
        idle = 0;
        await sleep(30);
        continue;
      }
    }

    const subtitle = await readSubtitle(page);
    if (subtitle === '双层终局结算' && !result.settlementChecked) {
      await verifyTruthReviewGate(page, result);
      idle = 0;
      continue;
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

    // 当前真人席位已就绪时，切到另一位真人继续。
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

    idle += 1;
    if (idle > 150) {
      const diagnostic = await page.evaluate(() => ({
        subtitle: document.querySelector('.review-header .screen-subtitle')?.textContent ?? null,
        phase: document.querySelector('.phase-name')?.textContent ?? null,
        round: document.querySelector('.round-badge')?.textContent ?? null,
      }));
      const subtitle = diagnostic.subtitle ?? diagnostic.phase ?? 'unknown';
      const round = diagnostic.round ?? 'unknown';
      await page.screenshot({ path: path.join(os.tmpdir(), `afyg-m4-${result.label.replace(/[^\w]+/g, '-')}-stuck.png`), fullPage: true });
      throw new Error(`${result.label} 卡住：round=${round} phase=${subtitle}。截图见系统临时目录。`);
    }
    await sleep(40);
  }

  if (endingInfo === null) {
    await page.screenshot({ path: path.join(os.tmpdir(), `afyg-m4-${result.label.replace(/[^\w]+/g, '-')}-noend.png`), fullPage: true });
    throw new Error(`${result.label} 在 ${steps} 步内未到达十年后回响。`);
  }
  result.steps = steps;
  result.endingTitle = endingInfo.title;
  result.score = endingInfo.score;
  await verifyEndingsScreen(page, result);
}

async function verifyEndingsScreen(page, result) {
  if (!(await clickFirstText(page, ['结局图鉴']))) {
    throw new Error('回响阶段未找到「结局图鉴」按钮。');
  }
  await page.waitForSelector('.endings-screen', { timeout: 5000 });
  const cards = await page.locator('.ending-card').count();
  const locked = await page.locator('.ending-card.locked').count();
  const unlocked = await page.evaluate(() => {
    const card = document.querySelector('.ending-card:not(.locked)');
    if (card === null) {
      return null;
    }
    return {
      title: (card.querySelector('.ending-card-title')?.textContent ?? '').trim(),
      status: (card.querySelector('.ending-card-status')?.textContent ?? '').trim(),
      src: card.querySelector('img')?.getAttribute('src') ?? '',
    };
  });
  if (cards !== 12) {
    throw new Error(`结局图鉴应有 12 张卡，实际 ${cards}。`);
  }
  if (locked !== 11) {
    throw new Error(`首局后应锁定 11 张卡，实际 ${locked}。`);
  }
  if (unlocked === null) {
    throw new Error('结局图鉴未找到已解锁卡片。');
  }
  if (!unlocked.title.startsWith('END_')) {
    throw new Error(`结局标题应显示 END_ 编号，实际：${unlocked.title}`);
  }
  if (!unlocked.status.includes('达成 1 次')) {
    throw new Error(`已解锁记录异常：${unlocked.status}`);
  }
  if (unlocked.src.length > 0 && !unlocked.src.startsWith('./art/')) {
    throw new Error(`结局图鉴图片不是相对路径：${unlocked.src}`);
  }
  result.endingCards = cards;
  result.lockedCards = locked;
  result.unlockedStatus = unlocked.status;
}

async function openSettings(page) {
  try {
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button')).some((item) => (item.textContent ?? '').trim() === '设置'),
      null,
      { timeout: 5000 },
    );
  } catch {
    const state = await page.evaluate(() => ({
      href: window.location.href,
      screens: Array.from(document.querySelectorAll('.screen')).map((node) => node.className),
      buttons: Array.from(document.querySelectorAll('button')).map((node) => (node.textContent ?? '').trim()),
    }));
    throw new Error(`主菜单未找到「设置」按钮：${JSON.stringify(state)}`);
  }
  if (!(await clickFirstText(page, ['设置']))) {
    throw new Error('主菜单未找到「设置」按钮。');
  }
  await page.waitForSelector('.settings-screen', { timeout: 5000 });
}

async function verifyCurtain(page) {
  const covered = await page.evaluate(() => {
    const curtain = document.querySelector('.pass-curtain');
    if (curtain === null) {
      return false;
    }
    const rect = curtain.getBoundingClientRect();
    if (rect.width < window.innerWidth - 1 || rect.height < window.innerHeight - 1) {
      return false;
    }
    const hit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    return hit !== null && hit.closest('.pass-curtain') !== null;
  });
  if (!covered) {
    throw new Error('热座交接幕布未遮住屏幕中心，可能泄露上一位玩家的私聊或暗置卡。');
  }
  const title = (await page.locator('.pass-curtain-title').first().textContent())?.trim() ?? '';
  if (title !== '请交接屏幕') {
    throw new Error(`交接幕布标题异常：${title}`);
  }
}

async function verifyTruthReviewGate(page, result) {
  result.settlementChecked = true;

  const timelineBefore = await page.locator('.truth-timeline').count();
  const echoBefore = await page.locator('.echo-card').count();
  if (timelineBefore !== 0) {
    throw new Error('Epilogue_Settlement 不应出现真相时间轴。');
  }
  if (echoBefore !== 0) {
    throw new Error(`Epilogue_Settlement 不应出现回响卡，实际 ${echoBefore}。`);
  }

  if (!(await clickFirstText(page, ['继续']))) {
    throw new Error('Epilogue_Settlement 未找到「继续」按钮。');
  }
  await page.waitForFunction(
    () => {
      const subtitle = document.querySelector('.review-header .screen-subtitle');
      return subtitle !== null && (subtitle.textContent ?? '').trim() === '真相复盘';
    },
    null,
    { timeout: 8000 },
  );

  const rows = await page.locator('.truth-row').count();
  const cells = await page.locator('.truth-cell').count();
  const echoes = await page.locator('.echo-card').count();
  if (rows !== 12) {
    throw new Error(`真相时间轴应有 12 行，实际 ${rows}。`);
  }
  if (cells !== 36) {
    throw new Error(`真相时间轴应有 36 个三方信息格，实际 ${cells}。`);
  }
  if (echoes !== 3) {
    throw new Error(`R13_Epilogue_Review 应展示 3 张回响卡，实际 ${echoes}。`);
  }
  result.truthRows = rows;
  result.truthEchoes = echoes;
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
  return { title, score: scoreText.replace(/[^0-9]/g, '') };
}

async function readSubtitle(page) {
  return page.evaluate(() => {
    const node = document.querySelector('.review-header .screen-subtitle');
    return node === null ? null : (node.textContent ?? '').trim();
  });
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

#!/usr/bin/env node
/**
 * M3 端到端冒烟：验证三档视口下拟物工作台与抽屉不横向溢出、阶段标尺形状编码、
 * 低刺激开关即时归零抖动，以及首屏资源传输量 < 5 MB。
 *
 * 用法：
 *   node scripts/m3-smoke.mjs [--base=http://127.0.0.1:4173] [--headed]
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
const TRANSFER_LIMIT = 5 * 1024 * 1024;

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '768x1024', width: 768, height: 1024 },
];

const BROWSER_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const executablePath = await findBrowser();
  const browser = await chromium.launch({ executablePath, headless: !headed, args: ['--no-sandbox', '--disable-gpu'] });
  const failures = [];
  try {
    for (const viewport of VIEWPORTS) {
      const result = await runViewport(browser, viewport);
      console.log('');
      console.log(`===== ${viewport.name} =====`);
      console.log(`横向溢出：${result.scrollWidth} / ${result.innerWidth}`);
      console.log(`工作台面板：${result.panelCount}；阶段标尺：${result.phaseDots}（${result.shapes.join(' / ')}）`);
      console.log(`低刺激：--dist-jitter=${result.jitter || '(空)'} · overlay=${result.overlayFlag} · 抖动动画=${result.jitterClass ? '开启' : '关闭'}`);
      console.log(`首屏传输：${(result.transferBytes / 1024 / 1024).toFixed(2)} MB`);
      console.log(`Console 报错：${result.consoleErrors.length}；404：${result.notFound.length}`);
      for (const error of result.consoleErrors) {
        console.log(`  [console] ${error}`);
      }
      for (const url of result.notFound) {
        console.log(`  [404] ${url}`);
      }
      failures.push(...result.failures.map((item) => `${viewport.name}: ${item}`));
    }
  } finally {
    await browser.close();
  }

  if (failures.length > 0) {
    console.error('');
    for (const failure of failures) {
      console.error(`M3 冒烟失败：${failure}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log('');
  console.log('M3 冒烟：通过。');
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

async function runViewport(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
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
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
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

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('.boot-screen', { timeout: 15000 });
  await clickText(page, '进入主菜单');
  await page.waitForSelector('.menu-screen', { timeout: 10000 });
  await sleep(120);

  const transferBytes = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0];
    const navBytes = navigation === undefined ? 0 : navigation.transferSize ?? 0;
    const resourceBytes = performance
      .getEntriesByType('resource')
      .reduce((sum, entry) => sum + (entry.transferSize ?? 0), 0);
    return navBytes + resourceBytes;
  });

  await clickText(page, '开始新对局');
  await page.waitForSelector('.lobby-screen', { timeout: 10000 });
  await page.locator('input[name="lobby-mode"][value="solo"]').check();
  await page.locator('select.select-input').nth(0).selectOption('child');
  await page.locator('input.text-input').fill('20261201');
  await clickText(page, '入学报到');
  await page.waitForSelector('.game-screen .workbench-row', { timeout: 15000 });
  await sleep(150);

  const metrics = await page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (element === null) {
        return null;
      }
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    };
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      band: rect('.order-band'),
      bench: rect('.workbench'),
      drawer: rect('.interaction-drawer'),
      panels: Array.from(document.querySelectorAll('.bench-panel')).map((element) => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      }),
      phaseDots: document.querySelectorAll('.phase-dot').length,
      shapes: Array.from(document.querySelectorAll('.phase-dot')).map((element) => element.getAttribute('data-shape') ?? ''),
    };
  });

  const failures = [];
  if (metrics.scrollWidth > metrics.innerWidth + 1) {
    failures.push(`页面横向溢出（scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth}）`);
  }
  for (const [name, box] of [
    ['秩序带', metrics.band],
    ['工作台', metrics.bench],
    ['交互抽屉', metrics.drawer],
  ]) {
    if (box === null) {
      failures.push(`缺少 ${name}`);
      continue;
    }
    if (box.left < -1 || box.right > metrics.innerWidth + 1) {
      failures.push(`${name}超出视口宽度（${box.left.toFixed(1)} → ${box.right.toFixed(1)}）`);
    }
  }
  if (metrics.band !== null && metrics.bench !== null && metrics.band.bottom > metrics.bench.top + 1) {
    failures.push('秩序带与工作台重叠');
  }
  if (metrics.bench !== null && metrics.drawer !== null && metrics.bench.bottom > metrics.drawer.top + 1) {
    failures.push('工作台与交互抽屉重叠');
  }
  if (metrics.panels.some((panel) => panel.left < -1 || panel.right > metrics.innerWidth + 1)) {
    failures.push('工作台面板超出视口宽度');
  }
  if (metrics.phaseDots !== 6) {
    failures.push(`阶段标尺应为 6 个，实际 ${metrics.phaseDots}`);
  }
  if (new Set(metrics.shapes).size !== 6) {
    failures.push(`阶段形状编码应互不相同，实际 ${metrics.shapes.join(',')}`);
  }

  // 低刺激：打开局内设置并勾选，检查抖动即时归零。
  await page.evaluate(() => {
    const target = Array.from(document.querySelectorAll('.order-band button')).find(
      (item) => (item.textContent ?? '').trim() === '设置',
    );
    if (target instanceof HTMLElement) {
      target.click();
    }
  });
  await page.waitForSelector('.modal-panel', { timeout: 5000 });
  await page.locator('.modal-panel .toggle-row input[type="checkbox"]').first().check();
  await sleep(60);
  const lowStim = await page.evaluate(() => {
    const screen = document.querySelector('.game-screen');
    const overlay = document.querySelector('.distortion-overlay');
    return {
      jitter: screen === null ? '' : getComputedStyle(screen).getPropertyValue('--dist-jitter').trim(),
      overlayFlag: overlay === null ? null : overlay.getAttribute('data-low-stim'),
      jitterClass: screen === null ? false : screen.classList.contains('distortion-jitter-active'),
    };
  });
  if (lowStim.jitter !== '0px') {
    failures.push(`低刺激后 --dist-jitter 应为 0px，实际 ${lowStim.jitter === '' ? '(空)' : lowStim.jitter}`);
  }
  if (lowStim.overlayFlag !== 'true') {
    failures.push(`低刺激后异化层标记应为 true，实际 ${String(lowStim.overlayFlag)}`);
  }
  if (lowStim.jitterClass) {
    failures.push('低刺激后仍保留文字抖动动画');
  }

  if (transferBytes >= TRANSFER_LIMIT) {
    failures.push(`首屏传输 ${(transferBytes / 1024 / 1024).toFixed(2)} MB ≥ 5 MB`);
  }
  if (consoleErrors.length > 0) {
    failures.push(`Console 有 ${consoleErrors.length} 条报错`);
  }
  if (notFound.length > 0) {
    failures.push(`存在 ${notFound.length} 个 404`);
  }

  await page.evaluate(() => {
    const target = Array.from(document.querySelectorAll('.modal-actions button')).find(
      (item) => (item.textContent ?? '').trim() === '关闭',
    );
    if (target instanceof HTMLElement) {
      target.click();
    }
  });
  await sleep(80);
  await page.screenshot({ path: path.join(os.tmpdir(), `afyg-m3-${viewport.name}.png`), fullPage: true });
  await context.close();

  return {
    ...metrics,
    panelCount: metrics.panels.length,
    ...lowStim,
    transferBytes,
    consoleErrors,
    notFound,
    failures,
  };
}

async function clickText(page, text) {
  const clicked = await page.evaluate((wanted) => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const hit = buttons.find((item) => !item.disabled && (item.textContent ?? '').trim() === wanted);
    if (hit === undefined) {
      return false;
    }
    hit.click();
    return true;
  }, text);
  if (!clicked) {
    throw new Error(`未找到可点击按钮：${text}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

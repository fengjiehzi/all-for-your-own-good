#!/usr/bin/env node
/**
 * 美术资产压缩管线：client/art/**\/*.png → web/public/art/**\/*.webp
 *
 * 输出：
 *   1. 保持完全一致的相对目录结构，仅扩展名改为 .webp；
 *   2. 自动生成 web/src/art/artManifest.generated.ts（与 C# ArtManifest.generated.cs 同一路径命名）；
 *   3. 增量缓存：源 PNG 未更新且参数未变时跳过；
 *   4. 校验总大小 < 80MB、单文件 < 1.5MB、基础素材与探索素材均可解码。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const sourceDir = path.join(root, 'client', 'art');
const targetDir = path.join(root, 'web', 'public', 'art');
const manifestPath = path.join(root, 'web', 'src', 'art', 'artManifest.generated.ts');
const cachePath = path.join(scriptDir, '.optimize-art-cache.json');

const MAX_TOTAL_BYTES = 80 * 1024 * 1024;
const MAX_FILE_BYTES = 1.5 * 1024 * 1024;
const EXPECTED_COUNT = 574 + 11; // 探索素材含 5 张动作表、5 幅场景、1 张道具图集。

const webRequire = createRequire(path.join(root, 'web', 'package.json'));
const sharp = webRequire('sharp');

/** 各子目录的压缩参数（对齐 docs/engineering/03 §6 表格）。 */
const DIRECTORY_RULES = {
  exploration: { mode: 'width', max: 1600, quality: 90 },
  scenes: { mode: 'width', max: 1440, quality: 80 },
  events: { mode: 'width', max: 1280, quality: 80 },
  endings: { mode: 'width', max: 1440, quality: 82 },
  characters: { mode: 'height', max: 900, quality: 80 },
  cards: { mode: 'width', max: 512, quality: 82 },
  ui: { mode: 'long', max: 960, quality: 82 },
  vfx: { mode: 'long', max: 720, quality: 80 },
  props: { mode: 'long', max: 512, quality: 82 },
  portraits: { mode: 'long', max: 256, quality: 84 },
};

function ruleFor(relativePath) {
  const [top] = relativePath.split('/');
  const base = DIRECTORY_RULES[top];
  if (base === undefined) {
    return { mode: 'long', max: 960, quality: 80 };
  }
  if (top === 'ui' && /(background|title)/i.test(path.basename(relativePath))) {
    return { mode: 'long', max: 1440, quality: 82 };
  }
  return base;
}

function paramKey(rule) {
  return `${rule.mode}:${rule.max}:${rule.quality}`;
}

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
      files.push(full);
    }
  }
  return files;
}

async function loadCache() {
  try {
    const raw = await fs.readFile(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function fileSize(file) {
  const stat = await fs.stat(file);
  return stat.size;
}

/** 源图内容哈希：时间戳可能被压缩包保留，只有内容哈希才能证明源图确实没变。 */
async function fileHash(file) {
  const buffer = await fs.readFile(file);
  return createHash('sha1').update(buffer).digest('hex');
}

async function main() {
  const startedAt = Date.now();
  const sourceFiles = await walk(sourceDir);
  sourceFiles.sort();
  if (sourceFiles.length !== EXPECTED_COUNT) {
    console.warn(`[warn] 源 PNG 数量为 ${sourceFiles.length}，契约要求 ${EXPECTED_COUNT}。`);
  }

  const cache = await loadCache();
  const nextCache = {};
  await fs.mkdir(targetDir, { recursive: true });

  let sourceTotal = 0;
  let outputTotal = 0;
  let generated = 0;
  let skipped = 0;
  const failures = [];
  const perDirectory = new Map();

  const queue = sourceFiles.map((source) => () => processOne(source));
  const results = [];
  const workerCount = 4;
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const index = cursor++;
      results[index] = await queue[index]();
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  async function processOne(source) {
    const relative = path.relative(sourceDir, source).split(path.sep).join('/');
    const target = path.join(targetDir, relative.replace(/\.png$/i, '.webp'));
    const manifestKey = relative;
    const rule = ruleFor(relative);
    const key = paramKey(rule);
    const sourceStat = await fs.stat(source);
    sourceTotal += sourceStat.size;

    const cached = cache[manifestKey];
    let outputSize = 0;
    let reused = false;
    let sourceHash;
    if (cached !== undefined && cached.param === key && typeof cached.sourceHash === 'string') {
      try {
        const targetStat = await fs.stat(target);
        if (targetStat.size === cached.size) {
          const currentHash = await fileHash(source);
          if (currentHash === cached.sourceHash) {
            sourceHash = currentHash;
            outputSize = targetStat.size;
            reused = true;
          }
        }
      } catch {
        // 目标缺失，重新生成。
      }
    }

    if (!reused) {
      await fs.mkdir(path.dirname(target), { recursive: true });
      const pipeline = sharp(source, { failOn: 'error' });
      if (rule.mode === 'width') {
        pipeline.resize({ width: rule.max, withoutEnlargement: true });
      } else if (rule.mode === 'height') {
        pipeline.resize({ height: rule.max, withoutEnlargement: true });
      } else {
        pipeline.resize({ width: rule.max, height: rule.max, fit: 'inside', withoutEnlargement: true });
      }
      await pipeline.webp({ quality: rule.quality, effort: 4 }).toFile(target);
      outputSize = await fileSize(target);
      sourceHash = await fileHash(source);
      generated++;
    } else {
      skipped++;
    }

    if (outputSize >= MAX_FILE_BYTES) {
      failures.push(`${relative} 输出 ${(outputSize / 1024 / 1024).toFixed(2)} MB，超过单文件上限。`);
    }

    nextCache[manifestKey] = {
      param: key,
      size: outputSize,
      source: sourceStat.size,
      sourceMtime: Math.round(sourceStat.mtimeMs),
      sourceHash,
      updatedAt: new Date().toISOString(),
    };

    const [top] = relative.split('/');
    const bucket = perDirectory.get(top) ?? { count: 0, before: 0, after: 0 };
    bucket.count++;
    bucket.before += sourceStat.size;
    bucket.after += outputSize;
    perDirectory.set(top, bucket);
    outputTotal += outputSize;
    return { relative, outputSize };
  }

  // 校验全部输出可被解码。
  const listed = results.filter((item) => item !== undefined).map((item) => item.relative);
  for (let index = 0; index < listed.length; index += 1) {
    const relative = listed[index];
    const target = path.join(targetDir, relative.replace(/\.png$/i, '.webp'));
    try {
      const meta = await sharp(target).metadata();
      if (meta.width === undefined || meta.height === undefined) {
        failures.push(`${relative} 无法读取尺寸。`);
      }
    } catch (error) {
      failures.push(`${relative} 解码失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  await fs.writeFile(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`, 'utf8');

  const manifestLines = [
    '// 由 scripts/optimize-art.mjs 自动生成，请勿手工修改。',
    `// 源：client/art/**/*.png（共 ${sourceFiles.length} 张）；运行时由 artCatalog.ts 映射为 .webp。`,
    '',
    'export const ART_MANIFEST: readonly string[] = [',
    ...listed.map((relative) => `  '${relative.replace(/'/g, "\\'")}',`),
    '];',
    '',
    'export const ART_MANIFEST_COUNT = ART_MANIFEST.length;',
    '',
  ];
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(manifestPath, manifestLines.join('\n'), 'utf8');

  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  console.log('');
  console.log('========== 美术资产压缩报告 ==========');
  console.log(`源目录：${sourceDir}`);
  console.log(`输出目录：${targetDir}`);
  console.log(`源文件：${sourceFiles.length} 张，合计 ${mb(sourceTotal)}`);
  console.log(`输出文件：${listed.length} 张，合计 ${mb(outputTotal)}`);
  console.log(`本次生成：${generated} 张；增量跳过：${skipped} 张；耗时 ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
  console.log('--------------------------------------');
  for (const [directory, bucket] of [...perDirectory.entries()].sort()) {
    console.log(
      `${directory.padEnd(12)} ${String(bucket.count).padStart(3)} 张  ${mb(bucket.before).padStart(10)}  →  ${mb(bucket.after).padStart(9)}`,
    );
  }
  console.log('--------------------------------------');
  console.log(`总大小上限：${mb(MAX_TOTAL_BYTES)}；当前：${mb(outputTotal)} → ${outputTotal < MAX_TOTAL_BYTES ? '通过' : '超标'}`);
  console.log(`单文件上限：${mb(MAX_FILE_BYTES)}；超标文件：${failures.length === 0 ? '无' : failures.length}`);

  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`[error] ${failure}`);
    }
  }
  if (sourceFiles.length !== EXPECTED_COUNT) {
    failures.push(`源 PNG 数量 ${sourceFiles.length} ≠ ${EXPECTED_COUNT}`);
  }
  if (outputTotal >= MAX_TOTAL_BYTES) {
    failures.push(`输出总大小 ${mb(outputTotal)} 超过 80 MB`);
  }

  if (failures.length > 0) {
    console.error('美术压缩验收：失败。');
    process.exitCode = 1;
    return;
  }
  console.log('美术压缩验收：通过。');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

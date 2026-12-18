import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/**
 * 美术图集编译器：把同分类、同尺寸的小图合成少数 WebP 图集，
 * 降低静态产物中的图片文件数量（部署平台单次上传上限 200 张）。
 * 只在构建期运行，不改变任何素材内容与分辨率。
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const artDir = path.join(webRoot, 'public', 'art');
const atlasDir = path.join(artDir, 'atlas');
const manifestTs = path.join(webRoot, 'src', 'art', 'artAtlas.generated.ts');
const packedJson = path.join(here, '.atlas-packed.json');

/** 全屏大图、九宫格 CSS 面板与需要平铺/独立定位的图层保持单文件。 */
const EXCLUDE_PREFIXES = ['exploration/', 'scenes/', 'events/', 'endings/', 'ui/panels/'];
const EXCLUDE_FILES = new Set([
  'ui/ui_main_menu_background.png',
  'ui/ui_multi_lobby_background.png',
  'ui/ui_title_bilingual.png',
  'vfx/vfx_grain_tile.png',
  'vfx/vfx_countdown_ring.png',
  'vfx/vfx_fluorescent_cool.png',
  'vfx/vfx_fluorescent_neutral.png',
  'vfx/vfx_particle_dust.png',
  'vfx/vfx_particle_rain.png',
  'vfx/vfx_particle_snow.png',
  'vfx/vfx_vignette_blue.png',
  'vfx/vfx_vignette_brown.png',
]);

const GUTTER = 2;
const MAX_SHEET_WIDTH = 6144;
const MAX_SHEET_AREA = 6_000_000;
const MAX_SHEET_BYTES = 1_500_000;

function log(message) {
  process.stdout.write(`${message}\n`);
}

async function* walk(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walk(abs);
    } else if (entry.isFile()) {
      yield abs;
    }
  }
}

function groupSlug(key) {
  const parts = key.split('/');
  const top = parts[0];
  const sub = parts.length > 2 ? parts[1] : '';
  return sub.length > 0 ? `${top}_${sub}` : top;
}

function layout(cells, cellW, cellH) {
  const strideW = cellW + GUTTER;
  const strideH = cellH + GUTTER;
  const cols = Math.max(1, Math.min(cells.length, Math.floor(MAX_SHEET_WIDTH / strideW)));
  const maxRows = Math.max(1, Math.floor(16_380 / strideH));
  const maxCellsByArea = Math.max(1, Math.floor(MAX_SHEET_AREA / (strideW * strideH)));
  const perSheet = Math.max(1, Math.min(cols * maxRows, maxCellsByArea));
  const rows = Math.ceil(Math.min(cells.length, perSheet) / cols);
  return {
    cols,
    perSheet,
    width: cols * strideW - GUTTER,
    height: rows * strideH - GUTTER,
  };
}

function shortHash(value) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, 8);
}

async function encodeSheet(slug, dims, cells) {
  const { cols, perSheet } = layout(cells, cells[0].w, cells[0].h);
  const results = [];
  for (let start = 0; start < cells.length; start += perSheet) {
    results.push(...(await encodeChunk(slug, dims, cells.slice(start, start + perSheet), cols)));
  }
  return results;
}

async function encodeChunk(slug, dims, cells, cols) {
  const cellW = cells[0].w;
  const cellH = cells[0].h;
  const strideW = cellW + GUTTER;
  const strideH = cellH + GUTTER;
  const rows = Math.ceil(cells.length / cols);
  const width = cols * strideW - GUTTER;
  const height = rows * strideH - GUTTER;
  const composites = cells.map((cell, index) => ({
    input: cell.abs,
    left: (index % cols) * strideW,
    top: Math.floor(index / cols) * strideH,
  }));
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .webp({ quality: 90, alphaQuality: 95, effort: 4 })
    .toBuffer();

  if (buffer.length > MAX_SHEET_BYTES && cells.length > 1) {
    const mid = Math.ceil(cells.length / 2);
    return [
      ...(await encodeChunk(slug, dims, cells.slice(0, mid), cols)),
      ...(await encodeChunk(slug, dims, cells.slice(mid), cols)),
    ];
  }

  const hash = shortHash(cells.map((cell) => cell.key).join('|') + `|${width}x${height}|${cols}`);
  const fileName = `atlas_${slug}_${dims}_${hash}.webp`;
  await fsp.writeFile(path.join(atlasDir, fileName), buffer);

  const entries = cells.map((cell, index) => {
    const x = (index % cols) * strideW;
    const y = Math.floor(index / cols) * strideH;
    return {
      key: cell.key,
      sheet: `atlas/${fileName}`,
      sheetW: width,
      sheetH: height,
      x,
      y,
      w: cell.w,
      h: cell.h,
      sizeX: (width / cell.w) * 100,
      sizeY: (height / cell.h) * 100,
      posX: width === cell.w ? 0 : (x / (width - cell.w)) * 100,
      posY: height === cell.h ? 0 : (y / (height - cell.h)) * 100,
    };
  });

  return [{ fileName, bytes: buffer.length, width, height, cells: cells.length, entries }];
}

async function main() {
  if (!fs.existsSync(artDir)) {
    throw new Error(`缺少美术目录：${artDir}，请先运行 scripts/optimize-art.mjs`);
  }

  await fsp.mkdir(atlasDir, { recursive: true });
  for (const name of await fsp.readdir(atlasDir)) {
    if (name.startsWith('atlas_') && name.endsWith('.webp')) {
      await fsp.rm(path.join(atlasDir, name), { force: true });
    }
  }

  const files = [];
  for await (const abs of walk(artDir)) {
    if (!/\.webp$/i.test(abs)) {
      continue;
    }
    const rel = path.relative(artDir, abs).split(path.sep).join('/');
    if (rel.startsWith('atlas/')) {
      continue;
    }
    const key = rel.replace(/\.webp$/i, '.png');
    if (EXCLUDE_PREFIXES.some((prefix) => key.startsWith(prefix)) || EXCLUDE_FILES.has(key)) {
      continue;
    }
    const meta = await sharp(abs).metadata();
    if (!meta.width || !meta.height) {
      throw new Error(`无法读取图片尺寸：${rel}`);
    }
    files.push({ abs, rel, key, w: meta.width, h: meta.height });
  }

  const groups = new Map();
  for (const file of files.sort((a, b) => a.key.localeCompare(b.key))) {
    const dims = `${file.w}x${file.h}`;
    const groupKey = `${groupSlug(file.key)}|${dims}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, { slug: groupSlug(file.key), dims, cells: [] });
    }
    groups.get(groupKey).cells.push(file);
  }

  const sheets = [];
  for (const group of [...groups.values()].sort((a, b) => a.slug.localeCompare(b.slug) || a.dims.localeCompare(b.dims))) {
    sheets.push(...(await encodeSheet(group.slug, group.dims, group.cells)));
  }

  const atlas = {};
  for (const sheet of sheets) {
    for (const entry of sheet.entries) {
      const { key, ...rest } = entry;
      atlas[key] = rest;
    }
  }

  const totalBytes = sheets.reduce((sum, sheet) => sum + sheet.bytes, 0);
  const biggest = sheets.reduce((max, sheet) => Math.max(max, sheet.bytes), 0);

  const lines = [
    '// 由 scripts/build-art-atlas.mjs 自动生成，请勿手工修改。',
    `// 已打包 ${files.length} 张素材为 ${sheets.length} 张图集；未打包素材保持单文件。`,
    '',
    'export interface AtlasEntry {',
    '  sheet: string;',
    '  sheetW: number;',
    '  sheetH: number;',
    '  x: number;',
    '  y: number;',
    '  w: number;',
    '  h: number;',
    '  sizeX: number;',
    '  sizeY: number;',
    '  posX: number;',
    '  posY: number;',
    '}',
    '',
    'export const ART_ATLAS: Readonly<Record<string, AtlasEntry>> = {',
  ];
  for (const key of Object.keys(atlas).sort()) {
    lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(atlas[key])},`);
  }
  lines.push('};', '');
  lines.push('export const ATLAS_SHEETS: readonly string[] = [');
  for (const sheet of sheets.map((item) => `atlas/${item.fileName}`).sort()) {
    lines.push(`  ${JSON.stringify(sheet)},`);
  }
  lines.push('];', '');

  await fsp.writeFile(manifestTs, lines.join('\n'), 'utf8');
  await fsp.writeFile(
    packedJson,
    `${JSON.stringify(
      {
        sheets: sheets.map((sheet) => ({
          file: `atlas/${sheet.fileName}`,
          bytes: sheet.bytes,
          width: sheet.width,
          height: sheet.height,
          cells: sheet.cells,
        })),
        packed: files.map((file) => file.rel),
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  log(
    `图集完成：${files.length} 张素材 -> ${sheets.length} 张；合计 ${(totalBytes / 1024 / 1024).toFixed(2)} MB，单张最大 ${(biggest / 1024).toFixed(0)} KB`,
  );
}

await main();

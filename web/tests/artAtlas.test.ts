import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { ART_ATLAS, ATLAS_SHEETS } from '../src/art/artAtlas.generated';
import { ART_MANIFEST } from '../src/art/artManifest.generated';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artDir = path.join(webRoot, 'public', 'art');

interface Rect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

describe('美术图集', () => {
  const keys = Object.keys(ART_ATLAS);

  it('清单只包含已登记素材，且数量低于部署上限', () => {
    const manifest = new Set(ART_MANIFEST);
    for (const key of keys) {
      expect(manifest.has(key), `未知素材 ${key}`).toBe(true);
    }
    const remaining = ART_MANIFEST.length - keys.length;
    expect(remaining + ATLAS_SHEETS.length).toBeLessThanOrEqual(200);
  });

  it('每个矩形都落在对应图集内且互不重叠', () => {
    const bySheet = new Map<string, Rect[]>();
    for (const key of keys) {
      const entry = ART_ATLAS[key]!;
      expect(ATLAS_SHEETS.includes(entry.sheet), `${key} 引用未登记图集`).toBe(true);
      expect(entry.x).toBeGreaterThanOrEqual(0);
      expect(entry.y).toBeGreaterThanOrEqual(0);
      expect(entry.x + entry.w).toBeLessThanOrEqual(entry.sheetW);
      expect(entry.y + entry.h).toBeLessThanOrEqual(entry.sheetH);
      const rects = bySheet.get(entry.sheet) ?? [];
      rects.push({ key, x: entry.x, y: entry.y, w: entry.w, h: entry.h });
      bySheet.set(entry.sheet, rects);
    }

    for (const [sheet, rects] of bySheet) {
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i]!;
          const b = rects[j]!;
          const overlaps =
            a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
          expect(overlaps, `${sheet} 中 ${a.key} 与 ${b.key} 重叠`).toBe(false);
        }
      }
    }
  });

  it('图集文件存在且尺寸与清单一致', async () => {
    for (const sheet of ATLAS_SHEETS) {
      const file = path.join(artDir, sheet);
      expect(fs.existsSync(file), `缺少图集文件 ${sheet}`).toBe(true);
      const meta = await sharp(file).metadata();
      const entries = keys.filter((key) => ART_ATLAS[key]!.sheet === sheet);
      expect(entries.length).toBeGreaterThan(0);
      const first = ART_ATLAS[entries[0]!]!;
      expect(meta.width).toBe(first.sheetW);
      expect(meta.height).toBe(first.sheetH);
    }
  });

  it('裁剪参数可复现矩形位置', () => {
    for (const key of keys) {
      const entry = ART_ATLAS[key]!;
      const expectedSizeX = (entry.sheetW / entry.w) * 100;
      const expectedSizeY = (entry.sheetH / entry.h) * 100;
      const expectedPosX = entry.sheetW === entry.w ? 0 : (entry.x / (entry.sheetW - entry.w)) * 100;
      const expectedPosY = entry.sheetH === entry.h ? 0 : (entry.y / (entry.sheetH - entry.h)) * 100;
      expect(entry.sizeX).toBeCloseTo(expectedSizeX, 6);
      expect(entry.sizeY).toBeCloseTo(expectedSizeY, 6);
      expect(entry.posX).toBeCloseTo(expectedPosX, 6);
      expect(entry.posY).toBeCloseTo(expectedPosY, 6);
    }
  });
});

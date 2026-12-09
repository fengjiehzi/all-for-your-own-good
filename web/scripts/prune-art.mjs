import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 构建后裁剪：已并入图集的原图不再进入部署产物，控制 dist 图片数量。
 * 单独的 public/art 原图保留，供本地开发与回退使用。
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const distArt = path.join(webRoot, 'dist', 'art');
const packedFile = path.join(here, '.atlas-packed.json');
const IMAGE_RE = /\.(webp|png|jpe?g|gif|avif)$/i;

if (!fs.existsSync(distArt)) {
  throw new Error('缺少 dist/art，请先执行 vite build');
}
if (!fs.existsSync(packedFile)) {
  throw new Error('缺少 scripts/.atlas-packed.json，请先执行 scripts/build-art-atlas.mjs');
}

const { packed } = JSON.parse(fs.readFileSync(packedFile, 'utf8'));
let removed = 0;
for (const rel of packed) {
  const file = path.join(distArt, rel);
  if (fs.existsSync(file)) {
    fs.rmSync(file, { force: true });
    removed += 1;
  }
}

function countImages(dir) {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += countImages(abs);
    } else if (IMAGE_RE.test(entry.name)) {
      count += 1;
    }
  }
  return count;
}

const remaining = countImages(distArt);
process.stdout.write(`裁剪原图 ${removed} 张；dist/art 剩余图片 ${remaining} 张\n`);
if (remaining > 200) {
  throw new Error(`图片数量 ${remaining} 超过部署上限 200`);
}

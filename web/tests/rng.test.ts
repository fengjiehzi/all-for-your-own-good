import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deriveSeed, SeededRng } from '../src/core/rng/seededRng';

interface RngReference {
  seed: number;
  stream: string;
  nextDouble: number[];
  next: number[];
}

const fixturePath = fileURLToPath(new URL('./fixtures/golden/rng_reference.json', import.meta.url));
const reference = JSON.parse(readFileSync(fixturePath, 'utf8')) as RngReference[];

describe('SeededRng 与 .NET System.Random 1:1 对齐', () => {
  it('同一 seed + stream 的 NextDouble 序列逐项一致', () => {
    for (const item of reference) {
      const rng = SeededRng.create(item.seed, item.stream);
      const actual = item.nextDouble.map(() => rng.nextDouble());
      expect(actual, `seed=${item.seed} stream=${item.stream}`).toEqual(item.nextDouble);
    }
  });

  it('同一 seed + stream 的 Next(-10, 10) 序列逐项一致', () => {
    for (const item of reference) {
      const rng = SeededRng.create(item.seed, item.stream);
      const actual = item.next.map(() => rng.next(-10, 10));
      expect(actual, `seed=${item.seed} stream=${item.stream}`).toEqual(item.next);
    }
  });

  it('不同用途的随机流互不干扰', () => {
    const turn = SeededRng.create(20261127, 'turn');
    const event = SeededRng.create(20261127, 'event');
    expect(turn.nextDouble()).not.toBe(event.nextDouble());
    expect(deriveSeed(20261127, 'turn')).not.toBe(deriveSeed(20261127, 'event'));
  });

  it('int.MinValue 种子边界可用', () => {
    const rng = SeededRng.create(-2147483648, 'turn');
    const value = rng.nextDouble();
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  });
});

/** 权威端的唯一随机源。 */
export interface IGameRng {
  nextDouble(): number;
  next(minValueInclusive: number, maxValueExclusive: number): number;
}

const MBIG = 2147483647;
const MSEED = 161803398;
const INT32_MIN = -2147483648;

/**
 * .NET 8 `System.Random(int seed)` 所用的 Net5CompatSeedImpl / CompatPrng 的 1:1 移植。
 * Knuth 56 元素减法生成器：MBIG = 2147483647，MSEED = 161803398。
 */
export class DotNetCompatRandom implements IGameRng {
  private readonly seedArray = new Int32Array(56);

  private inext = 0;

  private inextp = 21;

  constructor(seed: number) {
    const subtraction = seed === INT32_MIN ? 2147483647 : Math.abs(seed);
    let mj = MSEED - subtraction;
    this.seedArray[55] = mj;
    let mk = 1;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      this.seedArray[ii] = mk;
      mk = mj - mk;
      if (mk < 0) {
        mk += MBIG;
      }
      mj = this.seedArray[ii] ?? 0;
    }
    for (let k = 1; k < 5; k++) {
      for (let i = 1; i < 56; i++) {
        const current = this.seedArray[i] ?? 0;
        const other = this.seedArray[1 + ((i + 30) % 55)] ?? 0;
        // C# int 减法溢出后回绕，再判断负数并补 MBIG。
        let value = (current - other) | 0;
        if (value < 0) {
          value += MBIG;
        }
        this.seedArray[i] = value;
      }
    }
  }

  private internalSample(): number {
    let locINext = this.inext;
    if (++locINext >= 56) {
      locINext = 1;
    }
    let locINextp = this.inextp;
    if (++locINextp >= 56) {
      locINextp = 1;
    }
    let retVal = (this.seedArray[locINext] ?? 0) - (this.seedArray[locINextp] ?? 0);
    if (retVal === MBIG) {
      retVal--;
    }
    if (retVal < 0) {
      retVal += MBIG;
    }
    this.seedArray[locINext] = retVal;
    this.inext = locINext;
    this.inextp = locINextp;
    return retVal;
  }

  nextDouble(): number {
    return this.internalSample() * (1.0 / MBIG);
  }

  next(minValueInclusive: number, maxValueExclusive: number): number {
    if (minValueInclusive > maxValueExclusive) {
      throw new Error('minValue 不能大于 maxValue。');
    }
    if (minValueInclusive === maxValueExclusive) {
      return minValueInclusive;
    }
    const range = maxValueExclusive - minValueInclusive;
    if (range <= MBIG) {
      return Math.trunc(this.nextDouble() * range) + minValueInclusive;
    }
    return Math.trunc(this.getSampleForLargeRange() * range) + minValueInclusive;
  }

  /** .NET CompatPrng.GetSampleForLargeRange 的 1:1 移植。 */
  private getSampleForLargeRange(): number {
    let result = this.internalSample();
    if (this.internalSample() % 2 === 0) {
      result = -result;
    }
    let value = result;
    value += 2147483646;
    value /= 4294967293;
    return value;
  }
}

/**
 * 由对局种子派生一条独立随机流。
 * FNV-1a 32 位哈希（初值 2166136261、乘数 16777619），最后 unchecked((seed * 397) ^ (int)hash)。
 */
export function deriveSeed(seed: number, stream: string): number {
  if (stream.length === 0) {
    throw new Error('随机流名称不能为空。');
  }
  let hash = 2166136261;
  for (let index = 0; index < stream.length; index++) {
    const codeUnit = stream.charCodeAt(index);
    hash = Math.imul(hash ^ codeUnit, 16777619) >>> 0;
  }
  return (Math.imul(seed, 397) ^ (hash | 0)) | 0;
}

/** 种子随机源。同一 seed + 同一串意图必须复现同一局。 */
export class SeededRng implements IGameRng {
  private readonly random: DotNetCompatRandom;

  private constructor(derivedSeed: number) {
    this.random = new DotNetCompatRandom(derivedSeed);
  }

  static create(seed: number, stream: string): SeededRng {
    return new SeededRng(deriveSeed(seed, stream));
  }

  nextDouble(): number {
    return this.random.nextDouble();
  }

  next(minValueInclusive: number, maxValueExclusive: number): number {
    return this.random.next(minValueInclusive, maxValueExclusive);
  }
}

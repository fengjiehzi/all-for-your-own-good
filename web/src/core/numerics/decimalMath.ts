import Decimal from 'decimal.js';

/**
 * 精确十进制构造器：precision 28 + 银行家舍入，对齐 C# decimal 与 MidpointRounding.ToEven。
 * 所有在 C# 里使用 decimal 的计算都必须全程用本构造器串联。
 */
export const Dec = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_EVEN,
});

/** 四舍五入到整数（银行家舍入）。 */
export function roundToEvenInt(value: Decimal.Value): number {
  return new Dec(value).toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN).toNumber();
}

/** 四舍五入到指定小数位（银行家舍入）。 */
export function roundToEven(value: Decimal.Value, decimalPlaces: number): number {
  return new Dec(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_EVEN).toNumber();
}

/** 生成 Decimal。 */
export function d(value: Decimal.Value): Decimal {
  return new Dec(value);
}

/** 复刻 C# `(int)decimal` 的向零截断。 */
export function truncateToInt(value: Decimal): number {
  return value.trunc().toNumber();
}

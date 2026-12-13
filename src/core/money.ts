/** 금액 규칙을 한 곳에 고정한다. */

/*
 * 정확한 십진 계산. 입력 숫자는 사용자가 입력한 십진 값(Number 의 최단 십진 표기)으로 보고,
 * BigInt 정수로 바꿔 곱셈·나눗셈을 한 뒤 원 단위로 한 번만 반올림·절사한다.
 * 부동소수 보정(toPrecision 등)을 쓰지 않으므로 금액 크기와 관계없이 원 단위가 정확하다.
 * 결과가 안전 정수(±9,007조)를 넘으면 RangeError — 호출 측은 '금액 범위 초과'로 표시한다.
 */
type Dec = [bigint, number]; // [정수, 소수 자릿수]
function dec(x: number): Dec {
  if (!Number.isFinite(x)) throw new RangeError("금액 계산 범위 밖(숫자 아님)");
  let s = String(x);
  let neg = false;
  if (s.startsWith("-")) { neg = true; s = s.slice(1); }
  let exp = 0;
  const ei = s.search(/e/i);
  if (ei >= 0) { exp = Number(s.slice(ei + 1)); s = s.slice(0, ei); }
  const [ip, fp = ""] = s.split(".");
  let v = BigInt(ip + fp);
  let scale = fp.length - exp;
  if (scale < 0) { v *= 10n ** BigInt(-scale); scale = 0; }
  return [neg ? -v : v, scale];
}
const P10 = (n: number) => 10n ** BigInt(n);
/** a/b, 0.5 는 올림(+∞ 방향, Math.round 와 같음). b > 0 */
function roundDiv(a: bigint, b: bigint): bigint {
  const q = (2n * a + b) / (2n * b);
  // BigInt 나눗셈은 0 방향 절사 → 음수에서 floor 보정
  return 2n * a + b < 0n && (2n * a + b) % (2n * b) !== 0n ? q - 1n : q;
}
function floorDiv(a: bigint, b: bigint): bigint { const q = a / b; return a < 0n && a % b !== 0n ? q - 1n : q; }
function ceilDiv(a: bigint, b: bigint): bigint { return -floorDiv(-a, b); }
function toWon(x: bigint): number {
  const n = Number(x);
  if (!Number.isSafeInteger(n)) throw new RangeError("금액 범위 초과");
  return n;
}

/** 곱의 원 단위 반올림(0.5 올림). 행 금액 = 수량×단가, 용역 = 인원×시간×단가 */
export function mulRound(...factors: number[]): number {
  let v = 1n, sc = 0;
  for (const f of factors) { const [a, s] = dec(f); v *= a; sc += s; }
  return toWon(roundDiv(v, P10(sc)));
}
/** 행 금액: 수량×단가, 원 단위 반올림(0.5 올림) */
export const lineAmount = (qty: number, unit: number) => mulRound(qty, unit);

/** 요율 금액: 기준×요율(%), 원 미만 절사 */
export function pct(base: number, ratePct: number): number {
  const [b, sb] = dec(base);
  const [r, sr] = dec(ratePct);
  return toWon(floorDiv(b * r, P10(sb + sr) * 100n));
}

export const VAT_RATE = 10;
export const vatOf = (supply: number) => pct(supply, VAT_RATE);
/** 부가세 포함 금액 → 공급가액 = round(금액 × 10 / 11). 공급가 변환은 반드시 이 함수만 쓴다 */
export function supplyOf(vatIncluded: number): number {
  const [v, s] = dec(vatIncluded);
  return toWon(roundDiv(v * 10n, 11n * P10(s)));
}
/** 부가세 별도 금액 → 부가세 포함(공급가 + floor 10%) */
export const withVat = (supply: number) => supply + vatOf(supply);
/** 부가세 포함 투찰액 기준 이익 = 공급가 − 실행원가 */
export const profitOf = (bidVatIncluded: number, ownCost: number) => supplyOf(bidVatIncluded) - ownCost;

/**
 * 손익분기 투찰액: profitOf(b, 원가) ≥ 0 인 최소 정수 b.
 * round(10b/11) ≥ c ⇔ 10b/11 ≥ c − 0.5 ⇔ b ≥ (11c − 5.5)/10, b 정수 ⇒ b = ceil((11c − 5)/10) (정수 원가).
 */
export function breakEvenBid(ownCost: number): number {
  const c = BigInt(Math.ceil(ownCost));
  const b = ceilDiv(11n * c - 5n, 10n);
  return toWon(b < 0n ? 0n : b);
}

/** 계산이 범위를 넘으면 null(호출 측이 '금액 범위 초과'로 표시) */
export function tryWon(f: () => number): number | null {
  try { return f(); } catch (e) { if (e instanceof RangeError) return null; throw e; }
}

/** 원 단위 금액 상한(1,000조 원). 이보다 크면 입력 실수로 본다 */
export const MAX_WON = 1e15;

export function fmtWon(n: number | null | undefined, unknown = "미확인"): string {
  if (n === null || n === undefined || Number.isNaN(n)) return unknown;
  return Math.round(n).toLocaleString("ko-KR");
}

/** 1억 2,300만 형태(요약용) */
export function fmtKoreanUnit(n: number | null | undefined): string {
  if (n === null || n === undefined) return "미확인";
  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  if (eok && man) return `${eok}억 ${man.toLocaleString("ko-KR")}만`;
  if (eok) return `${eok}억`;
  if (man) return `${man.toLocaleString("ko-KR")}만`;
  return n.toLocaleString("ko-KR");
}

export function fmtPct(r: number | null | undefined, digits = 2): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return "-";
  return `${(r * 100).toFixed(digits)}%`;
}

/** 입력 문자열 → 숫자. 빈 값=null(미확인). 음수·문자·지수 표기는 오류. integer=원 단위 금액(소수 불가) */
export function parseAmount(s: string, integer = false): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = s.replace(/[,\s원]/g, "");
  if (t === "") return { ok: true, value: null };
  if (t.startsWith("-")) return { ok: false, error: "음수 불가" };
  if (/[eE]/.test(t)) return { ok: false, error: "지수 표기 불가" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: "숫자만 입력" };
  if (integer && t.includes(".")) return { ok: false, error: "원 단위 정수만" };
  const n = Number(t);
  if (!Number.isFinite(n) || n > MAX_WON || (!t.includes(".") && !Number.isSafeInteger(n))) return { ok: false, error: "금액이 너무 큼(1,000조 원 초과)" };
  return { ok: true, value: n };
}

/** 금액 규칙을 한 곳에 고정한다. */

/** 부동소수 표현 오차 제거(1.005×100 = 100.49999… → 100.5). 유효숫자 12자리는 1조 원대까지 원 단위 정확 */
const clean = (x: number) => Number(x.toPrecision(12));
/** 행 금액: 수량×단가, 원 단위 반올림(0.5 올림) */
export const lineAmount = (qty: number, unit: number) => Math.round(clean(qty * unit));

/** 요율 금액: 기준×요율(%), 원 미만 절사. 부동소수 오차(719.0 → 718.999…) 보정 */
export const pct = (base: number, ratePct: number) => Math.floor(clean((base * ratePct) / 100) + 1e-9);

export const VAT_RATE = 10;
export const vatOf = (supply: number) => pct(supply, VAT_RATE);
/** 부가세 포함 금액 → 공급가액 */
export const supplyOf = (vatIncluded: number) => Math.round(clean((vatIncluded * 10) / 11));

/** 손익분기 투찰액: supplyOf(투찰액) − 실행원가 ≥ 0 이 되는 최소 정수 투찰액(이익 계산과 같은 변환을 쓴다) */
export function breakEvenBid(ownCost: number): number {
  let b = Math.max(0, Math.floor((ownCost * 11) / 10) - 2);
  while (supplyOf(b) < ownCost) b++;
  while (b > 0 && supplyOf(b - 1) >= ownCost) b--;
  return b;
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

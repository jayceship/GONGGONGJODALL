/** 금액 규칙을 한 곳에 고정한다. */

/** 행 금액: 수량×단가, 원 단위 반올림 */
export const lineAmount = (qty: number, unit: number) => Math.round(qty * unit);

/** 요율 금액: 기준×요율(%), 원 미만 절사. 부동소수 오차(719.0 → 718.999…) 보정 */
export const pct = (base: number, ratePct: number) => Math.floor((base * ratePct) / 100 + 1e-6);

export const VAT_RATE = 10;
export const vatOf = (supply: number) => pct(supply, VAT_RATE);
/** 부가세 포함 금액 → 공급가액 */
export const supplyOf = (vatIncluded: number) => Math.round(vatIncluded / 1.1);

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

/** 입력 문자열 → 숫자. 빈 값=null(미확인). 음수·문자는 오류 */
export function parseAmount(s: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = s.replace(/[,\s원]/g, "");
  if (t === "") return { ok: true, value: null };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, error: "숫자만 입력" };
  if (n < 0) return { ok: false, error: "음수 불가" };
  return { ok: true, value: n };
}

import type { ConstructionResult } from "./construction";
import { fmtWon } from "./money";
import type { ServiceResult } from "./service";
import type { ConstructionEstimate, ServiceEstimate } from "./types";

export interface Issue { level: "오류" | "경고" | "참고"; target: string; msg: string }
type NoticeAmounts = { budget?: number | null; basePrice?: number | null; lowerRate?: number | null } | null;

const RATE_CAP: Partial<Record<string, number>> = { overhead: 6, profit: 15 };

function bidChecks(issues: Issue[], bid: { amount: number; breakEven: number } | null, total: number | null, notice: NoticeAmounts) {
  if (bid && bid.amount < bid.breakEven) issues.push({ level: "경고", target: "투찰액", msg: `투찰액이 손익분기(${fmtWon(bid.breakEven)}원)보다 낮음 — 손실 예상` });
  if (bid && notice?.basePrice && notice.lowerRate) {
    const line = Math.ceil((notice.basePrice * notice.lowerRate) / 100);
    if (bid.amount < line) issues.push({ level: "참고", target: "투찰액", msg: `기초금액×낙찰하한율 낙찰하한 참고선(${fmtWon(line)}원) 미만 — 예정가격은 개찰 시 확정되므로 참고용` });
  }
  // 입력 실수 방지: 산출 총액(또는 기초금액)의 3배를 넘는 투찰액
  const ref = total ?? (notice?.basePrice ? Math.round(notice.basePrice * 1.1) : null);
  if (bid && ref && bid.amount > ref * 3) issues.push({ level: "오류", target: "투찰액", msg: `투찰액 ${fmtWon(bid.amount)}원이 ${total !== null ? "산출 총액" : "기초금액"}(${fmtWon(ref)}원)의 3배를 넘음 — 입력 실수인지 확인` });
  if (total !== null && notice?.budget) {
    const withVat = notice.budget * 1.1;
    const diff = (total - withVat) / withVat;
    if (Math.abs(diff) > 0.2) issues.push({ level: "경고", target: "총액", msg: `산출 총액이 추정가격(부가세 포함 ${fmtWon(Math.round(withVat))}원)과 ${(diff * 100).toFixed(1)}% 차이 — 물량 누락 또는 단가 확인` });
  }
}

export function validateConstruction(est: ConstructionEstimate, r: ConstructionResult, notice: NoticeAmounts): Issue[] {
  const issues: Issue[] = [];
  if (r.empty) issues.push({ level: "오류", target: "물량내역", msg: "물량내역 미작성 — 0원이 아니라 산출 불가" });
  for (const m of r.missingRates) issues.push({ level: "오류", target: m, msg: "요율 미입력 — 0%로 계산하지 않음. 요율 표에서 입력(적용 제외면 0 입력)" });
  for (const u of r.unknownLines) issues.push({ level: "오류", target: u.name || "(이름 없음)", msg: `${u.fields.join("·")} 미확인 — 합계 산출 불가` });
  const names = new Map<string, number>();
  for (const l of est.lines) {
    if (l.qty === 0) issues.push({ level: "경고", target: l.name, msg: "수량 0 — 삭제 또는 수량 확인" });
    if (!l.name.trim()) issues.push({ level: "경고", target: "(이름 없음)", msg: "품명 누락" });
    const k = `${l.name}|${l.spec}`;
    names.set(k, (names.get(k) ?? 0) + 1);
  }
  for (const [k, c] of names) if (c > 1 && k.split("|")[0]) issues.push({ level: "경고", target: k.split("|")[0], msg: `중복 품명 ${c}행 — 이중 계상 여부 확인` });
  for (const rt of est.rates) {
    const cap = RATE_CAP[rt.key];
    if (cap !== undefined && rt.rate > cap) issues.push({ level: "경고", target: rt.label, msg: `${rt.label}율 ${rt.rate}% — 통상 상한 ${cap}% 초과, 발주처 기준 확인` });
    if (rt.rate < 0) issues.push({ level: "오류", target: rt.label, msg: "음수 요율" });
  }
  bidChecks(issues, r.bid, r.total, notice);
  if (r.complete && est.bidAmount === null) issues.push({ level: "참고", target: "투찰액", msg: "투찰액 입력 시 예상 이익 계산" });
  return issues;
}

export function validateService(est: ServiceEstimate, r: ServiceResult, notice: NoticeAmounts): Issue[] {
  const issues: Issue[] = r.unknown.map((u) => ({ level: "오류" as const, target: u.split(":")[0], msg: `${u} 미확인 — 합계 산출 불가` }));
  if (!est.months) issues.push({ level: "경고", target: "기간", msg: "수행 기간 미입력" });
  if (!est.deliverables.length) issues.push({ level: "경고", target: "과업", msg: "과업 산출물 미등록" });
  for (const s of est.staff) if (s.hours === 0 || s.headcount === 0) issues.push({ level: "경고", target: s.role, msg: "인원 또는 시간 0" });
  if (est.months && r.totalHours && est.staff.some((s) => s.hours && s.hours > est.months! * 209)) issues.push({ level: "경고", target: "투입시간", msg: "1인 투입시간이 기간×월 209시간 초과" });
  bidChecks(issues, r.bid, r.total, notice);
  return issues;
}

/** 공고의 구조화 값(API·CSV)과 원문 추출값을 대조해 누락·불일치를 찾는다. */
export function noticeConsistency(n: { closeAt?: string | null; budget?: number | null; basePrice?: number | null; lowerRate?: number | null; text: string }, x: { closeAt: string | null; budget: number | null; basePrice: number | null; lowerRate: number | null }): Issue[] {
  const out: Issue[] = [];
  const pairs: [string, unknown, unknown][] = [
    ["입찰 마감", n.closeAt ?? null, x.closeAt],
    ["추정가격", n.budget ?? null, x.budget],
    ["기초금액", n.basePrice ?? null, x.basePrice],
    ["낙찰하한율", n.lowerRate ?? null, x.lowerRate],
  ];
  for (const [label, a, b] of pairs) {
    if (a !== null && b !== null && a !== b) out.push({ level: "경고", target: label, msg: `불일치 — 목록값 ${a} / 원문 ${b}. 원문을 우선 확인` });
    else if (a === null && b === null) out.push({ level: "참고", target: label, msg: "목록·원문 모두 없음 — 공고문 확인" });
    else if (a === null) out.push({ level: "참고", target: label, msg: `목록값 누락 — 원문값 ${b} 사용 가능` });
  }
  return out;
}

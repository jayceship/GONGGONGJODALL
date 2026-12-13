import { breakEvenBid, lineAmount, MAX_WON, mulRound, pct, supplyOf, tryWon, vatOf } from "./money";
import type { BidCalc } from "./construction";
import type { ServiceEstimate } from "./types";

export interface ServiceResult {
  complete: boolean;
  unknown: string[];
  staffAmounts: Record<string, number | null>;
  expenseAmounts: Record<string, number | null>;
  labor: number; // 직접인건비(확인분)
  overhead: number; // 제경비
  techFee: number; // 기술료
  expense: number; // 직접경비(확인분)
  totalHours: number;
  supply: number | null;
  vat: number | null;
  total: number | null;
  /** 실행원가 = 직접인건비 + 제경비 + 직접경비 (기술료는 이익 성격이라 제외) */
  ownCost: number | null;
  bid: BidCalc | null;
}

export function calcService(est: ServiceEstimate): ServiceResult {
  const unknown: string[] = [];
  const staffAmounts: Record<string, number | null> = {};
  const expenseAmounts: Record<string, number | null> = {};
  let labor = 0, expense = 0, totalHours = 0;

  for (const s of est.staff) {
    const miss = [s.headcount === null && "인원", s.hours === null && "시간", s.rate === null && "단가"].filter(Boolean);
    if (miss.length) unknown.push(`인원: ${s.role || "(이름 없음)"} ${miss.join("·")}`);
    if (s.headcount !== null && s.hours !== null) totalHours += s.headcount * s.hours;
    // 인원×시간×단가를 한 번에 정확히 곱한다(중간 부동소수 곱셈 없음)
    let amt = s.headcount === null || s.hours === null || s.rate === null ? null : tryWon(() => mulRound(s.headcount!, s.hours!, s.rate!));
    if (amt !== null && amt > MAX_WON) amt = null;
    if (amt === null && !miss.length) unknown.push(`인원: ${s.role || "(이름 없음)"} 금액 범위 초과(1,000조 원)`);
    staffAmounts[s.id] = amt;
    if (amt !== null) labor += amt;
  }
  for (const e of est.expenses) {
    const miss = [e.qty === null && "수량", e.unitPrice === null && "단가"].filter(Boolean);
    if (miss.length) unknown.push(`경비: ${e.name || "(이름 없음)"} ${miss.join("·")}`);
    let amt = e.qty === null || e.unitPrice === null ? null : tryWon(() => lineAmount(e.qty!, e.unitPrice!));
    if (amt !== null && amt > MAX_WON) amt = null;
    if (amt === null && !miss.length) unknown.push(`경비: ${e.name || "(이름 없음)"} 금액 범위 초과(1,000조 원)`);
    expenseAmounts[e.id] = amt;
    if (amt !== null) expense += amt;
  }

  if (labor + expense > MAX_WON) unknown.push("합계 금액 범위 초과(1,000조 원)");
  // 인력·경비가 하나도 없으면 0원이 아니라 미작성
  if (!est.staff.length && !est.expenses.length) unknown.push("내역 미작성: 투입 인력과 경비가 없음");
  const overhead = pct(labor, est.overheadRate);
  const techFee = pct(labor + overhead, est.techFeeRate);
  const complete = unknown.length === 0;
  const supply = complete ? labor + overhead + techFee + expense : null;
  const vat = supply === null ? null : vatOf(supply);
  const ownCost = complete ? labor + overhead + expense : null;
  let bid: BidCalc | null = null;
  if (ownCost !== null && est.bidAmount !== null && est.bidAmount > 0) {
    const s = supplyOf(est.bidAmount);
    const profit = s - ownCost;
    bid = { amount: est.bidAmount, supply: s, profit, profitRate: Math.round((profit / s) * 1e6) / 1e6, breakEven: breakEvenBid(ownCost) };
  }
  return { complete, unknown, staffAmounts, expenseAmounts, labor, overhead, techFee, expense, totalHours, supply, vat, total: supply === null || vat === null ? null : supply + vat, ownCost, bid };
}

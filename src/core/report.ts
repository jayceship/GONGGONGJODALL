import type { ConstructionResult } from "./construction";
import type { Check } from "./eligibility";
import type { Plan } from "./goods";
import { fmtPct, fmtWon, breakEvenBid } from "./money";
import type { ServiceResult } from "./service";
import type { Issue } from "./validate";
import type { Company, ConstructionEstimate, GoodsItem, Kind, Mode, Notice, ServiceEstimate } from "./types";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface ReportInput {
  title: string;
  kind: Kind;
  mode: Mode;
  notice: Notice | null;
  company: Company | null;
  checks: Check[];
  issues: Issue[];
  generatedAt: string;
  construction?: ConstructionEstimate;
  result?: ConstructionResult;
  service?: ServiceEstimate;
  serviceResult?: ServiceResult;
  goodsItems?: GoodsItem[];
  plan?: Plan | null;
  top?: Plan[];
  bidAmount?: number | null;
}

const row = (cells: unknown[], num: boolean[] = []) => `<tr>${cells.map((c, i) => `<td${num[i] ? ' class="n"' : ""}>${esc(c)}</td>`).join("")}</tr>`;
const head = (cells: string[], num: boolean[] = []) => `<tr>${cells.map((c, i) => `<th${num[i] ? ' class="n"' : ""}>${esc(c)}</th>`).join("")}</tr>`;

export function renderReport(x: ReportInput): string {
  const parts: string[] = [];
  parts.push(`<header><h1>${esc(x.title)}</h1><p class="meta">${esc(x.kind)} 검토 보고서 · 작성 ${esc(x.generatedAt)}${x.mode === "demo" ? ' · <b class="demo">시연 모드 — 가상 데이터</b>' : ""}</p></header>`);
  if (x.notice) {
    const n = x.notice;
    parts.push(`<h2>1. 공고 개요</h2><table>${row(["공고번호", n.bidNo])}${row(["공고명", n.title])}${row(["공고기관", n.org])}${row(["입찰 마감", n.closeAt?.replace("T", " ") ?? "미확인"])}${row(["추정가격", fmtWon(n.budget) + "원"])}${row(["기초금액", fmtWon(n.basePrice) + "원"])}${row(["낙찰하한율", n.lowerRate ? n.lowerRate + "%" : "미확인"])}</table>`);
  }
  if (x.checks.length) {
    parts.push(`<h2>2. 자격 대조${x.company ? ` — ${esc(x.company.name)}` : ""}</h2><table>${head(["항목", "판정", "요구", "공고 원문 근거", "회사 근거"])}${x.checks.map((c) => row([c.label, c.status, c.requirement, c.evidence, c.basis])).join("")}</table>`);
  }
  if (x.construction && x.result) {
    const r = x.result;
    const N = [false, false, false, true, true, true, true, true];
    parts.push(`<h2>3. 물량내역</h2><table>${head(["품명", "규격", "단위", "수량", "재료비", "노무비", "경비", "합계"], N)}${x.construction.lines.map((l) => { const a = r.lineAmounts[l.id]; return row([l.name, l.spec, l.unit, l.qty ?? "미확인", fmtWon(a?.material), fmtWon(a?.labor), fmtWon(a?.expense), fmtWon(a?.sum)], N); }).join("")}</table>`);
    parts.push(`<h2>4. 원가 집계 (직접비·간접비·세금 분리)</h2><table>${head(["구분", "기준", "요율", "금액"], [false, true, true, true])}${row(["재료비", "", "", fmtWon(r.direct.material)], [false, true, true, true])}${row(["직접노무비", "", "", fmtWon(r.direct.labor)], [false, true, true, true])}${row(["직접경비", "", "", fmtWon(r.direct.expense)], [false, true, true, true])}${r.indirect.map((i) => row([i.label, `${i.basisLabel} ${fmtWon(i.base)}`, `${i.rate}%`, fmtWon(i.amount)], [false, true, true, true])).join("")}${row(["순공사원가", "", "", fmtWon(r.netCost)], [false, true, true, true])}${row(["공급가액(원가계산)", "", "", fmtWon(r.supply)], [false, true, true, true])}${row(["부가세", "", "10%", fmtWon(r.vat)], [false, true, true, true])}${row(["총액", "", "", fmtWon(r.total)], [false, true, true, true])}</table><p class="note">요율 출처: ${esc(x.construction.rates[0]?.source ?? "")}</p>`);
    parts.push(bidSection(r.ownCost, r.bid));
  }
  if (x.service && x.serviceResult) {
    const r = x.serviceResult;
    const N = [false, false, true, true, true, true];
    parts.push(`<h2>3. 투입 인력 (수행기간 ${esc(x.service.months ?? "미입력")}개월)</h2><table>${head(["역할", "등급", "인원", "시간", "시간단가", "금액"], N)}${x.service.staff.map((s) => row([s.role, s.grade, s.headcount ?? "미확인", s.hours ?? "미확인", fmtWon(s.rate), fmtWon(r.staffAmounts[s.id])], N)).join("")}</table>`);
    parts.push(`<h2>4. 원가 집계</h2><table>${row(["직접인건비", fmtWon(r.labor)], [false, true])}${row([`제경비 (${x.service.overheadRate}%)`, fmtWon(r.overhead)], [false, true])}${row([`기술료 (${x.service.techFeeRate}%)`, fmtWon(r.techFee)], [false, true])}${row(["직접경비", fmtWon(r.expense)], [false, true])}${row(["공급가액", fmtWon(r.supply)], [false, true])}${row(["부가세", fmtWon(r.vat)], [false, true])}${row(["총액", fmtWon(r.total)], [false, true])}</table>`);
    parts.push(`<h3>과업 산출물</h3><table>${head(["산출물", "제출 시점", "상태"])}${x.service.deliverables.map((d) => row([d.name, d.due, d.status])).join("")}</table>`);
    parts.push(bidSection(r.ownCost, r.bid));
  }
  if (x.goodsItems && x.plan !== undefined) {
    const p = x.plan;
    parts.push(`<h2>3. 품목</h2><table>${head(["품명", "제조사", "모델", "규격", "포장", "수량"], [false, false, false, false, false, true])}${x.goodsItems.map((i) => row([i.name, i.maker, i.model, i.spec, i.packUnit, i.qty], [false, false, false, false, false, true])).join("")}</table>`);
    if (p) parts.push(`<h2>4. 선택 구매안 — ${esc(p.label)}</h2><table>${row(["공급가 합계", fmtWon(p.supply)], [false, true])}${row(["부가세", fmtWon(p.vat)], [false, true])}${row(["총액", fmtWon(p.total)], [false, true])}${row(["공급처 수", p.supplierCount], [false, true])}${row(["계산 방식", p.method])}</table><ul>${p.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`);
    if (x.top?.length) parts.push(`<h3>상위 ${x.top.length}안</h3><table>${head(["안", "공급가", "공급처", "근거"], [false, true, true, false])}${x.top.map((t) => row([t.label, fmtWon(t.supply), t.supplierCount, t.reasons.join(" / ")], [false, true, true, false])).join("")}</table>`);
    if (p?.supply != null && x.bidAmount) {
      const supply = Math.round(x.bidAmount / 1.1);
      parts.push(`<h2>5. 투찰 검토</h2><table>${row(["투찰액(부가세 포함)", fmtWon(x.bidAmount)], [false, true])}${row(["예상 이익(공급가 기준)", fmtWon(supply - p.supply)], [false, true])}${row(["손익분기 투찰액", fmtWon(Math.ceil(p.supply * 1.1))], [false, true])}</table>`);
    }
  }
  if (x.issues.length) parts.push(`<h2>누락·불일치 점검</h2><table>${head(["수준", "대상", "내용"])}${x.issues.map((i) => row([i.level, i.target, i.msg])).join("")}</table>`);
  parts.push(`<footer>예상 이익은 입력한 투찰액과 산출 원가의 차이일 뿐이며 낙찰 가능성을 뜻하지 않습니다. 요율·단가는 발주처 공고와 최신 고시로 확인하십시오.</footer>`);

  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(x.title)}</title><style>
body{font-family:"Pretendard","Malgun Gothic",sans-serif;color:#0f1d33;margin:24px 32px;font-size:12px}
h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 6px;border-bottom:1px solid #1d3f8f;padding-bottom:3px}h3{font-size:13px;margin:14px 0 4px}
.meta{color:#556;margin:0}.demo{color:#a33}table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9d2e0;padding:3px 6px;text-align:left;vertical-align:top}
th{background:#eef2f8}.n{text-align:right;font-variant-numeric:tabular-nums}.note,footer{color:#556;font-size:11px}footer{margin-top:24px;border-top:1px solid #c9d2e0;padding-top:6px}
@media print{body{margin:10mm}}</style></head><body>${parts.join("\n")}</body></html>`;
}

function bidSection(ownCost: number | null, bid: { amount: number; supply: number; profit: number; profitRate: number; breakEven: number } | null) {
  if (ownCost === null) return `<h2>5. 투찰 검토</h2><p>미확인 원가가 있어 이익을 산출하지 않았습니다.</p>`;
  if (!bid) return `<h2>5. 투찰 검토</h2><table>${row(["실행원가(이윤·부가세 제외)", fmtWon(ownCost)], [false, true])}${row(["손익분기 투찰액(부가세 포함)", fmtWon(breakEvenBid(ownCost))], [false, true])}</table><p>투찰액 미입력</p>`;
  return `<h2>5. 투찰 검토</h2><table>${row(["투찰액(부가세 포함)", fmtWon(bid.amount)], [false, true])}${row(["투찰 공급가액", fmtWon(bid.supply)], [false, true])}${row(["실행원가(이윤·부가세 제외)", fmtWon(ownCost)], [false, true])}${row(["예상 이익", fmtWon(bid.profit)], [false, true])}${row(["이익률(공급가 대비)", fmtPct(bid.profitRate)], [false, true])}${row(["손익분기 투찰액", fmtWon(bid.breakEven)], [false, true])}</table>`;
}

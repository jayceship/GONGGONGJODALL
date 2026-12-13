import { canonicalRegion } from "./extract";
import { fmtWon } from "./money";
import type { Company, Notice, Verdict } from "./types";

export interface Check {
  key: "licenses" | "region" | "performance" | "briefing" | "jointVenture" | "deadline";
  label: string;
  status: Verdict;
  requirement: string; // 요구 내용(해석)
  evidence: string; // 공고 원문 근거 문장
  basis: string; // 회사 정보 근거
  next: string; // 다음 행동
}

const day = (iso: string) => iso.slice(0, 10);
const NO_EVIDENCE = "원문에서 해당 문장을 찾지 못함";

export function checkEligibility(n: Notice, c: Company, today: string): Check[] {
  const ev = n.req.evidence ?? {};
  const out: Check[] = [];
  const jvOk = !!n.req.jointVenture?.allowed;

  // 1. 면허
  {
    const need = n.req.licenses;
    if (!need.length) {
      out.push({ key: "licenses", label: "면허(업종)", status: "확인필요", requirement: "원문에서 면허 조건 미확인", evidence: ev.licenses ?? NO_EVIDENCE, basis: `보유: ${c.licenses.map((l) => l.name).join(", ") || "없음"}`, next: "공고 원문의 입찰참가자격 항목 확인" });
    } else {
      const has = (nm: string) => c.licenses.some((l) => l.name === nm && (!l.validUntil || !n.closeAt || l.validUntil >= day(n.closeAt)));
      const lacking = n.req.licenseAny ? (need.some(has) ? [] : need) : need.filter((nm) => !has(nm));
      const partner = c.jvPartners.find((p) => (n.req.licenseAny ? lacking.some((nm) => p.licenses.includes(nm)) : lacking.every((nm) => p.licenses.includes(nm))));
      const status: Verdict = lacking.length === 0 ? "충족" : jvOk && partner ? "확인필요" : "불충족";
      out.push({
        key: "licenses", label: "면허(업종)", status, requirement: need.join(n.req.licenseAny ? " 또는 " : ", "), evidence: ev.licenses ?? NO_EVIDENCE,
        basis: lacking.length === 0 ? `보유 면허 일치: ${need.join(", ")}` : partner ? `미보유: ${lacking.join(", ")} — 공동수급 협력사 ${partner.name} 보유` : `미보유: ${lacking.join(", ")}`,
        next: status === "충족" ? "면허 유효기간이 마감일 이후인지 확인" : status === "확인필요" ? "공동수급 협정서·분담 방식 검토" : "참가 불가 — 다른 공고 검토",
      });
    }
  }
  // 2. 지역
  {
    const lim = n.req.regionLimit;
    const mine = canonicalRegion(c.region);
    let status: Verdict, basis: string;
    if (lim === undefined) { status = "확인필요"; basis = `회사 소재지: ${c.region}`; }
    else if (lim === null) { status = "충족"; basis = "지역 제한 없음"; }
    else if (mine === lim) { status = "충족"; basis = `회사 소재지 ${c.region} ⊂ ${lim}`; }
    else {
      const partner = c.jvPartners.find((p) => canonicalRegion(p.region) === lim);
      status = jvOk && partner ? "확인필요" : "불충족";
      basis = `회사 소재지 ${c.region} — ${lim} 아님${partner ? ` / 협력사 ${partner.name}(${partner.region})` : ""}`;
    }
    out.push({ key: "region", label: "지역", status, requirement: lim === undefined ? "원문에서 지역 조건 미확인" : lim ?? "제한 없음", evidence: ev.region ?? NO_EVIDENCE, basis, next: status === "충족" ? "공고일 전일 기준 본점 소재지 유지 여부 확인" : status === "확인필요" ? (lim === undefined ? "원문에서 지역 제한 확인" : "지역업체와 공동수급 검토") : "참가 불가" });
  }
  // 3. 실적
  {
    const p = n.req.performance;
    if (!p) {
      out.push({ key: "performance", label: "실적", status: p === null ? "충족" : "확인필요", requirement: p === null ? "실적 제한 없음" : "원문에서 실적 조건 미확인", evidence: ev.performance ?? NO_EVIDENCE, basis: `등록 실적 ${c.performance.length}건`, next: p === null ? "-" : "원문에서 실적 조건 확인" });
    } else {
      const from = p.years ? `${Number(today.slice(0, 4)) - p.years}${today.slice(4, 10)}` : "0000";
      const eligible = c.performance.filter((x) => x.kind === n.kind && x.date >= from);
      const best = eligible.sort((a, b) => b.amount - a.amount)[0];
      const status: Verdict = p.minAmount === null ? "확인필요" : best && best.amount >= p.minAmount ? "충족" : "불충족";
      out.push({
        key: "performance", label: "실적", status, requirement: p.desc, evidence: ev.performance ?? NO_EVIDENCE,
        basis: best ? `최대 단일 실적: ${best.title} ${fmtWon(best.amount)}원 (${best.date})` : `기간 내 ${n.kind} 실적 없음`,
        next: status === "충족" ? "실적증명서 발급 준비" : status === "확인필요" ? "실적 기준 금액 확인" : "공동수급으로 실적 보완 가능 여부 검토",
      });
    }
  }
  // 4. 현장설명
  {
    const b = n.req.briefing;
    let status: Verdict, basis: string, next: string;
    if (b === undefined || b === null) { status = b === null ? "충족" : "확인필요"; basis = b === null ? "현장설명 없음" : "원문에서 현장설명 항목 미확인"; next = b === null ? "-" : "원문 확인"; }
    else if (!b.mandatory) { status = "충족"; basis = "참석 의무 없음"; next = "-"; }
    else if (b.at && day(b.at) < today) { status = "불충족"; basis = `현장설명 일시 경과(${b.at.replace("T", " ")})`; next = "참가 불가"; }
    else { status = "확인필요"; basis = `참석 의무: ${b.at?.replace("T", " ") ?? "일시 미확인"} ${b.place ?? ""}`.trim(); next = "현장설명 참석 일정 등록"; }
    out.push({ key: "briefing", label: "현장설명", status, requirement: b ? (b.mandatory ? "참석 의무" : "참석 선택") : "미확인", evidence: ev.briefing ?? NO_EVIDENCE, basis, next });
  }
  // 5. 공동수급
  {
    const j = n.req.jointVenture;
    const status: Verdict = j === undefined ? "확인필요" : "충족";
    const desc = !j ? (j === undefined ? "원문에서 공동수급 항목 미확인" : "-") : j.allowed ? `허용 ${j.type ?? ""}${j.maxMembers ? `, ${j.maxMembers}개사 이하` : ""}${j.regionShareMin ? `, 지역업체 ${j.regionShareMin}% 이상` : ""}` : "불허 — 단독 참가";
    out.push({ key: "jointVenture", label: "공동수급", status, requirement: desc, evidence: ev.jointVenture ?? NO_EVIDENCE, basis: c.jvPartners.length ? `협력사 ${c.jvPartners.length}곳 등록` : "등록 협력사 없음", next: j?.allowed ? "단독 충족 여부와 비교해 구성 결정" : "-" });
  }
  // 6. 기한
  {
    const at = n.closeAt;
    let status: Verdict, basis: string;
    if (!at) { status = "확인필요"; basis = "마감 일시 미확인"; }
    else {
      const d = Math.round((Date.parse(day(at)) - Date.parse(today)) / 86400000);
      status = d < 0 ? "불충족" : "충족";
      basis = d < 0 ? `마감 경과 (${at.replace("T", " ")})` : `D-${d} (${at.replace("T", " ")})`;
    }
    out.push({ key: "deadline", label: "입찰 마감", status, requirement: at?.replace("T", " ") ?? "미확인", evidence: ev.deadline ?? NO_EVIDENCE, basis, next: status === "충족" ? "전자입찰 서류 준비" : status === "불충족" ? "참가 불가" : "원문에서 마감 일시 확인" });
  }
  return out;
}

export function overall(checks: Check[]): Verdict {
  if (checks.some((c) => c.status === "불충족")) return "불충족";
  if (checks.some((c) => c.status === "확인필요")) return "확인필요";
  return "충족";
}

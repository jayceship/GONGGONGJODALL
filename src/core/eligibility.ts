import { briefingNeed, canonicalRegion } from "./extract";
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
/** today 는 "YYYY-MM-DD"(날짜만) 또는 "YYYY-MM-DDTHH:mm"(한국 시각). */
const hasTime = (s: string) => /T\d{2}:\d{2}/.test(s);
const minus1 = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
/** 기업별 현장설명 참석 등록 키(기업 이름, 비어 있으면 '우리 회사') */
export const attendanceKey = (c: Pick<Company, "name">) => c.name.trim() || "(우리 회사)";

const NOISE = /^(실적[:：]?|최근|\d+\s*년|\d+년간|이내|이상|이하|단일|동일|유사|해당|관련|보유|업체|자|금액|기준|계약|준공|완료|[\d,.]+\s*(억|천만|만)?\s*원?|[\d,.]+억원|\(.*\)|[:：·,])$/;
/**
 * 실적 요구 문장에서 공종 읽기. 띄어쓰기와 관계없이 읽는다("실내건축 공사" = "실내건축공사").
 * - { kind: "type", value }: 특정 공종 요구
 * - { kind: "any" }: 공종 제한 없음("공사 실적 1억원 이상")
 * - { kind: "unknown" }: 공종을 읽지 못함 → 다른 공종 실적으로 충족 처리하지 않음
 */
export function workType(desc: string): { kind: "type"; value: string } | { kind: "any" } | { kind: "unknown" } {
  const rest = desc.split(/\s+/).filter((t) => t && !NOISE.test(t)).join("");
  const core = rest.replace(/실적|보유|업체|이상|이내|(\d[\d,.]*\s*(억|천만|만)?\s*원)/g, "");
  if (!core || /^(공사|용역|물품|제조|납품|구매)$/.test(core)) return { kind: "any" };
  const m = core.match(/([가-힣·]{2,14}?(?:공사|용역|제조|납품|설비))$/) ?? core.match(/([가-힣·]{2,14}(?:공사|용역|제조|납품|설비))/);
  if (m && !/^(공사|용역|제조|납품|설비)$/.test(m[1])) return { kind: "type", value: m[1] };
  return { kind: "unknown" };
}
const squash = (s: string) => s.replace(/\s/g, "");
const NO_EVIDENCE = "원문에서 해당 문장을 찾지 못함";

export function checkEligibility(n: Notice, c: Company, todayOrNow: string): Check[] {
  const ev = n.req.evidence ?? {};
  const out: Check[] = [];
  const jvOk = !!n.req.jointVenture?.allowed;
  const today = day(todayOrNow);
  let needsPartner = false;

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
      if (lacking.length && jvOk && partner) needsPartner = true;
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
    else if (mine === lim) {
      // "공고일 전일부터" 등 유지기간 조건이 있으면 현재 소재지만으로는 확정하지 않는다
      const keep = /(전일|이전|부터|계속|이상\s?소재|기준일)/.test(ev.region ?? "");
      const ref = n.noticeAt ? minus1(day(n.noticeAt)) : null;
      if (!keep) { status = "충족"; basis = `회사 소재지 ${c.region} ⊂ ${lim}`; }
      else if (c.regionSince && ref && c.regionSince <= ref) { status = "충족"; basis = `회사 소재지 ${c.region} ⊂ ${lim}, 본점 등기 ${c.regionSince} ≤ 기준일 ${ref}`; }
      else { status = "확인필요"; basis = `현재 소재지 ${c.region} ⊂ ${lim} — 기준일${ref ? `(${ref})` : ""} 이전부터 유지했는지 미확인${c.regionSince ? ` (등기 ${c.regionSince})` : " (설정 > 회사 정보에 본점 등기일 입력)"}`; }
    }
    else {
      const partner = c.jvPartners.find((p) => canonicalRegion(p.region) === lim);
      status = jvOk && partner ? "확인필요" : "불충족";
      if (jvOk && partner) needsPartner = true;
      basis = `회사 소재지 ${c.region} — ${lim} 아님${partner ? ` / 협력사 ${partner.name}(${partner.region})` : ""}`;
    }
    out.push({ key: "region", label: "지역", status, requirement: lim === undefined ? "원문에서 지역 조건 미확인" : lim ?? "제한 없음", evidence: ev.region ?? NO_EVIDENCE, basis, next: status === "충족" ? "-" : status === "확인필요" ? (lim === undefined ? "원문에서 지역 제한 확인" : mine === lim ? "법인등기부등본으로 본점 이전 이력 확인" : "지역업체와 공동수급 검토") : "참가 불가" });
  }
  // 3. 실적
  {
    const p = n.req.performance;
    if (!p) {
      out.push({ key: "performance", label: "실적", status: p === null ? "충족" : "확인필요", requirement: p === null ? "실적 제한 없음" : "원문에서 실적 조건 미확인", evidence: ev.performance ?? NO_EVIDENCE, basis: `등록 실적 ${c.performance.length}건`, next: p === null ? "-" : "원문에서 실적 조건 확인" });
    } else {
      const from = p.years ? `${Number(today.slice(0, 4)) - p.years}${today.slice(4, 10)}` : "0000";
      const inPeriod = c.performance.filter((x) => x.kind === n.kind && x.date >= from && x.date <= today);
      const w = workType(p.desc);
      const wt = w.kind === "type" ? w.value : null;
      // 공종 제한 없음일 때만 모든 실적을 쓴다. 공종을 읽지 못하면 어떤 실적도 '동일 공종'으로 보지 않는다
      const same = w.kind === "any" ? inPeriod : wt ? inPeriod.filter((x) => squash(`${x.title} ${x.license ?? ""}`).includes(squash(wt))) : [];
      const best = [...same].sort((a, b) => b.amount - a.amount)[0];
      const bestAny = [...inPeriod].sort((a, b) => b.amount - a.amount)[0];
      let status: Verdict;
      if (p.minAmount === null) status = "확인필요";
      else if (best && best.amount >= p.minAmount) status = "충족";
      else if (w.kind !== "any" && bestAny && bestAny.amount >= p.minAmount) status = "확인필요"; // 금액은 되지만 동일·유사 공종인지 판단 불가
      else status = "불충족";
      out.push({
        key: "performance", label: "실적", status, requirement: p.desc, evidence: ev.performance ?? NO_EVIDENCE,
        basis: w.kind === "unknown" && !best ? `요구 공종을 원문에서 읽지 못함 — 최대 실적 ${bestAny ? `${bestAny.title} ${fmtWon(bestAny.amount)}원` : "없음"}` : best ? `동일 공종${wt ? `(${wt})` : ""} 최대 실적: ${best.title} ${fmtWon(best.amount)}원 (${best.date})` : bestAny ? `${wt ?? ""} 실적 없음 — 다른 공종 최대 ${bestAny.title} ${fmtWon(bestAny.amount)}원` : `기간 내 ${n.kind} 실적 없음`,
        next: status === "충족" ? "실적증명서 발급 준비" : status === "확인필요" ? (p.minAmount === null ? "실적 기준 금액 확인" : "동일·유사 실적 인정 범위를 공고·발주처에 확인") : "공동수급으로 실적 보완 가능 여부 검토",
      });
    }
  }
  // 4. 현장설명
  {
    const b = n.req.briefing;
    let status: Verdict, basis: string, next: string;
    // 참석 조건: 추출 시 정한 값, 구버전 공고는 원문 근거 문장으로 다시 판단(선택으로 추정하지 않음)
    const need = !b ? null : b.need ?? (b.mandatory ? "required" : briefingNeed(ev.briefing ?? "", !!b.at));
    const att = n.briefingAttendance?.[attendanceKey(c)];
    if (b === undefined || b === null) { status = b === null ? "충족" : "확인필요"; basis = b === null ? "현장설명 없음" : "원문에서 현장설명 항목 미확인"; next = b === null ? "-" : "원문 확인"; }
    else if (need === "not-held") { status = "충족"; basis = "현장설명 실시 안 함"; next = "-"; }
    else if (need === "optional") { status = "충족"; basis = "참석 의무 없음(원문에 선택 명시)"; next = "-"; }
    else if (need === "unknown") { status = "확인필요"; basis = "현장설명 문장은 있으나 참석 의무·선택을 말하지 않음"; next = "공고문·첨부에서 참석 의무 여부 확인"; }
    else if (att === true) { status = "충족"; basis = `${attendanceKey(c)} 참석 완료 등록(${b.at?.replace("T", " ") ?? "일시 미확인"})`; next = "참석 확인서 보관"; }
    else if (att === false) { status = "불충족"; basis = `${attendanceKey(c)} 미참석으로 등록`; next = "참가 불가"; }
    else if (b.at && day(b.at) < today) { status = "확인필요"; basis = `현장설명 일시 경과(${b.at.replace("T", " ")}) — 참석 여부 미등록`; next = "참석했으면 '참석 완료'로 등록, 안 했으면 참가 불가"; }
    else { status = "확인필요"; basis = `참석 의무: ${b.at?.replace("T", " ") ?? "일시 미확인"} ${b.place ?? ""}`.trim(); next = "현장설명 참석 후 '참석 완료' 등록"; }
    out.push({ key: "briefing", label: "현장설명", status, requirement: !b ? "미확인" : need === "required" ? "참석 의무" : need === "optional" ? "참석 선택" : need === "not-held" ? "실시 안 함" : "참석 조건 미기재", evidence: ev.briefing ?? NO_EVIDENCE, basis, next });
  }
  // 5. 공동수급
  {
    const j = n.req.jointVenture;
    // 공동수급 '허용'은 공고 조건일 뿐. 다른 항목이 협력사에 기대고 있으면 구성·지분이 정해질 때까지 확인필요
    const status: Verdict = j === undefined ? (needsPartner ? "확인필요" : "확인필요") : j && j.allowed && needsPartner ? "확인필요" : "충족";
    const desc = !j ? (j === undefined ? "원문에서 공동수급 항목 미확인" : "-") : j.allowed ? `허용 ${j.type ?? ""}${j.maxMembers ? `, ${j.maxMembers}개사 이하` : ""}${j.regionShareMin ? `, 지역업체 ${j.regionShareMin}% 이상` : ""}` : "불허 — 단독 참가";
    out.push({ key: "jointVenture", label: "공동수급", status, requirement: desc, evidence: ev.jointVenture ?? NO_EVIDENCE, basis: needsPartner ? `협력사 필요 — 구성원·지분·대표사·협정서 미확정 (등록 협력사 ${c.jvPartners.length}곳)` : j?.allowed ? "단독 참가 가능 — 공동수급 불필요" : j === null || j?.allowed === false ? "단독 참가" : `등록 협력사 ${c.jvPartners.length}곳`, next: needsPartner ? `구성원 수${j?.maxMembers ? `(${j.maxMembers}개사 이하)` : ""}·지역업체 지분${j?.regionShareMin ? `(${j.regionShareMin}% 이상)` : ""}·협정서 마감 확인` : "-" });
  }
  // 6. 기한
  {
    const at = n.closeAt;
    let status: Verdict, basis: string;
    if (!at) { status = "확인필요"; basis = "마감 일시 미확인"; }
    else {
      const d = Math.round((Date.parse(day(at)) - Date.parse(today)) / 86400000);
      const atTime = hasTime(at);
      if (d < 0) { status = "불충족"; basis = `마감 경과 (${at.replace("T", " ")})`; }
      else if (d > 0) { status = "충족"; basis = `D-${d} (${at.replace("T", " ")})`; }
      else if (atTime && hasTime(todayOrNow)) {
        const passed = todayOrNow.slice(0, 16) >= at.slice(0, 16);
        status = passed ? "불충족" : "충족"; basis = passed ? `마감 시각 경과 (${at.replace("T", " ")})` : `오늘 ${at.slice(11, 16)} 마감`;
      } else { status = "확인필요"; basis = `오늘 마감${atTime ? ` ${at.slice(11, 16)}` : " (시각 미확인)"} — 현재 시각과 비교 필요`; }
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

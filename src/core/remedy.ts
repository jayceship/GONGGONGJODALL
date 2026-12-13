/** 미충족·확인필요 자격의 보완 안내. 회사 정보·공고 조건으로만 판단하며, 공고가 허용하지 않는 보완은 '불가'로 표시한다. */
import { canonicalRegion } from "./extract";
import type { Check } from "./eligibility";
import type { Company, Notice } from "./types";

/** 확인 = 원문·회사 정보가 없어 판단 전(보완이 아니라 확인이 먼저) */
export type Feasibility = "가능" | "조건부" | "불가" | "확인";
export interface Remedy { key: Check["key"]; label: string; status: Check["status"]; feasibility: Feasibility; actions: string[] }

export function remedies(n: Notice, c: Company, checks: Check[], today: string): Remedy[] {
  const jv = n.req.jointVenture;
  const jvOk = !!jv?.allowed;
  const jvDesc = jv?.allowed ? `공동수급(${jv.type ?? "방식 원문 확인"}${jv.maxMembers ? `, ${jv.maxMembers}개사 이하` : ""})` : "";
  const out: Remedy[] = [];
  for (const k of checks) {
    if (k.status === "충족") continue;
    const actions: string[] = [];
    let feas: Feasibility = "조건부";
    switch (k.key) {
      case "licenses": {
        if (!n.req.licenses.length) { feas = "확인"; actions.push("공고 원문 '입찰참가자격'에서 요구 면허(업종)를 확인해 공고 원문을 다시 등록"); break; }
        const lacking = n.req.licenses.filter((nm) => !c.licenses.some((l) => l.name === nm));
        const holders = c.jvPartners.filter((p) => lacking.some((nm) => p.licenses.includes(nm)));
        if (jvOk) {
          actions.push(`${lacking.join(", ")} 보유 업체와 ${jvDesc} 구성`);
          if (holders.length) actions.push(`등록 협력사 중 보유: ${holders.map((p) => p.name).join(", ")} — 협정서·분담비율 검토`);
          else actions.push("등록 협력사 중 보유 업체 없음 — 설정 > 공동수급 협력사에 후보 추가");
        } else { feas = "불가"; actions.push(`공동수급 불허 또는 미확인 — ${lacking.join(", ")} 면허 없이 단독 참가 불가`); }
        actions.push("이미 보유한 면허라면 설정 > 보유 면허에 공고 표기와 같은 명칭으로 등록(유효기간 포함)");
        break;
      }
      case "region": {
        if (n.req.regionLimit === undefined) { feas = "확인"; actions.push("공고 원문에서 본점 소재지 제한 여부 확인"); break; }
        const lim = n.req.regionLimit!;
        const partners = c.jvPartners.filter((p) => canonicalRegion(p.region) === lim);
        if (jvOk && jv?.regionShareMin) actions.push(`${lim} 소재 업체를 지분 ${jv.regionShareMin}% 이상으로 ${jvDesc} 구성`);
        else if (jvOk) actions.push(`${lim} 소재 업체와 ${jvDesc} 구성 가능 여부를 공고 원문에서 확인(지역 의무 공동도급 조건)`);
        else { feas = "불가"; actions.push(`${lim} 본점 소재 제한, 공동수급으로 보완 불가 — 참가 불가`); }
        if (jvOk) actions.push(partners.length ? `등록 협력사 중 ${lim} 소재: ${partners.map((p) => p.name).join(", ")}` : `등록 협력사 중 ${lim} 소재 업체 없음`);
        actions.push("소재지 기준일은 통상 공고일 전일 — 이전 등기는 보완 수단이 되지 않음");
        break;
      }
      case "performance": {
        if (k.status === "확인필요") { feas = "확인"; actions.push("공고 원문의 실적 기준(금액·기간·동일 실적 범위) 확인"); actions.push("설정 > 수행 실적에 누락된 실적이 있는지 확인"); break; }
        if (jvOk) actions.push(`실적 보유 업체와 ${jvDesc} — 구성원 실적 합산·지분 비례 인정 여부를 공고에서 확인`);
        else feas = "불가";
        actions.push("누락 실적이 있으면 설정 > 수행 실적에 추가(실적증명서 기준 금액·준공일)");
        if (!jvOk) actions.push("공동수급 불허 — 실적 미달 시 단독 참가 불가");
        break;
      }
      case "briefing": {
        const b = n.req.briefing;
        if (b?.at && b.at.slice(0, 10) < today) { feas = "불가"; actions.push("현장설명 일시가 지나 참가 불가"); }
        else if (b?.mandatory) { feas = "가능"; actions.push(`현장설명 참석: ${b.at?.replace("T", " ") ?? "일시 원문 확인"} ${b.place ?? ""}`.trim()); actions.push("참석자 신분증·재직증명·위임장 지참, 참석 확인서 수령"); }
        else { feas = "확인"; actions.push("공고 원문에서 현장설명 항목 확인"); }
        break;
      }
      case "jointVenture": feas = "확인"; actions.push("공고 원문에서 공동수급 허용 여부·방식·구성원 수 확인"); break;
      case "deadline": {
        if (k.status === "불충족") { feas = "불가"; actions.push("입찰 마감이 지나 참가 불가 — 재공고 여부를 저장 검색으로 추적"); }
        else { feas = "확인"; actions.push("공고 원문에서 입찰서 제출 마감 일시 확인"); }
        break;
      }
    }
    out.push({ key: k.key, label: k.label, status: k.status, feasibility: feas, actions });
  }
  return out;
}

import type { Requirements, BriefingNeed } from "./types";

export const REGIONS: [string, string[]][] = [
  ["서울특별시", ["서울"]], ["부산광역시", ["부산"]], ["대구광역시", ["대구"]], ["인천광역시", ["인천"]],
  ["광주광역시", ["광주"]], ["대전광역시", ["대전"]], ["울산광역시", ["울산"]], ["세종특별자치시", ["세종"]],
  ["경기도", ["경기"]], ["강원특별자치도", ["강원도", "강원"]], ["충청북도", ["충북"]], ["충청남도", ["충남"]],
  ["전북특별자치도", ["전라북도", "전북"]], ["전라남도", ["전남"]], ["경상북도", ["경북"]], ["경상남도", ["경남"]],
  ["제주특별자치도", ["제주도", "제주"]],
];
/** 지역명(약칭 포함) → 정식 시도명 */
export function canonicalRegion(s: string): string | null {
  for (const [full, alias] of REGIONS) if (s.includes(full) || alias.some((a) => s.startsWith(a) || s.includes(a + " ") || s === a)) return full;
  return null;
}
const REGION_RE = new RegExp(REGIONS.flatMap(([f, a]) => [f, ...a]).sort((x, y) => y.length - x.length).join("|"));

/** "1억 5천만원", "5,000만원", "230,000,000원" → 원 */
export function parseKoreanAmount(s: string): number | null {
  const t = s.replace(/[\s,]/g, "");
  if (/^\d+(\.\d+)?원?$/.test(t)) return Math.round(Number(t.replace("원", "")));
  let total = 0, matched = false;
  const eok = t.match(/(\d+(?:\.\d+)?)억/);
  if (eok) { total += Number(eok[1]) * 1e8; matched = true; }
  const rest = eok ? t.slice(t.indexOf("억") + 1) : t;
  const cheonman = rest.match(/(\d+(?:\.\d+)?)천만/);
  const man = rest.match(/(\d+(?:\.\d+)?)만/);
  if (cheonman) { total += Number(cheonman[1]) * 1e7; matched = true; }
  else if (man) { total += Number(man[1]) * 1e4; matched = true; }
  return matched ? Math.round(total) : null;
}

const AMOUNT = "(\\d[\\d,]*(?:\\.\\d+)?\\s*(?:억(?:\\s*\\d[\\d,]*\\s*(?:천만|만))?|천만|만)?\\s*원)";
const DATE = "(\\d{4})[.\\-/년]\\s?(\\d{1,2})[.\\-/월]\\s?(\\d{1,2})일?";
const TIME = "(\\d{1,2})[:시]\\s?(\\d{2})?";
const toIso = (y: string, mo: string, d: string, h?: string, mi?: string) =>
  `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}${h ? `T${h.padStart(2, "0")}:${(mi ?? "00").padStart(2, "0")}` : ""}`;

export interface Extracted {
  req: Requirements;
  closeAt: string | null;
  budget: number | null;
  basePrice: number | null;
  lowerRate: number | null;
  /** 추출 항목 목록(화면 표시용) */
  fields: { key: string; label: string; value: string; evidence: string }[];
}

/** 공고 원문에서 자격·일정·금액을 규칙으로 추출한다. 찾지 못한 항목은 undefined로 남겨 '확인필요'가 되게 한다. */
/** 현장설명 문장의 참석 조건. 근거가 없으면 unknown(선택으로 추정하지 않음) */
export function briefingNeed(line: string, hasDate: boolean): BriefingNeed {
  // 순서: 선택 명시(부정 표현 포함) → 의무 → 미실시 → 판독 불가
  if (/(필수\s?(사항)?(이|가)?\s?아[니닙님]|의무\s?(사항)?(이|가)?\s?아[니닙님]|무관|선택\s?사항|자율\s?참석|참석\s?여부와\s?관계없|참석\s?(은|는|여부는)?\s?(선택|자율|임의)|참석하지\s?않아도)/.test(line)) return "optional";
  if (/(의무|필수|참석하지 않은|참석하지 아니한|불참|(참석|참가|참여)\S*\s?(자|업체|업자|사)(에|로)?\s?한(하여|해|함|정)|(참석|참가|참여)한\s?(자|업체|업자)만)/.test(line)) return "required";
  // '없음' 등은 현장설명이라는 말 바로 뒤(같은 구절)에 있을 때만 미실시로 본다
  if (!hasDate && /현장\s?설명[^,，(（]*?(없음|미실시|생략|실시하지\s?않|개최하지\s?않)/.test(line)) return "not-held";
  return "unknown";
}

/** 공동수급 문장에서 허용·불허 판단. 공동수급·공동도급을 말하는 절(또는 '단독 참가만' 절)만 본다 */
export function jvStance(line: string): { deny: boolean; allow: boolean } {
  const clauses = line.split(/(?:하되|이나|지만|다만|[,，;；.。])/).filter((c) => /공동\s?(수급|도급)|단독\s?(참가|입찰)만/.test(c));
  const scope = clauses.length ? clauses : [line];
  const deny = scope.some((c) => /(불허|불가|허용하지|허용\s?안|인정하지|인정\s?안|아니함|아니합니다|않음|않습니다|금지|단독\s?(참가|입찰)만)/.test(c));
  const allow = scope.some((c) => /(허용|가능|인정)/.test(c.replace(/(허용하지|허용\s?안|인정하지|인정\s?안|불가)/g, "")));
  return { deny, allow };
}

export function extractRequirements(text: string): Extracted {
  const lines = text.split(/\r?\n|(?<=다\.)\s/).map((l) => l.trim()).filter(Boolean);
  const find = (re: RegExp) => lines.find((l) => re.test(l));
  const evidence: Record<string, string> = {};
  const fields: Extracted["fields"] = [];
  const note = (key: string, label: string, value: string, ev: string) => { evidence[key] = ev; fields.push({ key, label, value, evidence: ev }); };

  // 면허(업종)
  const licenses: string[] = [];
  let licenseAny = false;
  for (const l of lines) {
    if (!/(등록|면허|업종|보유)/.test(l)) continue;
    for (const m of l.matchAll(/([가-힣·]{2,20}(?:공사업|설비공사업|시설공사업|정비업|제조업|용역업|엔지니어링업|측량업|점검업))/g)) {
      const name = m[1].replace(/^(의한|따른|의)/, "");
      if (!licenses.includes(name)) { licenses.push(name); }
    }
    if (licenses.length && !evidence.licenses) { note("licenses", "면허(업종)", licenses.join(", "), l); if (/또는|중\s?하나/.test(l)) licenseAny = true; }
  }
  if (licenses.length && evidence.licenses) fields.find((f) => f.key === "licenses")!.value = licenses.join(licenseAny ? " 또는 " : ", ");

  // 지역
  let regionLimit: string | null | undefined;
  const regLine = find(/(소재지|본점|주된\s?영업소|지역\s?제한|참가\s?지역)/);
  if (regLine) {
    if (/(제한\s?없음|전국)/.test(regLine)) { regionLimit = null; note("region", "지역 제한", "제한 없음", regLine); }
    else {
      const m = regLine.match(REGION_RE);
      if (m) { regionLimit = canonicalRegion(m[0]); note("region", "지역 제한", regionLimit ?? m[0], regLine); }
    }
  }

  // 실적
  let performance: Requirements["performance"];
  const perfLine = find(/실적/);
  if (perfLine) {
    const am = perfLine.match(new RegExp(AMOUNT));
    const yr = perfLine.match(/(\d+)\s*년\s*(?:이내|간)/);
    const desc = perfLine.replace(/^[가-하]\.\s*/, "").replace(/\s*(보유|이 있는)?\s*(업체|자)\s*$/, "").replace(/\s*보유$/, "");
    performance = { desc, minAmount: am ? parseKoreanAmount(am[1]) : null, years: yr ? Number(yr[1]) : null };
    note("performance", "실적", desc, perfLine);
  }

  // 현장설명
  let briefing: Requirements["briefing"];
  const brLine = find(/현장\s?설명/);
  if (brLine) {
    const d = brLine.match(new RegExp(`${DATE}\\s*${TIME}?`));
    const placeM = brLine.match(/\d{1,2}:\d{2}\s*[,，]\s*([^()（]+?)\s*(?:[(（]|$)/);
    const need = briefingNeed(brLine, !!d);
    briefing = need === "not-held"
      ? { mandatory: false, need, at: null, place: null }
      : { mandatory: need === "required", need, at: d ? toIso(d[1], d[2], d[3], d[4], d[5]) : null, place: placeM ? placeM[1].trim() : null };
    note("briefing", "현장설명", need === "not-held" ? "실시 안 함" : `${briefing.at ? briefing.at.replace("T", " ") : "일시 미확인"} (${need === "required" ? "참석 의무" : need === "optional" ? "참석 선택" : "참석 조건 미기재"})`, brLine);
  }

  // 공동수급
  let jointVenture: Requirements["jointVenture"];
  const jvLine = find(/공동\s?수급|공동\s?도급/);
  if (jvLine) {
    // 공동수급을 주어로 하는 절만 본다("허용하되 중복 참여는 허용하지 않음"의 뒷절은 다른 조건).
    // 불허를 먼저, 허용은 허용·가능·인정 같은 명시 표현이 있을 때만. 이행방식 이름만 있거나 참조 안내면 미확인
    const { deny, allow } = jvStance(jvLine);
    const type = jvLine.match(/(공동이행|분담이행|주계약자)/)?.[1] ?? null;
    const maxM = jvLine.match(/(\d+)\s*개사\s*이하/);
    const share = jvLine.match(/지역[가-힣]*\s*(?:지분|참여)[^\d]*(\d+(?:\.\d+)?)\s*%/);
    if (deny || allow) {
      const allowed = !deny;
      jointVenture = { allowed, type, maxMembers: maxM ? Number(maxM[1]) : null, regionShareMin: share ? Number(share[1]) : null };
      note("jointVenture", "공동수급", allowed ? `허용${type ? ` (${type})` : ""}` : "불허", jvLine);
    } else evidence.jointVenture = jvLine;
  }

  // 마감
  let closeAt: string | null = null;
  const dlLine = find(/(제출\s?마감|입찰\s?마감|투찰\s?마감|마감\s?일시)/);
  if (dlLine) {
    const d = dlLine.match(new RegExp(`${DATE}\\s*${TIME}?`));
    if (d) { closeAt = toIso(d[1], d[2], d[3], d[4], d[5]); note("deadline", "입찰 마감", closeAt.replace("T", " "), dlLine); }
  }

  const amountAfter = (label: RegExp) => {
    const l = find(label);
    if (!l) return { v: null as number | null, l: "" };
    const idx = l.search(label);
    const m = l.slice(idx).match(new RegExp(AMOUNT));
    return { v: m ? parseKoreanAmount(m[1]) : null, l };
  };
  const b = amountAfter(/추정가격/);
  if (b.v !== null) note("budget", "추정가격", b.v.toLocaleString("ko-KR") + "원", b.l);
  const bp = amountAfter(/기초금액/);
  if (bp.v !== null) note("basePrice", "기초금액", bp.v.toLocaleString("ko-KR") + "원", bp.l);
  const lr = find(/낙찰\s?하한율/);
  const lowerRate = lr ? Number(lr.match(/(\d{2}(?:\.\d+)?)\s*%/)?.[1] ?? NaN) : NaN;
  if (lr && Number.isFinite(lowerRate)) note("lowerRate", "낙찰하한율", `${lowerRate}%`, lr);

  return {
    req: { licenses, ...(licenseAny ? { licenseAny } : {}), regionLimit, performance, briefing, jointVenture, evidence },
    closeAt,
    budget: b.v,
    basePrice: bp.v,
    lowerRate: Number.isFinite(lowerRate) ? lowerRate : null,
    fields,
  };
}

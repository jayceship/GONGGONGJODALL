import { REGIONS, canonicalRegion, parseKoreanAmount } from "./extract";
import type { Kind, Notice } from "./types";

export interface Query {
  kinds: Kind[];
  regions: string[];
  minAmount: number | null;
  maxAmount: number | null;
  closeWithinDays: number | null;
  keywords: string[];
  explain: string[];
}

const KIND_WORDS: [Kind, RegExp][] = [["공사", /^공사$/], ["용역", /^용역$/], ["물품", /^(물품|구매)$/]];
const ALL_REGION_WORDS = REGIONS.flatMap(([f, a]) => [f, ...a]);

/** 자연어 검색어를 조건으로 해석한다. 해석한 조건마다 설명을 남긴다. */
export function parseQuery(q: string): Query {
  const r: Query = { kinds: [], regions: [], minAmount: null, maxAmount: null, closeWithinDays: null, keywords: [], explain: [] };
  let rest = q;
  const amt = rest.match(/(\d[\d,.]*\s*(?:억|천만|만)?\s*원?)\s*(이하|미만|이상|초과)/);
  if (amt) {
    const v = parseKoreanAmount(amt[1].replace(/원?$/, "원")) ?? parseKoreanAmount(amt[1]);
    if (v !== null) {
      if (/이하|미만/.test(amt[2])) { r.maxAmount = v; r.explain.push(`금액 ${amt[1].trim()} ${amt[2]}`); }
      else { r.minAmount = v; r.explain.push(`금액 ${amt[1].trim()} ${amt[2]}`); }
      rest = rest.replace(amt[0], " ");
    }
  }
  const dl = rest.match(/마감\s*(\d+)\s*일\s*(?:이내|안)?/) ?? rest.match(/(\d+)\s*일\s*이내\s*마감/);
  if (dl) { r.closeWithinDays = Number(dl[1]); r.explain.push(`마감 ${dl[1]}일 이내`); rest = rest.replace(dl[0], " "); }
  else if (/이번\s?주\s?마감|마감\s?이번\s?주/.test(rest)) { r.closeWithinDays = 7; r.explain.push("마감 7일 이내(이번 주)"); rest = rest.replace(/이번\s?주\s?마감|마감\s?이번\s?주/, " "); }

  for (const tok of rest.split(/\s+/).filter(Boolean)) {
    const kind = KIND_WORDS.find(([, re]) => re.test(tok));
    if (kind) { if (!r.kinds.includes(kind[0])) { r.kinds.push(kind[0]); r.explain.push(`분야 ${kind[0]}`); } continue; }
    if (ALL_REGION_WORDS.includes(tok)) {
      const reg = canonicalRegion(tok);
      if (reg && !r.regions.includes(reg)) { r.regions.push(reg); r.explain.push(`지역 ${reg}`); }
      continue;
    }
    r.keywords.push(tok);
  }
  if (r.keywords.length) r.explain.push(`키워드 ${r.keywords.join(", ")}`);
  return r;
}

export function applyQuery(notices: Notice[], q: Query, today: string): Notice[] {
  const t0 = Date.parse(today);
  return notices.filter((n) => {
    if (q.kinds.length && !q.kinds.includes(n.kind)) return false;
    if (q.regions.length) {
      const reg = canonicalRegion(n.region ?? "") ?? n.req.regionLimit ?? null;
      if (!reg || !q.regions.includes(reg)) return false;
    }
    const amount = n.budget ?? n.basePrice ?? null;
    if (q.maxAmount !== null && (amount === null || amount > q.maxAmount)) return false;
    if (q.minAmount !== null && (amount === null || amount < q.minAmount)) return false;
    if (q.closeWithinDays !== null) {
      if (!n.closeAt) return false;
      const d = (Date.parse(n.closeAt.slice(0, 10)) - t0) / 86400000;
      if (d < 0 || d > q.closeWithinDays) return false;
    }
    const hay = `${n.title} ${n.org} ${n.demandOrg ?? ""} ${n.bidNo} ${n.text}`.toLowerCase();
    return q.keywords.every((k) => hay.includes(k.toLowerCase()));
  });
}

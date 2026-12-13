import { toIsoKst } from "../core/csv";
import { extractRequirements } from "../core/extract";
import type { Kind, Notice } from "../core/types";

/**
 * 나라장터(조달청) 공식 API — 공공데이터포털 '조달청_나라장터 입찰공고정보서비스'.
 * 경로는 2026-11-11 실제 호출로 존재가 확인된 ad/BidPublicInfoService 계열.
 * 응답 필드는 유효한 서비스키로 호출해 보기 전까지 미검증이므로 후보 키로 방어적으로 읽고, 원문 텍스트를 구성해 저장한다.
 */
export const G2B_BASE = "https://apis.data.go.kr/1230000/ad/BidPublicInfoService";
const OP: Record<Kind, string> = { 물품: "getBidPblancListInfoThng", 용역: "getBidPblancListInfoServc", 공사: "getBidPblancListInfoCnstwk" };

export interface G2bQuery { key: string; kind: Kind; from: Date; to: Date; page?: number; rows?: number }

/** YYYYMMDDHHMM (KST) */
export function kstStamp(d: Date) {
  const k = new Date(d.getTime() + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
}

/** 조회 기간을 최대 7일 구간으로 나눈다(공공데이터포털 안내: 2026-11-10부터 1회 조회기간 7일 제한) */
export function splitRange(from: Date, to: Date, maxDays = 7): { from: Date; to: Date }[] {
  const out: { from: Date; to: Date }[] = [];
  const step = maxDays * 86400000;
  for (let a = from.getTime(); a < to.getTime(); a += step) out.push({ from: new Date(a), to: new Date(Math.min(a + step, to.getTime())) });
  return out.length ? out : [{ from, to }];
}

export function buildG2bUrl(q: G2bQuery): string {
  const params = new URLSearchParams({
    serviceKey: q.key,
    pageNo: String(q.page ?? 1),
    numOfRows: String(q.rows ?? 100),
    inqryDiv: "1",
    inqryBgnDt: kstStamp(q.from),
    inqryEndDt: kstStamp(q.to),
    type: "json",
  });
  return `${G2B_BASE}/${OP[q.kind]}?${params.toString()}`;
}

export type G2bParsed =
  | { ok: true; items: Record<string, unknown>[]; total: number }
  | { ok: false; kind: "auth" | "quota" | "params" | "server" | "parse" | "nokey" | "network"; code: string; message: string };

const KIND_BY_CODE: Record<string, "auth" | "quota" | "params"> = { "30": "auth", "20": "auth", "31": "auth", "32": "auth", "22": "quota", "10": "params", "11": "params", "12": "params" };

export function parseG2bResponse(text: string): G2bParsed {
  const t = text.trim();
  if (t.startsWith("<")) {
    const code = t.match(/<returnReasonCode>(\d+)<\/returnReasonCode>/)?.[1] ?? t.match(/<resultCode>(\d+)<\/resultCode>/)?.[1] ?? "";
    const msg = t.match(/<returnAuthMsg>([^<]+)<\/returnAuthMsg>/)?.[1] ?? t.match(/<resultMsg>([^<]+)<\/resultMsg>/)?.[1] ?? "XML 응답";
    if (code === "00") return { ok: false, kind: "parse", code, message: "XML 정상 응답은 지원하지 않음(type=json 요청)" };
    return { ok: false, kind: KIND_BY_CODE[code] ?? "server", code, message: msg };
  }
  try {
    const j = JSON.parse(t);
    const res = j.response ?? j;
    const code = String(res?.header?.resultCode ?? "");
    if (code && code !== "00") return { ok: false, kind: KIND_BY_CODE[code] ?? "server", code, message: String(res.header.resultMsg ?? "") };
    const body = res?.body ?? {};
    let items = body.items ?? [];
    if (items && !Array.isArray(items)) items = Array.isArray(items.item) ? items.item : items.item ? [items.item] : [];
    return { ok: true, items, total: Number(body.totalCount ?? items.length) };
  } catch (e) {
    return { ok: false, kind: "parse", code: "", message: `응답 해석 실패: ${(e as Error).message}` };
  }
}

const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) { const v = o[k]; if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim(); }
  return undefined;
};
const won = (s?: string) => { if (!s) return null; const n = Number(s.replace(/[^\d.]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };

export function g2bItemToNotice(o: Record<string, unknown>, kind: Kind): Notice {
  const bidNo = pick(o, "bidNtceNo") ?? "미상";
  const ord = pick(o, "bidNtceOrd") ?? "000";
  const title = pick(o, "bidNtceNm") ?? "(공고명 없음)";
  const lines = [
    title,
    pick(o, "indstrytyLmtNm", "indstrytyNm", "prtcptPsblRgnNm") ? `참가 업종: ${pick(o, "indstrytyLmtNm", "indstrytyNm")}` : "",
    pick(o, "prtcptPsblRgnNm", "rgnLmtBidLocplcJdgmBssNm") ? `참가 지역(소재지): ${pick(o, "prtcptPsblRgnNm", "rgnLmtBidLocplcJdgmBssNm")}` : "",
    pick(o, "bidClseDt") ? `입찰서 제출 마감: ${pick(o, "bidClseDt")}` : "",
    pick(o, "presmptPrce") ? `추정가격: ${Number(won(pick(o, "presmptPrce"))).toLocaleString("ko-KR")}원` : "",
  ].filter(Boolean);
  const text = lines.join("\n");
  const x = extractRequirements(text);
  return {
    id: `g2b:${bidNo}-${ord}`, source: "g2b", kind, bidNo: `${bidNo}-${ord}`, title,
    org: pick(o, "ntceInsttNm") ?? "", demandOrg: pick(o, "dminsttNm"),
    region: pick(o, "prtcptPsblRgnNm", "cnstrtsiteRgnNm"),
    noticeAt: toIsoKst(pick(o, "bidNtceDt", "rgstDt")), closeAt: toIsoKst(pick(o, "bidClseDt")), openAt: toIsoKst(pick(o, "opengDt")),
    budget: won(pick(o, "presmptPrce")), basePrice: won(pick(o, "bssamt", "bsisAmt")), lowerRate: pick(o, "sucsfbidLwltRate") ? Number(pick(o, "sucsfbidLwltRate")) : null,
    contractMethod: pick(o, "cntrctCnclsMthdNm"), url: pick(o, "bidNtceDtlUrl", "bidNtceUrl"),
    req: x.req, text: text + "\n\n[나라장터 API 응답 원본 키] " + Object.keys(o).join(", "), fetchedAt: new Date().toISOString(),
  };
}

type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export type G2bFetchResult = { ok: true; notices: Notice[]; total: number; partial: boolean; url: string } | (Extract<G2bParsed, { ok: false }> & { url?: string });

/** 오류·기록 문자열에서 서비스키(원문·URL 인코딩·이중 인코딩·폼 인코딩)와 키가 든 요청 주소를 지운다 */
export function redactKey(text: string, key: string): string {
  let out = text.replace(/https?:\/\/[^\s"'<>]*/gi, (u) => u.replace(/([?&](?:serviceKey|ServiceKey|key)=)[^&#\s]*/gi, "$1***"));
  const k = key.trim();
  if (k.length >= 4) {
    const forms = new Set([k, encodeURIComponent(k), encodeURIComponent(encodeURIComponent(k)), encodeURI(k), k.replace(/ /g, "+"), encodeURIComponent(k).replace(/%20/g, "+")]);
    for (const f of [...forms].sort((a, b) => b.length - a.length)) out = out.split(f).join("***");
    // 대소문자 다른 퍼센트 인코딩(%2b / %2B)
    const lower = encodeURIComponent(k).toLowerCase();
    if (lower !== encodeURIComponent(k)) out = out.replace(new RegExp(lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "***");
  }
  return out;
}

export async function fetchG2b(q: G2bQuery, fetchImpl: FetchLike, maxPages = 5): Promise<G2bFetchResult> {
  if (!q.key.trim()) return { ok: false, kind: "nokey", code: "", message: "서비스키 미입력 — 설정에서 입력하거나 CSV 가져오기 사용" };
  const notices: Notice[] = [];
  let total = 0;
  let url = "";
  let masked = "";
  for (let page = 1; page <= maxPages; page++) {
    url = buildG2bUrl({ ...q, page });
    // 화면·기록용 주소는 키 자리에 *** 를 넣어 따로 만든다(인코딩 차이로 키가 남지 않게)
    masked = buildG2bUrl({ ...q, page, key: "***" });
    let text: string;
    try {
      const res = await fetchImpl(url);
      text = await res.text();
      if (!res.ok && !text.trim().startsWith("<")) return { ok: false, kind: "server", code: String(res.status), message: `HTTP ${res.status}`, url: masked };
    } catch (e) {
      return { ok: false, kind: "network", code: "", message: redactKey(`네트워크 오류: ${(e as Error)?.message ?? String(e)}`, q.key), url: masked };
    }
    const p = parseG2bResponse(text);
    if (!p.ok) return { ...p, message: redactKey(p.message, q.key), url: masked };
    total = p.total;
    notices.push(...p.items.map((o) => g2bItemToNotice(o, q.kind)));
    if (p.items.length < (q.rows ?? 100) || notices.length >= total) break;
  }
  // 최대 페이지에서 멈춰 전체 건수보다 적게 받았으면 '부분 수집'으로 알린다
  return { ok: true, notices, total, partial: notices.length < total, url: masked };
}

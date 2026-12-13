import { extractRequirements } from "./extract";
import { parseKoreanAmount } from "./extract";
import type { BidResult, Kind, Notice } from "./types";

/** RFC4180 CSV 파서(BOM, 따옴표, 줄바꿈 포함 필드). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}

/** CSV 생성. 엑셀 한글 깨짐 방지 BOM.
 *  수식 주입 방지: 숫자 타입은 그대로, 문자열은 앞쪽 공백·제어문자를 건너뛴 첫 글자가 = + - @ 이거나
 *  탭·CR 로 시작하면 앞에 ' 를 붙여 텍스트로 둔다(외부 공고 문자열은 모두 문자열 타입으로 넘긴다). */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let t = v === null || v === undefined ? "" : String(v);
    if (typeof v === "string" && (/^[\t\r]/.test(t) || /^[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(t))) t = "'" + t;
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

const NOTICE_COLS: Record<string, string[]> = {
  bidNo: ["공고번호", "입찰공고번호", "bidNtceNo"],
  title: ["공고명", "입찰공고명", "bidNtceNm"],
  org: ["공고기관", "공고기관명", "ntceInsttNm"],
  demandOrg: ["수요기관", "수요기관명", "dminsttNm"],
  kind: ["업무구분", "분야", "구분"],
  closeAt: ["입찰마감일시", "마감일시", "bidClseDt"],
  openAt: ["개찰일시", "opengDt"],
  budget: ["추정가격", "presmptPrce"],
  basePrice: ["기초금액", "bsisAmt"],
  region: ["지역", "참가지역", "현장지역"],
  lowerRate: ["낙찰하한율"],
  text: ["원문", "공고원문", "비고"],
  url: ["URL", "공고URL", "bidNtceDtlUrl"],
};

export function headerIndex(header: string[], cols: Record<string, string[]>) {
  const idx: Record<string, number> = {};
  for (const [k, names] of Object.entries(cols)) {
    const i = header.findIndex((h) => names.some((n) => h.trim() === n));
    if (i >= 0) idx[k] = i;
  }
  return idx;
}

export function toIsoKst(s: string | undefined): string | null {
  if (!s) return null;
  const m = s.match(/(\d{4})[-./]?(\d{2})[-./]?(\d{2})(?:[ T]?(\d{2}):?(\d{2}))?/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}${m[4] ? `T${m[4]}:${m[5]}` : ""}`;
}
export const num = (s: string | undefined) => {
  if (!s || !s.trim()) return null;
  const v = parseKoreanAmount(s);
  return v === null ? null : v;
};
export function toKind(s: string | undefined): Kind {
  if (!s) return "물품";
  if (/공사|시설/.test(s)) return "공사";
  if (/용역/.test(s)) return "용역";
  return "물품";
}

export function noticesFromCsv(rows: string[][]): { notices: Notice[]; errors: string[]; missingColumns: string[] } {
  const [header, ...body] = rows;
  if (!header) return { notices: [], errors: ["빈 파일"], missingColumns: Object.keys(NOTICE_COLS) };
  const idx = headerIndex(header, NOTICE_COLS);
  const LABEL: Record<string, string> = { bidNo: "공고번호", title: "공고명", org: "공고기관", demandOrg: "수요기관", kind: "업무구분", closeAt: "입찰마감일시", openAt: "개찰일시", budget: "추정가격", basePrice: "기초금액", region: "지역", lowerRate: "낙찰하한율", text: "원문", url: "URL" };
  const missingColumns = Object.keys(NOTICE_COLS).filter((k) => idx[k] === undefined).map((k) => LABEL[k]);
  const notices: Notice[] = [];
  const errors: string[] = [];
  body.forEach((r, i) => {
    const g = (k: string) => (idx[k] === undefined ? undefined : r[idx[k]]?.trim());
    const bidNo = g("bidNo"), title = g("title");
    if (!bidNo || !title) { errors.push(`${i + 2}행: 공고번호 또는 공고명 없음`); return; }
    const text = g("text") ?? "";
    const x = extractRequirements(text);
    const region = g("region");
    if (region && x.req.regionLimit === undefined) { x.req.regionLimit = undefined; }
    notices.push({
      id: `csv:${bidNo}`, source: "csv", kind: toKind(g("kind")), bidNo, title, org: g("org") ?? "", demandOrg: g("demandOrg"),
      region: region || undefined, closeAt: toIsoKst(g("closeAt")) ?? x.closeAt, openAt: toIsoKst(g("openAt")),
      budget: num(g("budget")) ?? x.budget, basePrice: num(g("basePrice")) ?? x.basePrice,
      lowerRate: g("lowerRate") ? Number(g("lowerRate")!.replace("%", "")) : x.lowerRate,
      url: g("url"), req: x.req, text, fetchedAt: new Date().toISOString(),
    });
  });
  return { notices, errors, missingColumns };
}

const RESULT_COLS: Record<string, string[]> = {
  bidNo: ["공고번호"], title: ["공고명"], kind: ["업무구분", "분야"], org: ["공고기관", "수요기관"], openDate: ["개찰일", "개찰일시"],
  basePrice: ["기초금액"], estPrice: ["예정가격"], winAmount: ["낙찰금액", "1순위금액"], bidders: ["참가업체수", "참가자수"], winner: ["낙찰업체", "1순위업체"],
};
export function bidResultsFromCsv(rows: string[][]): { rows: BidResult[]; errors: string[] } {
  const [header, ...body] = rows;
  const idx = headerIndex(header ?? [], RESULT_COLS);
  const out: BidResult[] = [];
  const errors: string[] = [];
  body.forEach((r, i) => {
    const g = (k: string) => (idx[k] === undefined ? undefined : r[idx[k]]?.trim());
    if (!g("bidNo")) { errors.push(`${i + 2}행: 공고번호 없음`); return; }
    out.push({
      bidNo: g("bidNo")!, title: g("title") ?? "", kind: toKind(g("kind")), org: g("org") ?? "", openDate: toIsoKst(g("openDate"))?.slice(0, 10) ?? "",
      basePrice: num(g("basePrice")), estPrice: num(g("estPrice")), winAmount: num(g("winAmount")),
      bidders: g("bidders") ? Number(g("bidders")) : null, winner: g("winner") ?? "", source: "csv",
    });
  });
  return { rows: out, errors };
}

const OFFER_COLS: Record<string, string[]> = {
  supplier: ["공급처"], maker: ["제조사"], model: ["모델", "모델명"], spec: ["규격"], packUnit: ["포장단위", "포장"], price: ["단가"],
  vat: ["부가세포함"], stock: ["재고"], lead: ["납기", "납기일"], moq: ["최소주문", "최소주문수량"], ship: ["배송비"], free: ["무료배송기준"],
  install: ["설치비"], docs: ["증빙"], checked: ["확인일"],
};
/** 공급처 가격표 CSV → 공급처·제안. 단가 빈 칸은 미확인(null)으로 둔다. */
export function offersFromCsv(rows: string[][], existing: { id: string; name: string }[]) {
  const [header, ...body] = rows;
  const idx = headerIndex(header ?? [], OFFER_COLS);
  const errors: string[] = [];
  const suppliers: { id: string; name: string; shippingFee: number | null; freeShippingOver: number | null; source: string; checkedAt?: string }[] = [];
  const offers: import("./types").Offer[] = [];
  const supId = (name: string) => existing.find((s) => s.name === name)?.id ?? suppliers.find((s) => s.name === name)?.id;
  body.forEach((r, i) => {
    const g = (k: string) => (idx[k] === undefined ? undefined : r[idx[k]]?.trim());
    const name = g("supplier"), model = g("model");
    if (!name || !model) { errors.push(`${i + 2}행: 공급처 또는 모델 없음`); return; }
    let sid = supId(name);
    if (!sid) { sid = `sup-${name}`; suppliers.push({ id: sid, name, shippingFee: num(g("ship")), freeShippingOver: num(g("free")), source: "CSV", checkedAt: g("checked") }); }
    const price = num(g("price"));
    const stock = g("stock") ? Number(g("stock")!.replace(/,/g, "")) : null;
    offers.push({
      id: `off-${name}-${model}-${g("packUnit") ?? ""}-${i}`, supplierId: sid, maker: g("maker") ?? "", model, spec: g("spec") ?? "", packUnit: g("packUnit") ?? "",
      unitPrice: price, vatIncluded: /^(y|예|포함|1)/i.test(g("vat") ?? ""), stock: Number.isFinite(stock) ? stock : null,
      status: stock === 0 ? "품절" : price === null ? "확인필요" : "판매중", leadDays: g("lead") ? Number(g("lead")) : null, moq: g("moq") ? Number(g("moq")) : null,
      installFee: g("install") ? num(g("install")) : null, docs: (g("docs") ?? "").split(/[;,/]/).map((s) => s.trim()).filter(Boolean),
      priceHistory: price !== null && g("checked") ? [{ date: toIsoKst(g("checked"))?.slice(0, 10) ?? g("checked")!, price }] : [], checkedAt: g("checked"),
    });
  });
  return { suppliers, offers, errors };
}

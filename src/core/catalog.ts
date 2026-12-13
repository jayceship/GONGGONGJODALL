/**
 * 공급처 파일(가격표·카탈로그·재고) 가져오기와 소싱 실행.
 * 상품 동일성은 공급처+제조사+모델+규격+포장단위 완전 일치로만 판단한다(비슷한 모델 자동 연결 없음).
 */
import { headerIndex, num } from "./csv";
import { checkEligibility, overall } from "./eligibility";
import { norm } from "./goods";
import { matchSaved } from "./searches";
import { projectFromNotice } from "./projects";
import type { Db, Notice, Offer, Supplier } from "./types";

export type FileKind = "pricelist" | "catalog" | "stock";
export const FILE_KIND_LABEL: Record<FileKind, string> = { pricelist: "가격표(단가·재고·납기)", catalog: "카탈로그(상품 목록·증빙)", stock: "재고 동기화(재고만)" };
export interface Change { kind: "신규" | "가격변경" | "재고변경" | "품절전환" | "재입고" | "재고 미확인" | "정보변경"; label: string; before?: string; after?: string }

const COLS: Record<string, string[]> = {
  supplier: ["공급처"], maker: ["제조사"], model: ["모델", "모델명"], spec: ["규격"], packUnit: ["포장단위", "포장"], price: ["단가"],
  vat: ["부가세포함"], stock: ["재고"], lead: ["납기", "납기일"], moq: ["최소주문", "최소주문수량"], install: ["설치비"], docs: ["증빙", "인증"], checked: ["확인일"],
};
const key = (supplierId: string, o: { maker: string; model: string; spec: string; packUnit: string }) => [supplierId, norm(o.maker), norm(o.model), norm(o.spec), norm(o.packUnit)].join("|");
const intOrNull = (s: string | undefined) => { if (s === undefined || !s.trim()) return null; const v = Number(s.replace(/,/g, "")); return Number.isFinite(v) && v >= 0 ? v : null; };

/** 재고 파일 범위: changed=변경 품목만(파일에 없는 상품은 유지, 기본), full=전체 재고 목록(파일에 없는 상품은 재고 미확인) */
export type StockScope = "changed" | "full";
export function syncSupplierFile(offersIn: Offer[], suppliersIn: Supplier[], rows: string[][], kind: FileKind, today: string, opts: { stockScope?: StockScope } = {}) {
  const stockScope = opts.stockScope ?? "changed";
  const offers: Offer[] = structuredClone(offersIn);
  const suppliers: Supplier[] = [];
  const changes: Change[] = [];
  const errors: string[] = [];
  const [header, ...body] = rows;
  const idx = headerIndex(header ?? [], COLS);
  for (const need of ["supplier", "model"]) if (idx[need] === undefined) errors.push(`필수 열 없음: ${COLS[need][0]}`);
  if (kind === "stock" && idx.stock === undefined) errors.push("필수 열 없음: 재고");
  if (errors.length) return { offers: offersIn, suppliers, changes, errors };
  const supByName = (name: string) => suppliersIn.find((s) => s.name === name) ?? suppliers.find((s) => s.name === name);
  const byKey = new Map(offers.map((o) => [key(o.supplierId, o), o]));
  const seenBySupplier = new Map<string, Set<string>>();
  body.forEach((r, i) => {
    if (!r.some((c) => c.trim())) return;
    const g = (k: string) => (idx[k] === undefined ? undefined : r[idx[k]]?.trim());
    const name = g("supplier"), model = g("model");
    if (!name || !model) { errors.push(`${i + 2}행: 공급처 또는 모델 없음`); return; }
    let s = supByName(name);
    if (!s) {
      if (kind === "stock") { errors.push(`${i + 2}행: 등록되지 않은 공급처 ${name}(재고 동기화는 기존 상품만)`); return; }
      s = { id: `sup-${name}`, name, shippingFee: null, freeShippingOver: null, source: "파일", checkedAt: today };
      suppliers.push(s);
    }
    const ident = { maker: g("maker") ?? "", model, spec: g("spec") ?? "", packUnit: g("packUnit") ?? "" };
    const k = key(s.id, ident);
    if (!seenBySupplier.has(s.id)) seenBySupplier.set(s.id, new Set());
    seenBySupplier.get(s.id)!.add(k);
    const label = `${name} ${ident.maker} ${model} ${ident.spec} ${ident.packUnit}`.replace(/\s+/g, " ").trim();
    const stock = intOrNull(g("stock"));
    const price = kind === "stock" ? undefined : num(g("price"));
    const date = g("checked")?.slice(0, 10) || today;
    let o = byKey.get(k);
    if (!o && kind !== "stock") {
      const lack = ([["제조사", ident.maker], ["규격", ident.spec], ["포장단위", ident.packUnit]] as const).filter(([, v]) => !v).map(([n]) => n);
      if (lack.length) { errors.push(`${i + 2}행: ${label} — ${lack.join("·")} 없음(동일 상품 판정 불가, 등록하지 않음)`); return; }
    }
    if (!o) {
      if (kind === "stock") { errors.push(`${i + 2}행: 등록되지 않은 상품 ${label}(재고 동기화는 기존 상품만, 가격표·카탈로그로 먼저 등록)`); return; }
      o = {
        id: `off-${k}`.replace(/\s+/g, ""), supplierId: s.id, ...ident, unitPrice: price ?? null, vatIncluded: /^(y|예|포함|1)/i.test(g("vat") ?? ""),
        stock: g("stock") === undefined ? null : stock, status: "확인필요", leadDays: intOrNull(g("lead")), moq: intOrNull(g("moq")),
        installFee: g("install") ? num(g("install")) : null, docs: (g("docs") ?? "").split(/[;,/]/).map((x) => x.trim()).filter(Boolean),
        priceHistory: price != null ? [{ date, price }] : [], checkedAt: date,
      };
      o.status = o.stock === 0 ? "품절" : o.unitPrice === null ? "확인필요" : "판매중";
      offers.push(o); byKey.set(k, o);
      changes.push({ kind: "신규", label, after: o.unitPrice === null ? "단가 미확인" : `${o.unitPrice.toLocaleString("ko-KR")}원` });
      return;
    }
    // 기존 상품 갱신
    if (kind !== "stock" && price != null && price !== o.unitPrice) {
      changes.push({ kind: "가격변경", label, before: o.unitPrice === null ? "미확인" : o.unitPrice.toLocaleString("ko-KR"), after: price.toLocaleString("ko-KR") });
      o.unitPrice = price;
    }
    if (kind !== "stock" && price != null) o.priceHistory = [...o.priceHistory.filter((h) => h.date !== date), { date, price }];
    if (g("stock") !== undefined && stock !== o.stock) {
      const wasOut = o.status === "품절" || o.stock === 0;
      changes.push({ kind: stock === 0 ? "품절전환" : wasOut && (stock ?? 0) > 0 ? "재입고" : "재고변경", label, before: String(o.stock ?? "미확인"), after: String(stock ?? "미확인") });
      o.stock = stock;
    }
    if (kind !== "stock") {
      const lead = intOrNull(g("lead")); if (g("lead") !== undefined && lead !== o.leadDays) { o.leadDays = lead; changes.push({ kind: "정보변경", label, after: `납기 ${lead ?? "미확인"}일` }); }
      const docs = g("docs"); if (docs !== undefined) o.docs = docs.split(/[;,/]/).map((x) => x.trim()).filter(Boolean);
      // 금액에 영향을 주는 거래조건도 파일 값으로 갱신하고 변경으로 보여준다
      const terms: string[] = [];
      const moq = intOrNull(g("moq"));
      if (g("moq") !== undefined && moq !== (o.moq ?? null)) { terms.push(`최소주문 ${o.moq ?? "미확인"}→${moq ?? "미확인"}`); o.moq = moq; }
      if (g("install") !== undefined) { const inst = g("install") ? num(g("install")) : null; if (inst !== (o.installFee ?? null)) { terms.push(`설치비 ${o.installFee ?? "미확인"}→${inst ?? "미확인"}`); o.installFee = inst; } }
      if (g("vat") !== undefined) { const v = /^(y|예|포함|1)/i.test(g("vat") ?? ""); if (v !== o.vatIncluded) { terms.push(`부가세 ${o.vatIncluded ? "포함" : "별도"}→${v ? "포함" : "별도"}`); o.vatIncluded = v; } }
      if (terms.length) changes.push({ kind: "정보변경", label, after: terms.join(", ") });
    }
    o.status = o.stock === 0 ? "품절" : o.unitPrice === null ? "확인필요" : o.stock === null && kind === "stock" ? "확인필요" : "판매중";
    o.checkedAt = date;
  });
  // 전체 재고 목록일 때만: 파일에 나온 공급처의 다른 상품은 재고를 알 수 없게 됨
  if (kind === "stock" && stockScope === "full") {
    for (const o of offers) {
      const seen = seenBySupplier.get(o.supplierId);
      if (!seen || seen.has(key(o.supplierId, o))) continue;
      if (o.stock !== null || o.status !== "확인필요") {
        changes.push({ kind: "재고 미확인", label: `${suppliersIn.find((s) => s.id === o.supplierId)?.name ?? ""} ${o.maker} ${o.model} ${o.spec}`.trim(), before: String(o.stock ?? "미확인"), after: "미확인(재고 파일에 없음)" });
        o.stock = null; o.status = "확인필요";
      }
    }
  }
  return { offers, suppliers, changes, errors };
}

export type TargetSel = { by: "manual"; ids: string[] } | { by: "starred" } | { by: "eligible" } | { by: "saved"; searchId: string };
export const TARGET_LABEL = { manual: "직접 선택", starred: "관심 공고", eligible: "참가 가능(불충족 제외)", saved: "저장 조건" } as const;

/** 소싱 실행 시점에 대상 공고를 고른다 */
/** now(YYYY-MM-DDTHH:mm)를 주면 '참가 가능' 판정이 마감 시각까지 비교한다 */
export function sourcingTargets(db: Db, sel: TargetSel, today: string, now?: string): Notice[] {
  switch (sel.by) {
    case "manual": return db.notices.filter((n) => sel.ids.includes(n.id));
    case "starred": return db.notices.filter((n) => n.starred);
    case "eligible": return db.notices.filter((n) => overall(checkEligibility(n, db.company, now ?? today)) !== "불충족");
    case "saved": { const s = db.searches.find((x) => x.id === sel.searchId); return s ? matchSaved(db, s, today, now) : []; }
  }
}

/** 물품 품목이 있는 공고만 소싱 프로젝트 생성(이미 있으면 재사용). 불변 갱신. */
export function runSourcing(input: Db, targets: Notice[], nowIso: string) {
  const db: Db = structuredClone(input);
  const created: string[] = [], existing: string[] = [], skipped: { id: string; reason: string }[] = [];
  for (const n of targets) {
    if (n.kind !== "물품") { skipped.push({ id: n.id, reason: `물품 공고가 아님(${n.kind}) — 원가 검토에서 진행` }); continue; }
    if (!n.items?.length) { skipped.push({ id: n.id, reason: "공고에 품목(제조사·모델·규격) 정보 없음" }); continue; }
    if (db.projects.some((p) => p.noticeId === n.id)) { existing.push(n.id); continue; }
    db.projects.push(projectFromNotice(n, `P-src-${n.id}`, nowIso));
    created.push(n.id);
  }
  return { db, created, existing, skipped };
}

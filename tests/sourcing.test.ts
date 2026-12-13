import { describe, it, expect } from "vitest";
import { evaluateOffers, optimize } from "../src/core/goods";
import { syncSupplierFile, sourcingTargets, runSourcing } from "../src/core/catalog";
import { emptyDb } from "../src/store/db";
import { extractRequirements } from "../src/core/extract";
import type { GoodsItem, Offer, Supplier, Notice } from "../src/core/types";

const item = (p: Partial<GoodsItem> = {}): GoodsItem => ({ id: "i1", name: "A4 복사용지", maker: "가람제지", model: "GR-A4-80", spec: "A4 80g 500매", packUnit: "1박스", qty: 100, unit: "박스", ...p });
const off = (p: Partial<Offer> & Pick<Offer, "id" | "supplierId">): Offer => ({ maker: "가람제지", model: "GR-A4-80", spec: "A4 80g 500매", packUnit: "1박스", unitPrice: 8900, vatIncluded: false, stock: 500, status: "판매중", leadDays: 3, docs: [], priceHistory: [], ...p });
const sup = (p: Partial<Supplier> & Pick<Supplier, "id" | "name">): Supplier => ({ shippingFee: 30000, freeShippingOver: null, source: "test", ...p });

describe("물품 검산: 100개 × 8,900원 + 배송 30,000원 = 920,000원", () => {
  it("공급가 합계가 920,000원이고 부가세·총액을 분리한다", () => {
    const p = optimize([item()], [off({ id: "o1", supplierId: "s1" })], [sup({ id: "s1", name: "알파" })], "total-min");
    expect(p.picks[0].cost).toBe(890000);
    expect(p.shipping).toEqual([expect.objectContaining({ supplierId: "s1", fee: 30000, subtotal: 890000 })]);
    expect(p.supply).toBe(920000);
    expect(p.vat).toBe(92000);
    expect(p.total).toBe(1012000);
  });
  it("배송비가 미확인이면 92만원으로 확정하지 않는다", () => {
    const p = optimize([item()], [off({ id: "o1", supplierId: "s1" })], [sup({ id: "s1", name: "알파", shippingFee: null })], "total-min");
    expect(p.supply).toBeNull();
    expect(p.complete).toBe(false);
  });
});

describe("품절이어도 대체 모델 절대 금지", () => {
  it("같은 모델이 모두 품절이고 다른 모델만 재고가 있으면 후보 없음·산출 불가", () => {
    const offers = [
      off({ id: "o1", supplierId: "s1", stock: 0, status: "품절" }),
      off({ id: "o2", supplierId: "s2", model: "GR-A4-75", spec: "A4 75g 500매", unitPrice: 7000, stock: 999 }),
      off({ id: "o3", supplierId: "s2", model: "GR-A4-80S", unitPrice: 8000, stock: 999 }),
    ];
    const ev = evaluateOffers(item(), offers, [sup({ id: "s1", name: "알파" }), sup({ id: "s2", name: "베타" })]);
    expect(ev.candidates).toEqual([]);
    expect(ev.rejected.find((r) => r.offer.id === "o2")!.reasons).toContain("모델 불일치");
    expect(ev.rejected.find((r) => r.offer.id === "o3")!.reasons).toContain("모델 불일치");
    const p = optimize([item()], offers, [sup({ id: "s1", name: "알파" }), sup({ id: "s2", name: "베타" })], "total-min");
    expect(p.complete).toBe(false);
    expect(p.missing).toEqual(["i1"]);
    expect(p.picks).toEqual([]);
  });
  it("같은 모델이 다른 공급처에 있으면 그 공급처로만 대체한다", () => {
    const offers = [off({ id: "o1", supplierId: "s1", stock: 0, status: "품절" }), off({ id: "o4", supplierId: "s2", unitPrice: 9100 })];
    const p = optimize([item()], offers, [sup({ id: "s1", name: "알파" }), sup({ id: "s2", name: "베타" })], "total-min");
    expect(p.picks.map((x) => x.offerId)).toEqual(["o4"]);
  });
});

describe("공급처 파일 가져오기·재고 동기화", () => {
  const base = () => {
    const d = emptyDb("demo");
    d.suppliers = [sup({ id: "s1", name: "알파" })];
    d.offers = [off({ id: "o1", supplierId: "s1" }), off({ id: "o2", supplierId: "s1", model: "GR-B5", spec: "B5", unitPrice: 5000, stock: 10 })];
    return d;
  };
  it("가격표: 동일 상품(공급처·제조사·모델·규격·포장)만 갱신하고 이력을 남긴다, 신규는 추가", () => {
    const d = base();
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "단가", "재고", "확인일"], ["알파", "가람제지", "GR-A4-80", "A4 80g 500매", "1박스", "9,200", "300", "2026-12-14"], ["알파", "가람제지", "GR-A4-80S", "A4 80g 500매", "1박스", "8,000", "50", "2026-12-14"]];
    const r = syncSupplierFile(d.offers, d.suppliers, rows, "pricelist", "2026-12-14");
    const o1 = r.offers.find((o) => o.id === "o1")!;
    expect(o1.unitPrice).toBe(9200);
    expect(o1.priceHistory).toContainEqual({ date: "2026-12-14", price: 9200 });
    expect(r.changes.map((c) => c.kind)).toEqual(expect.arrayContaining(["가격변경", "재고변경", "신규"]));
    expect(r.offers.filter((o) => o.model === "GR-A4-80S")).toHaveLength(1); // 비슷한 모델은 별도 상품
    expect(r.offers.find((o) => o.id === "o2")!.unitPrice).toBe(5000); // 파일에 없으면 가격은 그대로
  });
  it("카탈로그: 가격 없는 상품은 0원이 아니라 미확인으로 들어온다", () => {
    const d = base();
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "인증"], ["알파", "가람제지", "GR-A3-80", "A3 80g 250매", "1박스", "KC인증"]];
    const r = syncSupplierFile(d.offers, d.suppliers, rows, "catalog", "2026-12-14");
    const n = r.offers.find((o) => o.model === "GR-A3-80")!;
    expect(n.unitPrice).toBeNull();
    expect(n.status).toBe("확인필요");
    expect(n.docs).toEqual(["KC인증"]);
  });
  it("재고 동기화: 0은 품절, 품절에서 재입고는 판매중, 파일에 빠진 같은 공급처 상품은 재고 미확인", () => {
    const d = base();
    d.offers[0].stock = 0; d.offers[0].status = "품절";
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "재고"], ["알파", "가람제지", "GR-A4-80", "A4 80g 500매", "1박스", "120"]];
    const r = syncSupplierFile(d.offers, d.suppliers, rows, "stock", "2026-12-14", { stockScope: "full" });
    expect(r.offers.find((o) => o.id === "o1")).toMatchObject({ stock: 120, status: "판매중" });
    expect(r.offers.find((o) => o.id === "o2")).toMatchObject({ stock: null, status: "확인필요" });
    expect(r.changes.map((c) => c.kind)).toEqual(expect.arrayContaining(["재입고", "재고 미확인"]));
    const r2 = syncSupplierFile(r.offers, d.suppliers, [rows[0], ["알파", "가람제지", "GR-A4-80", "A4 80g 500매", "1박스", "0"]], "stock", "2026-12-15");
    expect(r2.offers.find((o) => o.id === "o1")).toMatchObject({ stock: 0, status: "품절" });
  });
  it("재고 파일의 가격 열은 무시한다(재고만 동기화)", () => {
    const d = base();
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "재고", "단가"], ["알파", "가람제지", "GR-A4-80", "A4 80g 500매", "1박스", "10", "1"]];
    expect(syncSupplierFile(d.offers, d.suppliers, rows, "stock", "2026-12-14").offers.find((o) => o.id === "o1")!.unitPrice).toBe(8900);
  });
});

describe("소싱 실행 대상 선택", () => {
  const mk = (id: string, p: Partial<Notice>): Notice => ({ id, source: "demo", kind: "물품", bidNo: id, title: id, org: "o", closeAt: "2026-12-22T10:00", req: extractRequirements("").req, text: "", items: [item()], ...p });
  const db = () => {
    const d = emptyDb("demo");
    d.company.region = "경상북도 구미시";
    d.notices = [mk("G1", { starred: true }), mk("G2", { closeAt: "2026-12-01T10:00" }), mk("C1", { kind: "공사", items: undefined, starred: true }), mk("G3", { items: [] })];
    d.searches = [{ id: "SS1", name: "s", query: "", alert: false, autoSource: false, lastSeen: [], filter: { text: "G3" } }];
    return d;
  };
  it("수동·관심·참가가능·저장조건 별로 대상을 고른다", () => {
    expect(sourcingTargets(db(), { by: "manual", ids: ["G2"] }, "2026-12-14").map((n) => n.id)).toEqual(["G2"]);
    expect(sourcingTargets(db(), { by: "starred" }, "2026-12-14").map((n) => n.id)).toEqual(["G1", "C1"]);
    expect(sourcingTargets(db(), { by: "eligible" }, "2026-12-14").map((n) => n.id)).not.toContain("G2"); // 마감 지남 = 불충족
    expect(sourcingTargets(db(), { by: "saved", searchId: "SS1" }, "2026-12-14").map((n) => n.id)).toEqual(["G3"]);
  });
  it("실행: 물품 품목이 있는 공고만 소싱 프로젝트를 만들고 나머지는 사유와 함께 건너뛴다, 재실행해도 중복 없음", () => {
    const d = db();
    const r = runSourcing(d, sourcingTargets(d, { by: "starred" }, "2026-12-14").concat(d.notices[3]), "2026-12-14T00:00:00Z");
    expect(r.created).toEqual(["G1"]);
    expect(r.skipped).toEqual([{ id: "C1", reason: "물품 공고가 아님(공사) — 원가 검토에서 진행" }, { id: "G3", reason: "공고에 품목(제조사·모델·규격) 정보 없음" }]);
    const again = runSourcing(r.db, sourcingTargets(r.db, { by: "starred" }, "2026-12-14"), "2026-12-14T00:00:01Z");
    expect(again.created).toEqual([]);
    expect(again.existing).toEqual(["G1"]);
    expect(again.db.projects).toHaveLength(1);
  });
});

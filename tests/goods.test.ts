import { describe, it, expect } from "vitest";
import { evaluateOffers, optimize, topPlans, allStrategies } from "../src/core/goods";
import type { GoodsItem, Offer, Supplier } from "../src/core/types";

const items = (): GoodsItem[] => [
  { id: "i1", name: "복합기", maker: "가온전자", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", qty: 2, unit: "대", needInstall: true, requiredDocs: ["KC인증"], deliveryDays: 14 },
  { id: "i2", name: "토너", maker: "가온전자", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", qty: 10, unit: "개", deliveryDays: 14 },
];
const suppliers = (): Supplier[] => [
  { id: "s1", name: "알파상사", shippingFee: 30000, freeShippingOver: 3000000, source: "시연" },
  { id: "s2", name: "베타유통", shippingFee: 150000, freeShippingOver: null, source: "시연" },
  { id: "s3", name: "감마무역", shippingFee: 0, freeShippingOver: null, source: "시연" },
];
const o = (p: Partial<Offer> & Pick<Offer, "id" | "supplierId">): Offer => ({
  maker: "가온전자", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", unitPrice: 0, vatIncluded: false,
  stock: 100, status: "판매중", leadDays: 5, docs: ["KC인증"], priceHistory: [], ...p,
});
const offers = (): Offer[] => [
  o({ id: "o1", supplierId: "s1", unitPrice: 1500000, stock: 5, leadDays: 7, installFee: 50000 }),
  o({ id: "o2", supplierId: "s2", unitPrice: 1540000, vatIncluded: true, stock: 3, leadDays: 10, installFee: 80000 }),
  o({ id: "o3", supplierId: "s3", model: "GX-500S", unitPrice: 1000000, installFee: 0 }),
  o({ id: "o4", supplierId: "s3", unitPrice: 1200000, status: "품절", stock: 0, installFee: 0 }),
  o({ id: "o5", supplierId: "s1", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: 90000, leadDays: 3, discounts: [{ minQty: 10, rate: 5 }], docs: [],
      priceHistory: [{ date: "2026-10-01", price: 100000 }, { date: "2026-12-01", price: 90000 }] }),
  o({ id: "o6", supplierId: "s2", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: null, docs: [] }),
  o({ id: "o7", supplierId: "s3", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: 80000, imported: true, dutyRate: 8, customsFee: 20000, moq: 12, stock: 50, leadDays: 12, docs: [] }),
  o({ id: "o8", supplierId: "s2", model: "GT-500K", spec: "검정 20000매", packUnit: "2개입", unitPrice: 150000, docs: [] }),
];

describe("물품 동일상품 매칭", () => {
  it("제조사·모델·규격·포장단위가 모두 같아야만 후보가 된다(대체품 금지)", () => {
    const r = evaluateOffers(items()[0], offers(), suppliers());
    expect(r.candidates.map((c) => c.offer.id).sort()).toEqual(["o1", "o2"]);
    expect(r.rejected.find((x) => x.offer.id === "o3")?.reasons).toContain("모델 불일치");
  });
  it("품절은 제외하고 사유를 남긴다", () => {
    const r = evaluateOffers(items()[0], offers(), suppliers());
    expect(r.rejected.find((x) => x.offer.id === "o4")?.reasons).toContain("품절");
  });
  it("원가 미확인은 0원이 아니라 제외+사유", () => {
    const r = evaluateOffers(items()[1], offers(), suppliers());
    expect(r.candidates.find((c) => c.offer.id === "o6")).toBeUndefined();
    expect(r.rejected.find((x) => x.offer.id === "o6")?.reasons).toContain("원가 미확인");
    expect(r.rejected.find((x) => x.offer.id === "o8")?.reasons).toContain("포장단위 불일치");
  });
  it("부가세 포함가는 공급가로 환산하고 설치비를 더한다", () => {
    const c = evaluateOffers(items()[0], offers(), suppliers()).candidates.find((x) => x.offer.id === "o2")!;
    expect(c.unitNet).toBe(1400000);
    expect(c.goods).toBe(2800000);
    expect(c.install).toBe(160000);
    expect(c.cost).toBe(2960000);
  });
  it("수량할인과 최소주문수량·관세·통관비를 반영한다", () => {
    const cs = evaluateOffers(items()[1], offers(), suppliers()).candidates;
    expect(cs.find((x) => x.offer.id === "o5")!.cost).toBe(855000);
    const c7 = cs.find((x) => x.offer.id === "o7")!;
    expect(c7.buyQty).toBe(12);
    expect(c7.duty).toBe(96800);
    expect(c7.cost).toBe(1056800);
  });
  it("납기 초과·재고 부족·증빙 미보유를 거른다", () => {
    const it2 = { ...items()[0], deliveryDays: 9, qty: 6 };
    const ofs = offers();
    ofs[1].docs = [];
    const r = evaluateOffers(it2, ofs, suppliers());
    expect(r.candidates).toHaveLength(0);
    expect(r.rejected.find((x) => x.offer.id === "o2")?.reasons).toEqual(expect.arrayContaining(["납기 초과(10일>9일)", "재고 부족(3<6)", "증빙 미보유: KC인증"]));
  });
});

describe("물품 구매 전략", () => {
  it("개별 최저는 품목마다 가장 싼 후보를 고르고 배송비를 나중에 더한다", () => {
    const p = optimize(items(), offers(), suppliers(), "item-min");
    expect(p.picks.map((x) => x.offerId)).toEqual(["o2", "o5"]);
    expect(p.supply).toBe(3995000);
  });
  it("총비용 최소는 무료배송 기준까지 고려해 전체 합을 최소화한다", () => {
    const p = optimize(items(), offers(), suppliers(), "total-min");
    expect(p.picks.map((x) => x.offerId)).toEqual(["o1", "o5"]);
    expect(p.supply).toBe(3955000);
    expect(p.vat).toBe(395500);
    expect(p.total).toBe(4350500);
  });
  it("구매처 최소·단일 업체는 한 공급처로 묶는다", () => {
    const all = allStrategies(items(), offers(), suppliers());
    expect(all["fewest-suppliers"].supplierCount).toBe(1);
    expect(all.single.picks.every((x) => x.supplierId === "s1")).toBe(true);
  });
  it("품절이면 같은 상품의 다른 공급처로 대체한다", () => {
    const ofs = offers();
    ofs[0].status = "품절";
    const p = optimize(items(), ofs, suppliers(), "total-min");
    expect(p.picks[0].offerId).toBe("o2");
  });
  it("공급처가 없는 품목이 있으면 산출 불가(null)", () => {
    const ofs = offers().filter((x) => !["o5", "o7"].includes(x.id));
    const p = optimize(items(), ofs, suppliers(), "total-min");
    expect(p.complete).toBe(false);
    expect(p.missing).toEqual(["i2"]);
    expect(p.total).toBeNull();
  });
  it("배송비 미확인 공급처를 쓰면 합계를 확정하지 않는다", () => {
    const ss = suppliers();
    ss[0].shippingFee = null;
    const p = optimize(items(), offers(), ss, "item-min");
    expect(p.total).toBeNull();
    expect(p.unknown).toContain("배송비 미확인: 알파상사");
  });
  it("상위 3안을 근거와 함께 총액 순으로 낸다", () => {
    const t = topPlans(items(), offers(), suppliers(), 3);
    expect(t.map((p) => p.supply)).toEqual([3955000, 3995000, 4156800]);
    expect(t[0].reasons.length).toBeGreaterThan(0);
  });
  it("기준일 가격이력으로 재계산한다", () => {
    const p = optimize(items(), offers(), suppliers(), "total-min", { asOf: "2026-11-01" });
    expect(p.supply).toBe(4050000);
  });
  it("재실행 시 동일 결과", () => {
    expect(optimize(items(), offers(), suppliers(), "total-min")).toEqual(optimize(items(), offers(), suppliers(), "total-min"));
  });
});

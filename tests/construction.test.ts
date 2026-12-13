import { describe, it, expect } from "vitest";
import { calcConstruction, defaultConstructionRates } from "../src/core/construction";
import type { ConstructionEstimate } from "../src/core/types";

// 손계산 검산 기준 (docs/VERIFICATION.md 공사 표와 동일)
const rates = defaultConstructionRates().map((r) => ({
  ...r,
  rate: ({ indirectLabor: 10, accident: 3.56, employment: 1.01, health: 3.595, longterm: 13.14, pension: 4.75, safety: 2.93, other: 4.6, overhead: 6, profit: 15 } as Record<string, number>)[r.key],
}));
const base = (): ConstructionEstimate => ({
  lines: [
    { id: "a", name: "A", spec: "", unit: "m2", qty: 10, material: 1000, labor: 2000, expense: 100 },
    { id: "b", name: "B", spec: "", unit: "EA", qty: 2.5, material: 3333, labor: 0, expense: 0 },
  ],
  rates,
  bidAmount: 55000,
});

describe("공사 원가계산 검산", () => {
  it("직접비: 수량×단가 행 금액을 원 단위로 반올림해 합산한다", () => {
    const r = calcConstruction(base());
    expect(r.direct).toEqual({ material: 18333, labor: 20000, expense: 1000 });
  });

  it("간접비 항목과 순공사원가·일반관리비·이윤을 손계산과 일치시킨다", () => {
    const r = calcConstruction(base());
    const by = Object.fromEntries(r.indirect.map((i) => [i.key, i.amount]));
    expect(by).toEqual({
      indirectLabor: 2000, accident: 783, employment: 222, health: 719, longterm: 94,
      pension: 950, safety: 1123, other: 1855, overhead: 2824, profit: 4735,
    });
    expect(r.laborTotal).toBe(22000);
    expect(r.expenseTotal).toBe(6746);
    expect(r.netCost).toBe(47079);
  });

  it("공급가액과 부가세를 분리한다", () => {
    const r = calcConstruction(base());
    expect(r.supply).toBe(54638);
    expect(r.vat).toBe(5463);
    expect(r.total).toBe(60101);
  });

  it("투찰액(부가세 포함)으로 예상 이익·이익률·손익분기를 계산한다", () => {
    const r = calcConstruction(base());
    expect(r.ownCost).toBe(49903);
    // 손익분기 = 이익 ≥ 0 인 최소 투찰액. 54,893 → 공급가 round(54,893/1.1)=49,903 = 실행원가(이익 0). v1.0 의 54,894 는 1원 높았다
    expect(r.bid).toEqual({ amount: 55000, supply: 50000, profit: 97, profitRate: 0.00194, breakEven: 54893 });
  });

  it("투찰액을 바꾸면 이익이 즉시 바뀐다", () => {
    const e = base();
    e.bidAmount = 60000;
    const r = calcConstruction(e);
    expect(r.bid?.supply).toBe(54545);
    expect(r.bid?.profit).toBe(54545 - 49903);
  });

  it("단가를 바꾸면 합계가 다시 계산된다", () => {
    const e = base();
    e.lines[0].labor = 3000;
    const r = calcConstruction(e);
    expect(r.direct.labor).toBe(30000);
    expect(r.total).not.toBe(60101);
  });

  it("미확인 단가가 있으면 합계를 0이 아니라 null(산출 불가)로 둔다", () => {
    const e = base();
    e.lines[1].material = null;
    const r = calcConstruction(e);
    expect(r.complete).toBe(false);
    expect(r.unknownLines).toEqual([{ id: "b", name: "B", fields: ["재료비"] }]);
    expect(r.total).toBeNull();
    expect(r.bid).toBeNull();
    expect(r.known.material).toBe(10000);
  });

  it("투찰액이 없으면 이익을 계산하지 않는다", () => {
    const e = base();
    e.bidAmount = null;
    const r = calcConstruction(e);
    expect(r.bid).toBeNull();
    expect(r.total).toBe(60101);
  });

  it("같은 입력을 다시 계산하면 같은 결과를 낸다", () => {
    expect(calcConstruction(base())).toEqual(calcConstruction(base()));
  });
});

import { describe, it, expect } from "vitest";
import { calcService } from "../src/core/service";
import type { ServiceEstimate } from "../src/core/types";

const base = (): ServiceEstimate => ({
  months: 3,
  staff: [
    { id: "pm", role: "책임", grade: "특급", headcount: 1, hours: 160, rate: 50000 },
    { id: "r", role: "연구원", grade: "중급", headcount: 2, hours: 320, rate: 30000 },
  ],
  expenses: [
    { id: "t", name: "여비", qty: 4, unitPrice: 125000 },
    { id: "p", name: "인쇄", qty: 1, unitPrice: 300000 },
  ],
  overheadRate: 110,
  techFeeRate: 20,
  deliverables: [],
  bidAmount: 70000000,
});

describe("용역 원가계산 검산", () => {
  it("인원×시간×단가로 직접인건비를 계산한다", () => {
    expect(calcService(base()).labor).toBe(27200000);
  });
  it("제경비·기술료·직접경비·부가세를 분리한다", () => {
    const r = calcService(base());
    expect(r.overhead).toBe(29920000);
    expect(r.techFee).toBe(11424000);
    expect(r.expense).toBe(800000);
    expect(r.supply).toBe(69344000);
    expect(r.vat).toBe(6934400);
    expect(r.total).toBe(76278400);
  });
  it("투찰액 기준 이익과 손익분기를 계산한다", () => {
    const r = calcService(base());
    expect(r.ownCost).toBe(57920000);
    expect(r.bid?.supply).toBe(63636364);
    expect(r.bid?.profit).toBe(5716364);
    expect(r.bid?.breakEven).toBe(63712000);
  });
  it("단가 미확인 인원이 있으면 합계를 null로 둔다", () => {
    const e = base();
    e.staff[1].rate = null;
    const r = calcService(e);
    expect(r.complete).toBe(false);
    expect(r.total).toBeNull();
    expect(r.unknown).toEqual(["인원: 연구원 단가"]);
  });
});

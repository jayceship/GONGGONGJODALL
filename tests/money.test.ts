import { describe, it, expect } from "vitest";
import { parseAmount, lineAmount, pct, vatOf, supplyOf } from "../src/core/money";

describe("금액 입력·반올림 규칙", () => {
  it("빈 값은 미확인(null), 쉼표·공백은 허용", () => {
    expect(parseAmount("")).toEqual({ ok: true, value: null });
    expect(parseAmount("  ")).toEqual({ ok: true, value: null });
    expect(parseAmount("1,234,000")).toEqual({ ok: true, value: 1234000 });
  });
  it("음수·문자는 거부한다", () => {
    expect(parseAmount("-5").ok).toBe(false);
    expect(parseAmount("12만").ok).toBe(false);
    expect(parseAmount("abc").ok).toBe(false);
  });
  it("행 금액 반올림, 요율 절사, 부가세 절사, 공급가 환산", () => {
    expect(lineAmount(2.5, 3333)).toBe(8333);
    expect(pct(22000, 3.56)).toBe(783);
    expect(vatOf(54638)).toBe(5463);
    expect(supplyOf(55000)).toBe(50000);
  });
});

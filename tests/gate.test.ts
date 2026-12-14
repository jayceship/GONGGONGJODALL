import { describe, expect, it } from "vitest";
import { checkPin, TESTER_PIN } from "../src/core/gate";

describe("테스터 입장 비밀번호", () => {
  it("1004만 통과", () => {
    expect(TESTER_PIN).toBe("1004");
    expect(checkPin("1004")).toBe(true);
    expect(checkPin(" 1004 ")).toBe(true);
  });
  it("틀린 값·빈 값·비슷한 값은 거절", () => {
    for (const v of ["", "1234", "10040", "0104", "１００４", "1004a"]) expect(checkPin(v)).toBe(false);
  });
});

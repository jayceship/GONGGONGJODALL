import { describe, it, expect } from "vitest";
import { demoDb } from "../src/store/seed";
import { calcConstruction } from "../src/core/construction";
import { calcService } from "../src/core/service";
import { checkEligibility, overall } from "../src/core/eligibility";
import { allStrategies, topPlans } from "../src/core/goods";

describe("시연 데이터 정합성", () => {
  const db = demoDb(new Date(2026, 11, 14));
  const today = "2026-12-14";
  it("핵심 공사 공고는 원문에서 6항목이 모두 추출된다", () => {
    const n = db.notices.find((x) => x.id === "N-C1")!;
    const c = checkEligibility(n, db.company, today);
    expect(c.filter((x) => x.evidence === "원문에서 해당 문장을 찾지 못함").map((x) => x.key)).toEqual([]);
    expect(overall(c)).toBe("확인필요"); // 현장설명 참석 필요
  });
  it("공고별 자격 판정이 근거 있게 분포한다", () => {
    const res = Object.fromEntries(db.notices.map((n) => [n.id, overall(checkEligibility(n, db.company, today))]));
    expect(res).toMatchObject({ "N-C2": "불충족", "N-C3": "확인필요", "N-C5": "불충족", "N-S2": "불충족" });
  });
  it("공사·용역 시연 원가가 완결되고 이익이 계산된다", () => {
    const r = calcConstruction(db.projects[0].construction!);
    expect(r.complete).toBe(true);
    expect(r.bid).not.toBeNull();
    const s = calcService(db.projects[1].service!);
    expect(s.complete).toBe(true);
  });
  it("물품 시연은 전략별 결과와 상위3안을 낸다", () => {
    const g = db.projects[2].goods!;
    const all = allStrategies(g.items, db.offers, db.suppliers);
    expect(all["total-min"].complete).toBe(true);
    const t = topPlans(g.items, db.offers, db.suppliers, 3);
    expect(t.length).toBe(3);
  });
  it("전자칠판 공고는 동일 모델 확정 원가가 없어 산출 불가", () => {
    const n = db.notices.find((x) => x.id === "N-G2")!;
    const p = allStrategies(n.items!, db.offers, db.suppliers)["total-min"];
    expect(p.total).toBeNull();
  });
});

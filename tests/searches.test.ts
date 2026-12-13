import { describe, it, expect } from "vitest";
import { runSavedSearches } from "../src/core/searches";
import { demoDb } from "../src/store/seed";

describe("저장 검색 알림·자동 소싱", () => {
  it("새로 일치한 공고만 알림을 만들고 다시 실행하면 중복하지 않는다", () => {
    const db = demoDb(new Date(2026, 11, 14));
    db.searches[0].lastSeen = [];
    const r1 = runSavedSearches(db, "2026-12-14", "2026-12-14T09:00");
    const fromS1 = r1.alerts.filter((a) => a.searchId === "SS1");
    expect(fromS1.length).toBeGreaterThan(0);
    const r2 = runSavedSearches(r1.db, "2026-12-14", "2026-12-14T09:10");
    expect(r2.alerts.filter((a) => a.searchId === "SS1")).toHaveLength(0);
  });
  it("자동 소싱 검색은 물품 공고에 소싱 프로젝트를 만든다(이미 있으면 만들지 않음)", () => {
    const db = demoDb(new Date(2026, 11, 14));
    db.projects = db.projects.filter((p) => p.noticeId !== "N-G1");
    const r = runSavedSearches(db, "2026-12-14", "2026-12-14T09:00");
    const p = r.db.projects.find((x) => x.noticeId === "N-G1");
    expect(p?.goods?.items.length).toBe(3);
    expect(r.alerts.some((a) => a.text.includes("자동 소싱"))).toBe(true);
    const again = runSavedSearches(r.db, "2026-12-14", "2026-12-14T09:10");
    expect(again.db.projects.filter((x) => x.noticeId === "N-G1")).toHaveLength(1);
  });
});

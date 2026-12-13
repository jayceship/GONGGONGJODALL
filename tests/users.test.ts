import { describe, it, expect } from "vitest";
import { DEFAULT_SHORTCUTS, comboOf, shortcutConflicts, prefsKey, diffSummary, appendChange, actionFor } from "../src/core/users";
import { emptyDb, migrate } from "../src/store/db";

describe("사용자별 단축키", () => {
  it("키 이벤트를 정규화된 조합 문자열로 바꾼다", () => {
    expect(comboOf({ key: "1", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false })).toBe("Alt+1");
    expect(comboOf({ key: "n", altKey: false, ctrlKey: true, shiftKey: true, metaKey: false })).toBe("Ctrl+Shift+N");
    expect(comboOf({ key: "/", altKey: false, ctrlKey: false, shiftKey: false, metaKey: false })).toBe("/");
  });
  it("조합으로 동작을 찾고, 충돌을 보고한다", () => {
    expect(actionFor(DEFAULT_SHORTCUTS, "Alt+3")).toBe("nav.pipeline");
    expect(shortcutConflicts(DEFAULT_SHORTCUTS)).toEqual([]);
    expect(shortcutConflicts({ ...DEFAULT_SHORTCUTS, "nav.help": "Alt+1" })).toEqual([{ combo: "Alt+1", actions: ["nav.notices", "nav.help"] }]);
  });
  it("표 설정은 사용자별 키로 저장한다", () => {
    expect(prefsKey("u2", "notices")).toBe("u2/notices");
  });
  it("구버전 DB는 기본 사용자와 빈 변경이력으로 이전한다", () => {
    const old = emptyDb("demo") as unknown as Record<string, unknown>;
    delete old.users; delete old.currentUser; delete old.changeLog;
    const d = migrate(old);
    expect(d.users).toHaveLength(1);
    expect(d.currentUser).toBe(d.users[0].id);
    expect(d.users[0].shortcuts["nav.notices"]).toBe("Alt+1");
    expect(d.changeLog).toEqual([]);
  });
});

describe("변경이력", () => {
  it("추가·삭제·수정을 이름과 함께 요약한다(서비스키 값은 남기지 않음)", () => {
    const a = emptyDb("demo");
    a.projects = [{ id: "p1", title: "화장실 보수", kind: "공사" } as never, { id: "p2", title: "복합기", kind: "물품" } as never];
    const b = structuredClone(a);
    b.projects[0] = { ...b.projects[0], title: "화장실 보수(수정)" } as never;
    b.projects.splice(1, 1);
    b.offers.push({ id: "o9", model: "GX-500" } as never);
    b.settings.g2bKey = "SECRET-KEY-123";
    const s = diffSummary(a, b);
    expect(s).toEqual(expect.arrayContaining(["프로젝트 수정: 화장실 보수(수정)", "프로젝트 삭제: 복합기", "제안 추가: GX-500", "설정 변경: 나라장터 서비스키"]));
    expect(JSON.stringify(s)).not.toContain("SECRET");
  });
  it("표 보기 설정만 바뀐 것은 이력에 남기지 않는다", () => {
    const a = emptyDb("demo");
    const b = structuredClone(a);
    b.ui["u1/notices"] = { widths: {}, pinned: [], sort: null, view: "card" };
    expect(diffSummary(a, b)).toEqual([]);
  });
  it("같은 사용자의 같은 항목 연속 편집은 10초 안이면 한 줄로 합치고, 1000건을 넘지 않는다", () => {
    let log = appendChange([], { at: "2026-12-14T10:00:00.000Z", user: "김", summary: ["프로젝트 수정: A"] });
    log = appendChange(log, { at: "2026-12-14T10:00:05.000Z", user: "김", summary: ["프로젝트 수정: A"] });
    expect(log).toHaveLength(1);
    expect(log[0].at).toBe("2026-12-14T10:00:05.000Z");
    log = appendChange(log, { at: "2026-12-14T10:00:30.000Z", user: "김", summary: ["프로젝트 수정: A"] });
    expect(log).toHaveLength(2);
    for (let i = 0; i < 1200; i++) log = appendChange(log, { at: new Date(Date.UTC(2026, 11, 14, 11, 0, i)).toISOString(), user: "이", summary: [`x${i}`] });
    expect(log.length).toBe(1000);
    expect(log[0].summary).toEqual(["x1199"]); // 최신이 앞
  });
});

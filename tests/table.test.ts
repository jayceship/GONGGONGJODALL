import { describe, it, expect } from "vitest";
import { sortRows, filterRows, orderAndOffsets, nextSort, tableCsv, defaultPrefs, type ColDef } from "../src/core/table";
import { parseCsv } from "../src/core/csv";

type R = { n: string; a: number | null };
const cols: ColDef<R>[] = [
  { key: "n", label: "이름", width: 100, value: (r) => r.n },
  { key: "a", label: "금액", width: 80, num: true, value: (r) => r.a },
];
const rows: R[] = [{ n: "나", a: 3 }, { n: "가", a: null }, { n: "다", a: 1 }, { n: "라", a: 3 }];

describe("공용 표 로직", () => {
  it("정렬은 안정적이고 미확인(null)은 항상 뒤", () => {
    expect(sortRows(rows, cols, { key: "a", dir: 1 }).map((r) => r.n)).toEqual(["다", "나", "라", "가"]);
    expect(sortRows(rows, cols, { key: "a", dir: -1 }).map((r) => r.n)).toEqual(["나", "라", "다", "가"]);
  });
  it("정렬 전환: 오름 → 내림 → 해제", () => {
    expect(nextSort(null, "a")).toEqual({ key: "a", dir: 1 });
    expect(nextSort({ key: "a", dir: 1 }, "a")).toEqual({ key: "a", dir: -1 });
    expect(nextSort({ key: "a", dir: -1 }, "a")).toBeNull();
  });
  it("필터는 모든 열에서 공백 구분 AND 검색", () => {
    expect(filterRows(rows, cols, "다 1").map((r) => r.n)).toEqual(["다"]);
  });
  it("고정 열을 앞으로 모으고 저장된 너비로 오프셋 계산", () => {
    const p = { ...defaultPrefs(), pinned: ["a"], widths: { a: 90 } };
    const o = orderAndOffsets(cols, p, 30);
    expect(o.ordered.map((c) => c.key)).toEqual(["a", "n"]);
    expect(o.left).toEqual({ a: 30 });
  });
  it("보이는 열 그대로 CSV 내보내기", () => {
    const back = parseCsv(tableCsv(rows, cols));
    expect(back[0]).toEqual(["이름", "금액"]);
    expect(back[2]).toEqual(["가", ""]);
  });
});

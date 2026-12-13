import { toCsv } from "./csv";
import type { TablePrefs } from "./types";

export interface ColDef<T> {
  key: string;
  label: string;
  width?: number;
  num?: boolean;
  /** 정렬·필터·내보내기에 쓰는 값 */
  value: (r: T) => string | number | null | undefined;
}

export const defaultPrefs = (): TablePrefs => ({ widths: {}, pinned: [], sort: null, view: "table" });

/** 안정 정렬. null 은 항상 뒤로. */
export function sortRows<T>(rows: T[], cols: ColDef<T>[], sort: TablePrefs["sort"]): T[] {
  if (!sort) return rows;
  const col = cols.find((c) => c.key === sort.key);
  if (!col) return rows;
  return rows
    .map((r, i) => ({ r, i, v: col.value(r) }))
    .sort((a, b) => {
      const an = a.v === null || a.v === undefined || a.v === "", bn = b.v === null || b.v === undefined || b.v === "";
      if (an || bn) return an && bn ? a.i - b.i : an ? 1 : -1;
      const c = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "ko");
      return c * sort.dir || a.i - b.i;
    })
    .map((x) => x.r);
}

export function filterRows<T>(rows: T[], cols: ColDef<T>[], text: string): T[] {
  const t = text.trim().toLowerCase();
  if (!t) return rows;
  const terms = t.split(/\s+/);
  return rows.filter((r) => {
    const hay = cols.map((c) => String(c.value(r) ?? "")).join(" ").toLowerCase();
    return terms.every((x) => hay.includes(x));
  });
}

/** 고정 열을 왼쪽으로 모으고 sticky left 오프셋을 계산 */
export function orderAndOffsets<C extends { key: string; width?: number }>(cols: C[], prefs: TablePrefs, lead = 0): { ordered: C[]; left: Record<string, number> } {
  const pinned = cols.filter((c) => prefs.pinned.includes(c.key));
  const rest = cols.filter((c) => !prefs.pinned.includes(c.key));
  const left: Record<string, number> = {};
  let x = lead;
  for (const c of pinned) { left[c.key] = x; x += prefs.widths[c.key] ?? c.width ?? 120; }
  return { ordered: [...pinned, ...rest], left };
}

export function nextSort(cur: TablePrefs["sort"], key: string): TablePrefs["sort"] {
  if (!cur || cur.key !== key) return { key, dir: 1 };
  if (cur.dir === 1) return { key, dir: -1 };
  return null;
}

export function tableCsv<T>(rows: T[], cols: ColDef<T>[]): string {
  return toCsv([cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => c.value(r)))]);
}

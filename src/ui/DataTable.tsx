import { useMemo, useRef, useState, type ReactNode } from "react";
import { defaultPrefs, filterRows, nextSort, orderAndOffsets, sortRows, tableCsv, type ColDef } from "../core/table";
import type { TablePrefs } from "../core/types";
import { prefsKey } from "../core/users";
import { exportText } from "../platform";
import { Empty, Seg } from "./components";
import { useApp } from "./state";

export interface Col<T> extends ColDef<T> {
  render?: (r: T) => ReactNode;
  className?: string;
}

interface Props<T> {
  id: string;
  cols: Col<T>[];
  rows: T[];
  rowKey: (r: T) => string;
  selected?: string | null;
  onSelect?: (r: T) => void;
  onOpen?: (r: T) => void;
  renderDetail?: (r: T) => ReactNode;
  renderCard?: (r: T) => ReactNode;
  toolbar?: ReactNode;
  exportName?: string;
  compare?: boolean;
  empty?: ReactNode;
  views?: boolean;
  filterPlaceholder?: string;
  maxHeight?: string;
}

/** 공용 표: 열 너비 조정·고정·정렬(저장), 필터, 표/분할/카드 보기, 비교, CSV 내보내기, 키보드 이동 */
export function DataTable<T>(p: Props<T>) {
  const { db, update, toast, user } = useApp();
  // 표 설정은 사용자별로 저장(이전 공용 설정은 기본값으로 이어받음)
  const pk = prefsKey(user.id, p.id);
  const prefs: TablePrefs = { ...defaultPrefs(), ...(db.ui[p.id] ?? {}), ...(db.ui[pk] ?? {}) };
  const setPrefs = (patch: Partial<TablePrefs>) => update((d) => { d.ui[pk] = { ...defaultPrefs(), ...(d.ui[p.id] ?? {}), ...(d.ui[pk] ?? {}), ...patch }; }, { history: false });
  const [filter, setFilter] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => sortRows(filterRows(p.rows, p.cols, filter), p.cols, prefs.sort), [p.rows, p.cols, filter, prefs.sort]);
  const lead = p.compare ? 30 : 0;
  const { ordered, left } = orderAndOffsets(p.cols, prefs, lead);
  const width = (c: Col<T>) => prefs.widths[c.key] ?? c.width ?? 120;
  const selRow = rows.find((r) => p.rowKey(r) === p.selected) ?? null;
  const view = p.views === false ? "table" : prefs.view;

  const startResize = (e: React.PointerEvent, c: Col<T>) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = width(c);
    const th = (e.target as HTMLElement).closest("th") as HTMLElement;
    const move = (ev: PointerEvent) => { th.style.width = `${Math.max(48, w0 + ev.clientX - x0)}px`; };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      setPrefs({ widths: { ...prefs.widths, [c.key]: Math.max(48, Math.round(w0 + ev.clientX - x0)) } });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA" || (e.target as HTMLElement).tagName === "SELECT") return;
    if (!rows.length) return;
    const i = rows.findIndex((r) => p.rowKey(r) === p.selected);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const j = e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
      p.onSelect?.(rows[j]);
      wrap.current?.querySelector(`[data-k="${CSS.escape(p.rowKey(rows[j]))}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && i >= 0) { e.preventDefault(); p.onOpen?.(rows[i]); }
    else if (e.key === " " && p.compare && i >= 0) { e.preventDefault(); toggle(p.rowKey(rows[i])); }
  };
  const toggle = (k: string) => setChecked((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));

  const doExport = async () => {
    const name = `${p.exportName ?? p.id}_${new Date().toISOString().slice(0, 10)}.csv`;
    try { toast(`내보냄 — ${await exportText(name, tableCsv(rows, p.cols))}`); } catch (e) { toast(`내보내기 실패: ${(e as Error).message}`, true); }
  };

  const table = (
    <div className="dt-wrap" ref={wrap} tabIndex={0} onKeyDown={onKey} role="grid" aria-rowcount={rows.length} style={{ maxHeight: p.maxHeight }} aria-label={p.exportName ?? p.id}>
      {rows.length === 0 ? (p.empty ?? <Empty title={filter ? "필터와 일치하는 행이 없습니다" : "자료가 없습니다"}>{filter && "필터 문구를 지우거나 바꿔 보십시오."}</Empty>) : (
        <table className="dt" style={{ width: lead + ordered.reduce((a, c) => a + width(c), 0) }}>
          <colgroup>{p.compare && <col style={{ width: 30 }} />}{ordered.map((c) => <col key={c.key} style={{ width: width(c) }} />)}</colgroup>
          <thead>
            <tr>
              {p.compare && <th className="chk pinned" style={{ left: 0 }}><span className="sr" aria-label="비교 선택" /></th>}
              {ordered.map((c) => {
                const pinned = prefs.pinned.includes(c.key);
                const sorted = prefs.sort?.key === c.key ? prefs.sort.dir : 0;
                return (
                  <th key={c.key} className={`${c.num ? "num" : ""} ${pinned ? "pinned" : ""}`} style={{ width: width(c), left: pinned ? left[c.key] : undefined }} aria-sort={sorted === 1 ? "ascending" : sorted === -1 ? "descending" : "none"}>
                    <div className="th">
                      <button className="lbl" onClick={() => setPrefs({ sort: nextSort(prefs.sort, c.key) })} title="정렬">{c.label}{sorted === 1 ? " ▲" : sorted === -1 ? " ▼" : ""}</button>
                      <button className={`pin ${pinned ? "on" : ""}`} onClick={() => setPrefs({ pinned: pinned ? prefs.pinned.filter((k) => k !== c.key) : [...prefs.pinned, c.key] })} aria-label={`${c.label} 열 ${pinned ? "고정 해제" : "고정"}`} title={pinned ? "고정 해제" : "열 고정"}><PinIcon /></button>
                    </div>
                    <span className="rz" onPointerDown={(e) => startResize(e, c)} role="separator" aria-label={`${c.label} 너비 조정`} />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const k = p.rowKey(r);
              return (
                <tr key={k} data-k={k} className={k === p.selected ? "sel" : ""} onClick={() => p.onSelect?.(r)} onDoubleClick={() => p.onOpen?.(r)} aria-selected={k === p.selected}>
                  {p.compare && <td className="chk pinned" style={{ left: 0 }}><input type="checkbox" checked={checked.includes(k)} onChange={() => toggle(k)} onClick={(e) => e.stopPropagation()} aria-label="비교에 추가" /></td>}
                  {ordered.map((c) => (
                    <td key={c.key} className={`${c.num ? "num" : ""} ${c.className ?? ""} ${prefs.pinned.includes(c.key) ? "pinned" : ""}`} style={prefs.pinned.includes(c.key) ? { left: left[c.key] } : undefined} title={typeof c.value(r) === "string" ? String(c.value(r)) : undefined}>
                      {c.render ? c.render(r) : String(c.value(r) ?? "")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );

  const compareRows = p.rows.filter((r) => checked.includes(p.rowKey(r)));

  return (
    <div className="section" style={p.maxHeight ? { flexShrink: 0 } : { flex: 1, minHeight: 0 }}>
      <div className="toolbar">
        <input className="in" style={{ width: 220 }} placeholder={p.filterPlaceholder ?? "표 안에서 거르기"} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="표 필터" />
        {p.toolbar}
        <span className="grow" />
        <span className="muted small">{rows.length.toLocaleString("ko-KR")}행</span>
        {p.compare && <button className="btn" disabled={compareRows.length < 2} onClick={() => setShowCompare((v) => !v)} title="체크한 행을 나란히 비교">비교 {checked.length ? `(${checked.length})` : ""}</button>}
        {p.views !== false && (
          <Seg label="보기 방식" value={view} onChange={(v) => setPrefs({ view: v })} options={[{ v: "table", l: "표" }, { v: "split", l: "분할" }, ...(p.renderCard ? [{ v: "card" as const, l: "카드" }] : [])]} />
        )}
        <button className="btn" onClick={doExport} title="보이는 행을 CSV로 저장">내보내기</button>
      </div>
      {showCompare && compareRows.length >= 2 && (
        <div className="dt-wrap" style={{ maxHeight: 280 }}>
          <table className="dt" style={{ width: 160 + compareRows.length * 200 }}>
            <thead><tr><th style={{ width: 160 }}>항목</th>{compareRows.map((r) => <th key={p.rowKey(r)} style={{ width: 200 }}>{String(p.cols[1]?.value(r) ?? p.rowKey(r))}</th>)}</tr></thead>
            <tbody>{p.cols.map((c) => <tr key={c.key}><td>{c.label}</td>{compareRows.map((r) => <td key={p.rowKey(r)} className={c.num ? "num" : ""}>{c.render ? c.render(r) : String(c.value(r) ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {view === "table" && table}
      {view === "split" && (
        <div className="split">
          {table}
          <div className="panel" aria-live="polite">{selRow && p.renderDetail ? p.renderDetail(selRow) : <Empty title="행을 선택하십시오">위·아래 화살표로 이동, Enter로 열기</Empty>}</div>
        </div>
      )}
      {view === "card" && p.renderCard && (
        <div className="cards" tabIndex={0} onKeyDown={onKey} role="list">
          {rows.map((r) => (
            <div key={p.rowKey(r)} role="listitem" tabIndex={-1} className={`card ${p.rowKey(r) === p.selected ? "sel" : ""}`} onClick={() => p.onSelect?.(r)} onDoubleClick={() => p.onOpen?.(r)}>{p.renderCard!(r)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function PinIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M10.5 1.5 14.5 5.5 12.6 6.1 9.9 8.8 10.3 12.2 8.9 13.6 6.1 10.8 2.6 14.3 1.7 13.4 5.2 9.9 2.4 7.1 3.8 5.7 7.2 6.1 9.9 3.4Z" fill="currentColor" />
    </svg>
  );
}

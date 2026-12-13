import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtWon, parseAmount } from "../core/money";
import type { Verdict } from "../core/types";
import { GLOSSARY } from "./glossary";
import { useApp } from "./state";

/** 용어 도움말: 점선 밑줄, 마우스 올림/포커스 시 설명 */
export function Term({ k, children }: { k: string; children?: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const text = GLOSSARY[k];
  if (!text) return <>{children ?? k}</>;
  const show = (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ x: Math.min(r.left, window.innerWidth - 340), y: r.bottom + 6 });
  };
  return (
    <span className="term" tabIndex={0} aria-label={`${k}: ${text}`} onMouseEnter={show} onFocus={show} onMouseLeave={() => setPos(null)} onBlur={() => setPos(null)}>
      {children ?? k}
      {pos && <span className="tip" role="tooltip" style={{ left: pos.x, top: pos.y }}>{text}</span>}
    </span>
  );
}

export function V({ v }: { v: Verdict | null | undefined }) {
  if (!v) return <span className="v none">-</span>;
  return <span className={`v ${v === "충족" ? "ok" : v === "불충족" ? "bad" : "warn"}`}>{v}</span>;
}

export function Won({ n, unknown = "미확인", signed }: { n: number | null | undefined; unknown?: string; signed?: boolean }) {
  if (n === null || n === undefined) return <span className="unknown">{unknown}</span>;
  return <span className={signed ? (n < 0 ? "neg" : "pos") : undefined}>{signed && n > 0 ? "+" : ""}{fmtWon(n)}</span>;
}

/** 금액·수량 입력. 빈 값 = 미확인(null), 음수·문자는 거부하고 이전 값 유지 */
export function NumInput({ value, onChange, placeholder = "미확인", className = "", ariaLabel, allowNull = true, step, quiet }: {
  value: number | null; onChange: (v: number | null) => void; placeholder?: string; className?: string; ariaLabel: string; allowNull?: boolean; step?: string; /** 빈 값이 정상인 칸(경고색 없음) */ quiet?: boolean;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const [err, setErr] = useState<string | null>(null);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value === null ? "" : fmtInput(value)); }, [value]);
  return (
    <input
      className={`num ${className} ${value === null && !quiet ? "blank" : ""} ${err ? "err" : ""}`}
      value={text}
      placeholder={placeholder}
      inputMode="decimal"
      aria-label={ariaLabel}
      aria-invalid={!!err}
      title={err ?? undefined}
      data-step={step}
      onFocus={(e) => {
        focused.current = true;
        const raw = value === null ? "" : String(value);
        const el = e.currentTarget;
        el.value = raw;
        setText(raw);
        requestAnimationFrame(() => { if (document.activeElement === el) el.select(); });
      }}
      onChange={(e) => {
        setText(e.target.value);
        const r = parseAmount(e.target.value);
        if (!r.ok) { setErr(r.error); return; }
        if (r.value === null && !allowNull) { setErr("값 필요"); return; }
        setErr(null);
        onChange(r.value);
      }}
      onBlur={() => { focused.current = false; setErr(null); setText(value === null ? "" : fmtInput(value)); }}
    />
  );
}
const fmtInput = (v: number) => (Number.isInteger(v) ? v.toLocaleString("ko-KR") : String(v));

export function Next({ children }: { children: ReactNode }) {
  return <div className="next" role="note"><b>다음 행동</b><span>{children}</span></div>;
}

export function Dialog({ open, title, onClose, children, foot, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} style={wide ? { width: "min(1080px, 94vw)" } : undefined} aria-label={title}>
      {open && (
        <>
          <div className="dlg-head"><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label="닫기">닫기</button></div>
          <div className="dlg-body">{children}</div>
          {foot && <div className="dlg-foot">{foot}</div>}
        </>
      )}
    </dialog>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.v} aria-pressed={value === o.v} onClick={() => onChange(o.v)}>{o.l}</button>)}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children}{action && <div style={{ marginTop: 10 }}>{action}</div>}</div>;
}

export const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);

export function dday(closeAt: string | null | undefined, today: string): { text: string; n: number | null } {
  if (!closeAt) return { text: "미확인", n: null };
  const n = Math.round((Date.parse(closeAt.slice(0, 10)) - Date.parse(today)) / 86400000);
  return { text: n < 0 ? "마감" : n === 0 ? "오늘" : `D-${n}`, n };
}

export const StarIcon = ({ on }: { on: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6l1.9 4 4.3.5-3.2 3 .9 4.3L8 11.3 4.1 13.4 5 9.1 1.8 6.1l4.3-.5z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>
);

/** 행 삭제 버튼: 삭제 후 되돌리기 안내 토스트(되돌리기는 Ctrl+Z / 상단 버튼) */
export function DelBtn({ label, onDelete }: { label: string; onDelete: () => void }) {
  const { toast } = useApp();
  return <button className="btn ghost sm" aria-label={`${label} 삭제`} onClick={() => { onDelete(); toast(`${label} 삭제됨 — Ctrl+Z 또는 상단 '되돌리기'로 복구`); }}>삭제</button>;
}

/** 경로 표시(빵부스러기). 마지막 항목은 현재 위치 */
export function Crumbs({ items }: { items: { label: string; onClick?: () => void }[] }) {
  return (
    <nav className="crumbs" aria-label="현재 위치">
      {items.map((it, i) => (
        <span key={i}>
          {i > 0 && <span className="sep" aria-hidden="true">/</span>}
          {it.onClick ? <button className="crumb" onClick={it.onClick}>{it.label}</button> : <span aria-current={i === items.length - 1 ? "page" : undefined}>{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

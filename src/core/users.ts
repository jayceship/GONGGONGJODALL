/** 사용자별 설정(표·단축키)과 변경이력 */
import type { Db } from "./types";

export const ACTIONS = {
  "nav.notices": "공고", "nav.projects": "원가 검토", "nav.pipeline": "진행 관리", "nav.sourcing": "소싱",
  "nav.analysis": "개찰 분석", "nav.integrations": "연동·수집", "nav.settings": "설정", "nav.help": "도움말",
  search: "자유검색으로 이동", undo: "되돌리기", redo: "다시 적용", newWindow: "새 창 열기", filters: "상세 필터 열기",
} as const;
export type ActionKey = keyof typeof ACTIONS;
export type Shortcuts = Record<ActionKey, string>;

export const DEFAULT_SHORTCUTS: Shortcuts = {
  "nav.notices": "Alt+1", "nav.projects": "Alt+2", "nav.pipeline": "Alt+3", "nav.sourcing": "Alt+4",
  "nav.analysis": "Alt+5", "nav.integrations": "Alt+6", "nav.settings": "Alt+7", "nav.help": "Alt+8",
  search: "/", undo: "Ctrl+Z", redo: "Ctrl+Y", newWindow: "Ctrl+Shift+N", filters: "Ctrl+Shift+F",
};

export interface User { id: string; name: string; shortcuts: Shortcuts }
export interface ChangeEntry { at: string; user: string; summary: string[] }

export function comboOf(e: { key: string; altKey: boolean; ctrlKey: boolean; shiftKey: boolean; metaKey: boolean }): string {
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey && e.key.length > 1 || (e.shiftKey && /[A-Z]/i.test(e.key)) ? "Shift" : "", k].filter(Boolean).join("+");
}

export const actionFor = (s: Shortcuts, combo: string): ActionKey | null =>
  (Object.keys(s) as ActionKey[]).find((a) => s[a] && s[a].toUpperCase() === combo.toUpperCase()) ?? null;

export function shortcutConflicts(s: Shortcuts): { combo: string; actions: ActionKey[] }[] {
  const by = new Map<string, ActionKey[]>();
  for (const a of Object.keys(s) as ActionKey[]) { const c = s[a]?.toUpperCase(); if (!c) continue; by.set(c, [...(by.get(c) ?? []), a]); }
  return [...by.entries()].filter(([, v]) => v.length > 1).map(([, v]) => ({ combo: s[v[0]], actions: v }));
}

export const prefsKey = (user: string, table: string) => `${user}/${table}`;

type Named = { id: string } & Record<string, unknown>;
const COLLECTIONS: [keyof Db, string, (x: Named) => string][] = [
  ["notices", "공고", (x) => String(x.title ?? x.id)],
  ["projects", "프로젝트", (x) => String(x.title ?? x.id)],
  ["suppliers", "공급처", (x) => String(x.name ?? x.id)],
  ["offers", "제안", (x) => String(x.model ?? x.id)],
  ["quotes", "견적 요청", (x) => String(x.supplierName ?? x.id)],
  ["searches", "저장 검색", (x) => String(x.name ?? x.id)],
];

/** 두 DB 사이의 사용자 의미 있는 변경 요약. 표 보기 설정·자동 기록(알림·수집 로그)은 제외, 비밀값은 값 없이 항목명만. */
export function diffSummary(a: Db, b: Db): string[] {
  const out: string[] = [];
  for (const [key, label, name] of COLLECTIONS) {
    const A = (a[key] as unknown as Named[]) ?? [], B = (b[key] as unknown as Named[]) ?? [];
    if (A === B) continue;
    const am = new Map(A.map((x) => [x.id, x])), bm = new Map(B.map((x) => [x.id, x]));
    for (const x of B) {
      const old = am.get(x.id);
      if (!old) out.push(`${label} 추가: ${name(x)}`);
      else if (old !== x && JSON.stringify(old) !== JSON.stringify(x)) out.push(`${label} 수정: ${name(x)}`);
    }
    for (const x of A) if (!bm.has(x.id)) out.push(`${label} 삭제: ${name(x)}`);
  }
  if (a.company !== b.company && JSON.stringify(a.company) !== JSON.stringify(b.company)) out.push("회사 정보 수정");
  if (a.bidResults.length !== b.bidResults.length) out.push(`개찰결과 ${b.bidResults.length - a.bidResults.length > 0 ? "추가" : "삭제"}: ${Math.abs(b.bidResults.length - a.bidResults.length)}건`);
  if (a.settings.g2bKey !== b.settings.g2bKey) out.push("설정 변경: 나라장터 서비스키");
  const sa = { ...a.settings, g2bKey: "", lastPollAt: null, lastPollResult: null }, sb = { ...b.settings, g2bKey: "", lastPollAt: null, lastPollResult: null };
  if (JSON.stringify(sa) !== JSON.stringify(sb)) out.push("설정 변경: 수집");
  if (JSON.stringify(a.users) !== JSON.stringify(b.users)) out.push("사용자·단축키 변경");
  return out;
}

const MERGE_MS = 10_000;
export const LOG_MAX = 1000;
/** 최신이 앞. 같은 사용자의 같은 요약이 10초 안에 이어지면 합친다. */
export function appendChange(log: ChangeEntry[], e: ChangeEntry): ChangeEntry[] {
  if (!e.summary.length) return log;
  const last = log[0];
  if (last && last.user === e.user && JSON.stringify(last.summary) === JSON.stringify(e.summary) && Date.parse(e.at) - Date.parse(last.at) <= MERGE_MS) {
    return [{ ...last, at: e.at }, ...log.slice(1)];
  }
  return [e, ...log].slice(0, LOG_MAX);
}

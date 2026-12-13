import { applyQuery, parseQuery } from "./nlp";
import { newPipeline } from "./pipeline";
import type { AlertItem, Db, Notice, SavedSearch } from "./types";
import { applyFilters, deriveFacts, emptyFilter } from "./filters";

/** 저장 검색(자연어 + 상세 필터)에 맞는 공고 */
/** ISO 시각 → 로컬(한국) "YYYY-MM-DDTHH:mm" (마감 시각 비교용) */
export function localMinute(iso: string): string {
  const d = new Date(iso); const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function matchSaved(db: Db, s: SavedSearch, today: string, now?: string): Notice[] {
  const byQuery = s.query.trim() ? applyQuery(db.notices, parseQuery(s.query), today) : db.notices;
  if (!s.filter) return byQuery;
  const ctx = { company: db.company, today, now, bidResults: db.bidResults, projects: db.projects, db };
  return applyFilters(byQuery.map((n) => deriveFacts(n, ctx)), { ...emptyFilter(), ...s.filter }, db.company).map((x) => x.notice);
}

/** 저장 검색을 실행해 신규 일치 공고 알림을 만들고, 자동 소싱 검색은 물품 공고에 소싱 프로젝트를 만든다. 불변 갱신. */
export function runSavedSearches(input: Db, today: string, nowIso: string): { db: Db; alerts: AlertItem[] } {
  const db: Db = structuredClone(input);
  const alerts: AlertItem[] = [];
  for (const s of db.searches) {
    const hits = matchSaved(db, s, today, localMinute(nowIso));
    const fresh = hits.filter((n) => !s.lastSeen.includes(n.id));
    for (const n of fresh) {
      if (s.alert) alerts.push({ id: `A-${s.id}-${n.id}-${nowIso}`, at: nowIso, searchId: s.id, noticeId: n.id, text: `[${s.name}] 신규 공고: ${n.title}`, read: false });
      if (s.autoSource && n.kind === "물품" && n.items?.length && !db.projects.some((p) => p.noticeId === n.id)) {
        db.projects.push({
          id: `P-auto-${n.id}`, noticeId: n.id, kind: "물품", title: n.title,
          goods: { items: structuredClone(n.items), strategy: "total-min", asOf: null, bidAmount: null },
          reviewed: null, pipeline: newPipeline(), createdAt: nowIso, updatedAt: nowIso,
        });
        alerts.push({ id: `A-auto-${n.id}-${nowIso}`, at: nowIso, searchId: s.id, noticeId: n.id, text: `[${s.name}] 자동 소싱: ${n.title} — 구매안 계산 완료, 검토 필요`, read: false });
      }
    }
    s.lastSeen = [...new Set([...s.lastSeen, ...hits.map((n) => n.id)])];
  }
  db.alerts = [...alerts, ...db.alerts].slice(0, 300);
  return { db, alerts };
}

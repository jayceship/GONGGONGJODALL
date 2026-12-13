import { fetchG2b, splitRange, redactKey } from "../adapters/g2b";
import { runSavedSearches } from "../core/searches";
import type { Db, Kind, Notice } from "../core/types";
import { httpFetch } from "../platform";

const ADAPTER_ID: Record<Kind, string> = { 공사: "g2b-cnstwk", 용역: "g2b-servc", 물품: "g2b-thng" };

/** 공고를 id 기준으로 병합(기존 관심·메모 유지) */
export function mergeNotices(db: Db, incoming: Notice[]): number {
  let added = 0;
  for (const n of incoming) {
    const i = db.notices.findIndex((x) => x.id === n.id);
    if (i < 0) { db.notices.unshift(n); added++; }
    else db.notices[i] = { ...n, starred: db.notices[i].starred, memo: db.notices[i].memo };
  }
  return added;
}

/** 나라장터 수집 1회 + 저장 검색 실행. 결과를 Db 변경 함수로 돌려준다(네트워크는 밖에서 끝냄). */
export async function collectOnce(db: Db, kinds: Kind[], days: number, today: string): Promise<{ apply: (d: Db) => void; summary: string; ok: boolean }> {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const logs: Db["adapterLog"] = [];
  const got: Notice[] = [];
  let ok = true;
  const ranges = splitRange(from, to);
  let stop = false;
  for (const kind of kinds) {
    if (stop) break;
    for (const rg of ranges) {
      const r = await fetchG2b({ key: db.settings.g2bKey, kind, from: rg.from, to: rg.to }, httpFetch);
      const at = new Date().toISOString();
      const span = ranges.length > 1 ? ` ${rg.from.toISOString().slice(5, 10)}~${rg.to.toISOString().slice(5, 10)}` : "";
      if (r.ok) {
        got.push(...r.notices);
        if (r.partial) ok = false;
        logs.push({ at, adapter: ADAPTER_ID[kind], ok: !r.partial, message: r.partial ? `${kind}${span} 부분 수집: 전체 ${r.total}건 중 ${r.notices.length}건만 받음(미수집 ${r.total - r.notices.length}건)` : `${kind}${span} ${r.notices.length}건 수신 (전체 ${r.total})` });
      } else { ok = false; logs.push({ at, adapter: ADAPTER_ID[kind], ok: false, message: `${kind}${span} 실패 [${r.kind}${r.code ? " " + r.code : ""}] ${r.message}` }); if (r.kind === "nokey" || r.kind === "auth") { stop = true; break; } }
    }
  }
  const nowIso = new Date().toISOString();
  let added = 0, alerts = 0;
  const apply = (d: Db) => {
    added = mergeNotices(d, got);
    // 기록에 서비스키가 남지 않게 한 번 더 지운다(어댑터가 놓친 경우 대비)
    d.adapterLog = [...logs.map((l) => ({ ...l, message: redactKey(l.message, db.settings.g2bKey) })), ...d.adapterLog].slice(0, 200);
    const s = runSavedSearches(d, today, nowIso);
    alerts = s.alerts.length;
    Object.assign(d, { notices: s.db.notices, projects: s.db.projects, searches: s.db.searches, alerts: s.db.alerts });
    d.settings.lastPollAt = nowIso;
    d.settings.lastPollResult = logs.map((l) => l.message).join(" / ");
  };
  // 요약은 apply 후에 확정되므로 수신 건수로 먼저 만든다
  const summary = ok ? `나라장터 수집 완료: ${got.length}건 수신` : logs.filter((l) => !l.ok).map((l) => l.message)[0] ?? "수집 실패";
  void added; void alerts;
  return { apply, summary, ok };
}

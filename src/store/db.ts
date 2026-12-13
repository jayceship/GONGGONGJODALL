import type { Db, Mode } from "../core/types";
import { DEFAULT_SHORTCUTS } from "../core/users";

export const SCHEMA = 1;

export function emptyDb(mode: Mode): Db {
  return {
    schema: 1,
    mode,
    createdAt: new Date().toISOString(),
    company: { name: "", region: "", licenses: [], performance: [], jvPartners: [] },
    notices: [],
    projects: [],
    suppliers: [],
    offers: [],
    quotes: [],
    searches: [],
    alerts: [],
    bidResults: [],
    settings: { g2bKey: "", pollMinutes: 30, pollEnabled: false, pollKinds: ["공사", "용역", "물품"], lastPollAt: null, lastPollResult: null },
    ui: {},
    adapterLog: [],
    users: [{ id: "u1", name: "기본 사용자", shortcuts: { ...DEFAULT_SHORTCUTS } }],
    currentUser: "u1",
    changeLog: [],
  };
}

/** 구버전·누락 필드를 채운다. 알 수 없는 상위 스키마는 거부. */
export function migrate(raw: unknown): Db {
  if (!raw || typeof raw !== "object") throw new Error("DB 형식 아님");
  const d = raw as Partial<Db>;
  if (d.schema !== undefined && d.schema > SCHEMA) throw new Error(`이 버전보다 새로운 DB(schema ${d.schema})`);
  const base = emptyDb(d.mode === "live" ? "live" : "demo");
  return { ...base, ...d, settings: { ...base.settings, ...(d.settings ?? {}) }, ui: d.ui ?? {}, schema: 1,
    users: (d.users?.length ? d.users : base.users).map((u) => ({ ...u, shortcuts: { ...DEFAULT_SHORTCUTS, ...u.shortcuts } })),
    currentUser: d.users?.some((u) => u.id === d.currentUser) ? d.currentUser! : (d.users?.[0]?.id ?? base.currentUser),
    changeLog: d.changeLog ?? [] } as Db;
}

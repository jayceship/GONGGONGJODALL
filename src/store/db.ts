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

/** 이 버전보다 새로운 DB(상위 버전에서 저장한 파일). 손상과 달리 복구·덮어쓰기 하지 않는다 */
export class SchemaNewerError extends Error {}

/** 본 DB 파일로 쓸 수 있는 정상 DB 문자열인지(백업 보관 조건). JSON 파싱 + 구조 + 모드 일치 */
export function isValidDbText(text: string | null | undefined, mode: Mode): boolean {
  if (!text) return false;
  try { migrate(JSON.parse(text), mode); return true; } catch { return false; }
}

/** 구버전·누락 필드를 채운다. 알 수 없는 상위 스키마는 거부. */
export function migrate(raw: unknown, expectMode?: Mode): Db {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("DB 형식 아님");
  const d = raw as Partial<Db>;
  if (typeof d.schema === "number" && d.schema > SCHEMA) throw new SchemaNewerError(`이 버전보다 새로운 DB(schema ${d.schema}) — 최신 BIDORA 로 여십시오`);
  // 형식만 JSON인 빈 객체·잘린 파일을 정상 DB로 바꾸지 않는다
  if (d.mode !== "demo" && d.mode !== "live") throw new Error("DB 모드 정보 없음");
  if (expectMode && d.mode !== expectMode) throw new Error(`파일은 ${expectMode} DB인데 내용은 ${d.mode} DB`);
  for (const k of ["notices", "projects", "suppliers", "offers"] as const) if (!Array.isArray(d[k])) throw new Error(`DB 필수 항목 없음: ${k}`);
  if (!d.company || typeof d.company !== "object") throw new Error("DB 필수 항목 없음: company");
  const base = emptyDb(d.mode === "live" ? "live" : "demo");
  // v1.1 의 기업 구분 없는 참석 등록 → 등록 회사 이름으로 옮긴다
  const ownKey = (d.company?.name ?? "").trim() || "(우리 회사)";
  const notices = (d.notices ?? []).map((n) => (n.briefingAttended === undefined ? n : (({ briefingAttended, ...rest }) => ({ ...rest, briefingAttendance: { ...(n.briefingAttendance ?? {}), [ownKey]: briefingAttended! } }))(n)));
  return { ...base, ...d, notices, settings: { ...base.settings, ...(d.settings ?? {}) }, ui: d.ui ?? {}, schema: 1,
    users: (d.users?.length ? d.users : base.users).map((u) => ({ ...u, shortcuts: { ...DEFAULT_SHORTCUTS, ...u.shortcuts } })),
    currentUser: d.users?.some((u) => u.id === d.currentUser) ? d.currentUser! : (d.users?.[0]?.id ?? base.currentUser),
    changeLog: d.changeLog ?? [] } as Db;
}

/** 수동 백업·지원용 내보내기: 서비스키 등 비밀값을 지운 사본 */
export function backupText(db: Db): string {
  const c = structuredClone(db);
  c.settings = { ...c.settings, g2bKey: "" };
  return JSON.stringify(c, null, 1);
}

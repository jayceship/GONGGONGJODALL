import type { Db, Mode } from "../core/types";
import { emptyDb, isValidDbText, migrate, SchemaNewerError } from "./db";
import { demoDb } from "./seed";

/**
 * 저장 백엔드 계약. 데스크톱(Rust db_write / db_quarantine), 브라우저(localStorage), 테스트(메모리)가 모두 같은 규칙을 지킨다.
 * - write: 원자적 쓰기. 내용이 JSON 이 아니면 거부한다. 본 DB 파일(bidora-<mode>.json)이면
 *   직전 본이 '정상 DB'(JSON + 구조 + 모드 일치)일 때만 .bak 으로 보관한다. 손상본은 .bak 을 덮지 않는다.
 * - quarantine: 파일을 바이트 그대로 겹치지 않는 새 이름으로 복사하고 그 이름을 돌려준다(손상본 보존용, 내용 검사 없음).
 */
export interface Backend {
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  quarantine(name: string, mode: Mode): Promise<string>;
  location(): string;
}

export const fileName = (mode: Mode) => `bidora-${mode}.json`;
/** 서비스키 등 비밀값 전용 파일. DB·.bak·수동 백업과 분리한다 */
export const SECRETS_FILE = "bidora-secrets.json";

export const isJson = (t: string | null | undefined) => { if (!t) return false; try { JSON.parse(t); return true; } catch { return false; } };
const mainMode = (name: string): Mode | null => (name === "bidora-demo.json" ? "demo" : name === "bidora-live.json" ? "live" : null);

let qSeq = 0;
/** 손상본 보존 이름: 밀리초 시각 + 순번. 이미 있으면 순번을 올린다(덮어쓰지 않음) */
function quarantineName(mode: Mode, exists: (n: string) => boolean): string {
  const ms = Date.now();
  for (;;) { const n = `bidora-${mode}-corrupt-${ms}-${++qSeq}.json`; if (!exists(n)) return n; }
}

function rule(prev: string | null, name: string, text: string): { bak: boolean } {
  if (!isJson(text)) throw new Error("저장할 내용이 올바른 JSON 이 아닙니다");
  const m = mainMode(name);
  return { bak: !!m && isValidDbText(prev, m) };
}

export function memoryBackend(): Backend & { files: Record<string, string> } {
  const files: Record<string, string> = {};
  return {
    files,
    async read(n) { return files[n] ?? null; },
    async write(n, t) { const r = rule(files[n] ?? null, n, t); if (r.bak) files[n + ".bak"] = files[n]; files[n] = t; },
    async quarantine(n, mode) { const q = quarantineName(mode, (x) => x in files); files[q] = files[n] ?? ""; return q; },
    location: () => "메모리",
  };
}

export function localStorageBackend(): Backend {
  return {
    async read(n) { return localStorage.getItem(n); },
    async write(n, t) { const old = localStorage.getItem(n); const r = rule(old, n, t); if (r.bak) localStorage.setItem(n + ".bak", old!); localStorage.setItem(n, t); },
    async quarantine(n, mode) { const q = quarantineName(mode, (x) => localStorage.getItem(x) !== null); localStorage.setItem(q, localStorage.getItem(n) ?? ""); return q; },
    location: () => "브라우저 저장소(미리보기)",
  };
}

export class DbCorruptError extends Error {}
/** 상위 버전 DB: 파일을 건드리지 않고 멈춘다 */
export class DbNewerError extends Error {}

export function createStore(be: Backend) {
  const parse = (t: string, mode: Mode): Db => migrate(JSON.parse(t), mode);
  let recovered: { mode: Mode; reason: string; corruptCopy: string } | null = null;
  let savedKey: string | null = null;

  async function readKey(): Promise<string> {
    const t = await be.read(SECRETS_FILE);
    try { return t ? String(JSON.parse(t).g2bKey ?? "") : ""; } catch { return ""; }
  }
  async function writeKey(key: string) {
    if (key === savedKey) return;
    await be.write(SECRETS_FILE, JSON.stringify({ g2bKey: key }));
    savedKey = key;
  }
  /** DB 파일에는 서비스키를 쓰지 않는다(.bak·다른 창·지원용 사본에도 남지 않게) */
  const dbText = (db: Db) => JSON.stringify({ ...db, settings: { ...db.settings, g2bKey: "" } });
  async function withKey(db: Db): Promise<Db> {
    const key = await readKey();
    // 구버전 DB 안의 키는 비밀 파일로 옮긴다(다음 저장부터 DB 에서 빠짐)
    if (!key && db.settings.g2bKey) { await writeKey(db.settings.g2bKey); return db; }
    savedKey = key;
    return { ...db, settings: { ...db.settings, g2bKey: key } };
  }

  return {
    backend: be,
    /** 마지막 load 에서 백업으로 복구했다면 그 내용(화면 알림용), 읽으면 비움 */
    takeRecovery() { const r = recovered; recovered = null; return r; },
    async load(mode: Mode): Promise<Db> {
      const name = fileName(mode);
      const main = await be.read(name);
      if (main === null) {
        const db = mode === "demo" ? demoDb() : emptyDb("live");
        await be.write(name, dbText(db));
        return withKey(db);
      }
      let why = "";
      let parsed: Db | null = null;
      try { parsed = parse(main, mode); } catch (e) {
        if (e instanceof SchemaNewerError) throw new DbNewerError(`${name}: ${e.message}. 파일을 그대로 두고 멈춥니다.`);
        why = (e as Error).message;
      }
      if (parsed) return withKey(parsed);
      const bak = await be.read(name + ".bak");
      if (bak !== null) {
        let restored: Db | null = null;
        try { restored = parse(bak, mode); } catch (e) { if (e instanceof SchemaNewerError) throw new DbNewerError(`${name}.bak: ${e.message}`); }
        if (restored) {
          // 1) 손상본을 바이트 그대로 별도 이름으로 보존(내용 검사 없는 복사라 문법이 깨진 파일도 보존됨)
          const corruptCopy = await be.quarantine(name, mode);
          // 2) 정상 백업 내용을 본 파일로 되돌린다. 본 파일이 정상 DB 가 아니므로 .bak 은 바뀌지 않는다
          await be.write(name, bak);
          recovered = { mode, reason: why, corruptCopy };
          return withKey(restored);
        }
      }
      throw new DbCorruptError(`${name} 파일이 손상되었습니다(${why}; 백업도 읽을 수 없음). 파일을 보존한 채 중단합니다.`);
    },
    async save(mode: Mode, db: Db) {
      await writeKey(db.settings.g2bKey ?? "");
      await be.write(fileName(mode), dbText(db));
    },
    async resetDemo(): Promise<Db> {
      const db = demoDb();
      await be.write(fileName("demo"), dbText(db));
      return withKey(db);
    },
  };
}
export type Store = ReturnType<typeof createStore>;

import type { Db, Mode } from "../core/types";
import { emptyDb, migrate } from "./db";
import { demoDb } from "./seed";

/** 저장 백엔드. 쓰기 시 기존 본을 .bak 으로 보관한다(원자적 교체는 데스크톱 백엔드가 tmp→rename 으로 보장). */
export interface Backend {
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  location(): string;
}

export const fileName = (mode: Mode) => `bidora-${mode}.json`;

/** .bak 으로 옮겨도 되는 정상 본인지(JSON 파싱 가능) — 손상본이 정상 백업을 덮지 않게 */
export const isJson = (t: string | null | undefined) => { if (!t) return false; try { JSON.parse(t); return true; } catch { return false; } };

export function memoryBackend(): Backend & { files: Record<string, string> } {
  const files: Record<string, string> = {};
  return {
    files,
    async read(n) { return files[n] ?? null; },
    async write(n, t) { if (isJson(files[n]) && !n.endsWith(".bak")) files[n + ".bak"] = files[n]; files[n] = t; },
    location: () => "메모리",
  };
}

export function localStorageBackend(): Backend {
  return {
    async read(n) { return localStorage.getItem(n); },
    async write(n, t) { const old = localStorage.getItem(n); if (isJson(old)) localStorage.setItem(n + ".bak", old!); localStorage.setItem(n, t); },
    location: () => "브라우저 저장소(미리보기)",
  };
}

export class DbCorruptError extends Error {}

export function createStore(be: Backend) {
  const parse = (t: string, mode: Mode): Db => migrate(JSON.parse(t), mode);
  let recovered: { mode: Mode; reason: string; corruptCopy: string } | null = null;
  return {
    backend: be,
    /** 마지막 load 에서 백업으로 복구했다면 그 내용(화면 알림용), 읽으면 비움 */
    takeRecovery() { const r = recovered; recovered = null; return r; },
    async load(mode: Mode): Promise<Db> {
      const name = fileName(mode);
      const main = await be.read(name);
      if (main === null) {
        const db = mode === "demo" ? demoDb() : emptyDb("live");
        await be.write(name, JSON.stringify(db));
        return db;
      }
      let why = "";
      try { return parse(main, mode); } catch (e) { why = (e as Error).message; }
      const bak = await be.read(name + ".bak");
      if (bak !== null) {
        let restored: Db | null = null;
        try { restored = parse(bak, mode); } catch { /* 아래에서 오류 */ }
        if (restored) {
          // 손상본은 별도 이름으로 보존하고, 정상 백업 내용을 본 파일로 되돌린다(손상본이 .bak 을 덮지 않음)
          const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
          await be.write(`bidora-${mode}-corrupt-${stamp}.json`, main);
          await be.write(name, bak);
          recovered = { mode, reason: why, corruptCopy: `bidora-${mode}-corrupt-${stamp}.json` };
          return restored;
        }
      }
      throw new DbCorruptError(`${name} 파일이 손상되었습니다(${why}; 백업도 읽을 수 없음). 파일을 보존한 채 중단합니다.`);
    },
    async save(mode: Mode, db: Db) { await be.write(fileName(mode), JSON.stringify(db)); },
    async resetDemo(): Promise<Db> {
      const db = demoDb();
      await be.write(fileName("demo"), JSON.stringify(db));
      return db;
    },
  };
}
export type Store = ReturnType<typeof createStore>;

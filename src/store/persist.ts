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

export function memoryBackend(): Backend & { files: Record<string, string> } {
  const files: Record<string, string> = {};
  return {
    files,
    async read(n) { return files[n] ?? null; },
    async write(n, t) { if (files[n] !== undefined && !n.endsWith(".bak")) files[n + ".bak"] = files[n]; files[n] = t; },
    location: () => "메모리",
  };
}

export function localStorageBackend(): Backend {
  return {
    async read(n) { return localStorage.getItem(n); },
    async write(n, t) { const old = localStorage.getItem(n); if (old !== null) localStorage.setItem(n + ".bak", old); localStorage.setItem(n, t); },
    location: () => "브라우저 저장소(미리보기)",
  };
}

export class DbCorruptError extends Error {}

export function createStore(be: Backend) {
  const parse = (t: string): Db => migrate(JSON.parse(t));
  return {
    backend: be,
    async load(mode: Mode): Promise<Db> {
      const name = fileName(mode);
      const main = await be.read(name);
      if (main === null) {
        const db = mode === "demo" ? demoDb() : emptyDb("live");
        await be.write(name, JSON.stringify(db));
        return db;
      }
      try { return parse(main); } catch {
        const bak = await be.read(name + ".bak");
        if (bak !== null) {
          try { return parse(bak); } catch { /* 아래에서 오류 */ }
        }
        throw new DbCorruptError(`${name} 파일이 손상되었습니다(백업도 읽을 수 없음). 파일을 보존한 채 중단합니다.`);
      }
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

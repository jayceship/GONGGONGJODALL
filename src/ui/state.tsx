import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Db, Mode } from "../core/types";
import { History } from "../store/history";
import { createStore, type Store } from "../store/persist";
import { getBackend, isDesktop } from "../platform";
import { appendChange, diffSummary, type User } from "../core/users";

export type Page = "notices" | "notice" | "projects" | "project" | "sourcing" | "pipeline" | "analysis" | "integrations" | "settings" | "help";
export interface Route { page: Page; id?: string; tab?: string }

interface Ctx {
  db: Db;
  mode: Mode;
  today: string;
  route: Route;
  nav: (r: Route) => void;
  update: (fn: (d: Db) => void, opts?: { history?: boolean; label?: string }) => void;
  replaceDb: (db: Db) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  switchMode: (m: Mode) => Promise<void>;
  resetDemo: () => Promise<void>;
  toast: (msg: string, bad?: boolean) => void;
  savedAt: string | null;
  location: string;
  user: User;
  setUser: (id: string) => void;
  openWindow: (r: Route) => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("AppCtx");
  return c;
};

const MODE_KEY = "bidora-mode";
const USER_KEY = "bidora-user";
const WINDOW_ID = Math.random().toString(36).slice(2);
const channel: BroadcastChannel | null = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("bidora-db") : null;

/** 다중창: 주소의 #page/id 로 시작 화면을 정한다 */
function routeFromHash(): Route {
  const [page, id, tab] = decodeURIComponent(location.hash.replace(/^#/, "")).split("/");
  const pages: Page[] = ["notices", "notice", "projects", "project", "sourcing", "pipeline", "analysis", "integrations", "settings", "help"];
  return pages.includes(page as Page) ? { page: page as Page, id: id || undefined, tab: tab || undefined } : { page: "notices" };
}
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const nowStamp = () => new Date().toLocaleString("ko-KR", { hour12: false });

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [db, setDb] = useState<Db | null>(null);
  const [mode, setMode] = useState<Mode>((localStorage.getItem(MODE_KEY) as Mode) || "demo");
  const [fatal, setFatal] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(routeFromHash());
  const [userId, setUserId] = useState<string | null>(localStorage.getItem(USER_KEY));
  const userRef = useRef<string>("");
  const [toastMsg, setToast] = useState<{ msg: string; bad?: boolean } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [hv, setHv] = useState(0); // history 갱신 트리거
  const history = useRef(new History<Db>(60));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Db | null>(null);
  const today = localToday();

  useEffect(() => {
    (async () => {
      try {
        const s = createStore(await getBackend());
        setStore(s);
        setDb(await s.load(mode));
      } catch (e) { setFatal((e as Error).message); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = useCallback(async () => {
    if (!store || !pending.current) return;
    const d = pending.current;
    pending.current = null;
    try {
      await store.save(d.mode, d);
      setSavedAt(new Date().toLocaleTimeString("ko-KR", { hour12: false }));
      channel?.postMessage({ mode: d.mode, by: WINDOW_ID });
    }
    catch (e) { setToast({ msg: `저장 실패: ${(e as Error).message}`, bad: true }); }
  }, [store]);

  const scheduleSave = useCallback((d: Db) => {
    pending.current = d;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 250);
  }, [flush]);

  useEffect(() => {
    const h = () => { void flush(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [flush]);

  const update = useCallback<Ctx["update"]>((fn, opts) => {
    setDb((cur) => {
      if (!cur) return cur;
      const next = structuredClone(cur);
      fn(next);
      if (opts?.history !== false) {
        history.current.push(cur); setHv((v) => v + 1);
        next.changeLog = appendChange(next.changeLog, { at: new Date().toISOString(), user: userName(next, userRef.current), summary: diffSummary(cur, next) });
      }
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

  const replaceDb = useCallback((d: Db) => { setDb((cur) => { if (cur) history.current.push(cur); return d; }); setHv((v) => v + 1); scheduleSave(d); }, [scheduleSave]);

  const undo = useCallback(() => {
    setDb((cur) => {
      if (!cur) return cur;
      const prev = history.current.undo(cur);
      if (!prev) return cur;
      const out = { ...prev, changeLog: appendChange(cur.changeLog, { at: new Date().toISOString(), user: userName(cur, userRef.current), summary: diffSummary(cur, prev).map((x) => `되돌리기 — ${x}`) }) };
      scheduleSave(out);
      return out;
    });
    setHv((v) => v + 1);
  }, [scheduleSave]);
  const redo = useCallback(() => {
    setDb((cur) => {
      if (!cur) return cur;
      const nx = history.current.redo(cur);
      if (!nx) return cur;
      const out = { ...nx, changeLog: appendChange(cur.changeLog, { at: new Date().toISOString(), user: userName(cur, userRef.current), summary: diffSummary(cur, nx).map((x) => `다시 적용 — ${x}`) }) };
      scheduleSave(out);
      return out;
    });
    setHv((v) => v + 1);
  }, [scheduleSave]);

  const switchMode = useCallback(async (m: Mode) => {
    if (!store) return;
    await flush();
    try {
      const d = await store.load(m);
      history.current.clear();
      setMode(m); localStorage.setItem(MODE_KEY, m); setDb(d); setRoute({ page: "notices" }); setHv((v) => v + 1);
      setToast({ msg: m === "demo" ? "시연 모드로 전환 — 가상 데이터" : "실데이터 모드로 전환 — 별도 DB 파일 사용" });
    } catch (e) { setToast({ msg: (e as Error).message, bad: true }); }
  }, [store, flush]);

  const resetDemo = useCallback(async () => {
    if (!store) return;
    pending.current = null;
    const d = await store.resetDemo();
    history.current.clear();
    if (mode === "demo") { setDb(d); setRoute({ page: "notices" }); }
    setHv((v) => v + 1);
    setToast({ msg: "시연 데이터를 처음 상태로 되돌렸습니다. 실데이터는 그대로입니다." });
  }, [store, mode]);

  const toast = useCallback((msg: string, bad?: boolean) => setToast({ msg, bad }), []);

  // 다른 창에서 저장하면 같은 모드 DB를 다시 읽는다(마지막 저장 우선)
  useEffect(() => {
    if (!channel || !store) return;
    const h = async (e: MessageEvent) => {
      if (e.data?.by === WINDOW_ID || e.data?.mode !== mode || pending.current) return;
      try { const d = await store.load(mode); setDb(d); } catch { /* 손상 시 현재 화면 유지 */ }
    };
    channel.addEventListener("message", h);
    return () => channel.removeEventListener("message", h);
  }, [store, mode]);

  const user: User | null = db ? (db.users.find((u) => u.id === userId) ?? db.users.find((u) => u.id === db.currentUser) ?? db.users[0]) : null;
  userRef.current = user?.id ?? "";
  const setUser = useCallback((id: string) => {
    setUserId(id); localStorage.setItem(USER_KEY, id);
    update((d) => { d.currentUser = id; }, { history: false });
  }, [update]);
  const openWindow = useCallback((r: Route) => {
    const hash = [r.page, r.id ?? "", r.tab ?? ""].join("/").replace(/\/+$/, "");
    if (isDesktop) {
      void import("@tauri-apps/api/webviewWindow").then(({ WebviewWindow }) => {
        const w = new WebviewWindow(`w-${Date.now().toString(36)}`, { url: `index.html#${hash}`, title: "BIDORA", width: 1360, height: 860, minWidth: 1024, minHeight: 680 });
        w.once("tauri://error", (e) => setToast({ msg: `새 창을 열 수 없습니다: ${String(e.payload)}`, bad: true }));
      });
    } else window.open(`${location.pathname}#${hash}`, "_blank", "noopener");
  }, []);
  useEffect(() => { if (!toastMsg) return; const t = setTimeout(() => setToast(null), 3800); return () => clearTimeout(t); }, [toastMsg]);

  const value = useMemo<Ctx | null>(() => db && {
    db, mode, today, route, nav: setRoute, update, replaceDb, undo, redo,
    canUndo: history.current.canUndo, canRedo: history.current.canRedo,
    switchMode, resetDemo, toast, savedAt, location: store?.backend.location() ?? "",
    user: user!, setUser, openWindow,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, mode, today, route, update, replaceDb, undo, redo, switchMode, resetDemo, toast, savedAt, store, hv, user, setUser, openWindow]);

  if (fatal) return <div className="fatal"><h2>데이터 파일을 열 수 없습니다</h2><p style={{ marginTop: 8 }}>{fatal}</p><p className="small muted" style={{ marginTop: 8 }}>파일은 그대로 보존됩니다. 설정 폴더의 .bak 파일을 확인하거나 지원 담당자에게 파일을 전달하십시오.</p></div>;
  if (!value) return <div className="empty" style={{ marginTop: 120 }}><b>BIDORA</b>데이터를 불러오는 중</div>;
  return (
    <AppCtx.Provider value={value}>
      {children}
      {toastMsg && <div className={`toast${toastMsg.bad ? " bad" : ""}`} role="status">{toastMsg.msg}</div>}
    </AppCtx.Provider>
  );
}

function userName(d: Db, id: string) { return (d.users.find((u) => u.id === id) ?? d.users[0])?.name ?? "사용자"; }

/** 공용 id */
export const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

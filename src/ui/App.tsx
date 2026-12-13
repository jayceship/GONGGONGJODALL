import { useEffect, useRef, useState } from "react";
import { Scheduler } from "../adapters/scheduler";
import { collectOnce } from "./collect";
import { SearchIcon, Term } from "./components";
import { AnalysisPage } from "./pages/Analysis";
import { HelpPage } from "./pages/Help";
import { IntegrationsPage } from "./pages/Integrations";
import { NoticeDetail } from "./pages/NoticeDetail";
import { NoticesPage } from "./pages/Notices";
import { PipelinePage } from "./pages/Pipeline";
import { ProjectDetail, ProjectsPage } from "./pages/Projects";
import { SettingsPage } from "./pages/Settings";
import { SourcingPage } from "./pages/Sourcing";
import { useApp, type Page } from "./state";
import { actionFor, comboOf, type ActionKey } from "../core/users";

const NAV: { page: Page; label: string; match: Page[]; action: ActionKey }[] = [
  { page: "notices", label: "공고", match: ["notices", "notice"], action: "nav.notices" },
  { page: "projects", label: "원가 검토", match: ["projects", "project"], action: "nav.projects" },
  { page: "pipeline", label: "진행 관리", match: ["pipeline"], action: "nav.pipeline" },
  { page: "sourcing", label: "소싱", match: ["sourcing"], action: "nav.sourcing" },
  { page: "analysis", label: "개찰 분석", match: ["analysis"], action: "nav.analysis" },
  { page: "integrations", label: "연동·수집", match: ["integrations"], action: "nav.integrations" },
  { page: "settings", label: "설정", match: ["settings"], action: "nav.settings" },
  { page: "help", label: "도움말", match: ["help"], action: "nav.help" },
];

export function App() {
  const app = useApp();
  const { db, mode, route, nav, undo, redo, canUndo, canRedo, savedAt, saveError, retrySave, update, toast, today, user, setUser, openWindow } = app;
  const sc = user.shortcuts;
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [nextPollAt, setNextPollAt] = useState<number | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;

  // 키보드: 사용자별 단축키(설정 > 사용자·단축키). 입력칸 안에서는 Alt·Ctrl 조합만 동작하고 되돌리기는 입력칸 고유 동작을 쓴다.
  const routeRef = useRef(route);
  routeRef.current = route;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      const a = actionFor(sc, comboOf(e));
      if (!a) { if (!typing && e.key === "?") nav({ page: "help" }); return; }
      if (typing && (a === "search" || a === "undo" || a === "redo" || !(e.altKey || e.ctrlKey))) return;
      e.preventDefault();
      const n = NAV.find((x) => x.action === a);
      if (n) nav({ page: n.page });
      else if (a === "search") searchRef.current?.focus();
      else if (a === "undo") undo();
      else if (a === "redo") redo();
      else if (a === "newWindow") openWindow(routeRef.current);
      else if (a === "filters") { nav({ page: "notices" }); window.dispatchEvent(new Event("bidora:filters")); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [nav, undo, redo, sc, openWindow]);

  // 실행 중 주기 수집
  useEffect(() => {
    if (!db.settings.pollEnabled) { setNextPollAt(null); return; }
    const s = new Scheduler(async () => {
      const r = await collectOnce(dbRef.current, dbRef.current.settings.pollKinds, 1, today);
      update(r.apply, { history: false });
      toast(`주기 수집: ${r.summary}`, !r.ok);
      setNextPollAt(s.nextAt);
    });
    s.start(Math.max(5, db.settings.pollMinutes));
    setNextPollAt(s.nextAt);
    return () => s.stop();
  }, [db.settings.pollEnabled, db.settings.pollMinutes, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const unread = db.alerts.filter((a) => !a.read).length;
  return (
    <div className="app">
      <aside className="rail">
        <div className="brand"><b>BIDORA</b><span>공공조달 검토·원가·사후관리</span></div>
        <nav aria-label="주 메뉴">
          <ul className="nav">
            {NAV.map((n) => (
              <li key={n.page}>
                <button aria-current={n.match.includes(route.page) ? "page" : undefined} onClick={() => nav({ page: n.page })}>
                  <span>{n.label}</span>
                  {n.page === "integrations" && unread > 0 ? <span className="badge" aria-label={`읽지 않은 알림 ${unread}건`}>{unread}</span> : sc[n.action] ? <kbd>{sc[n.action]}</kbd> : null}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="rail-foot">{db.company.name || "회사 정보 미입력"}<br />{today}</div>
      </aside>
      <header className="topbar">
        <span className={`mode-flag ${mode}`} role="status"><Term k="시연모드">{mode === "demo" ? "시연 모드 · 가상 데이터" : "실데이터"}</Term></span>
        <div className="gsearch" role="search">
          <SearchIcon />
          <input ref={searchRef} value={query} onChange={(e) => { setQuery(e.target.value); if (route.page !== "notices") nav({ page: "notices" }); }} placeholder="자유검색 (예: 경북 공사 5억 이하 마감 7일 이내 화장실)  /" aria-label="공고 자유검색" />
        </div>
        <span className="spacer" />
        <label className="small muted user-pick" title="현재 사용자 — 표 설정·단축키·변경이력 이름">
          <select className="in" value={user.id} onChange={(e) => setUser(e.target.value)} aria-label="현재 사용자">{db.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
        <button className="btn sm" onClick={() => openWindow(route)} title={`현재 화면을 새 창으로 (${sc.newWindow})`}>새 창</button>
        <button className="btn sm" onClick={undo} disabled={!canUndo} title={sc.undo}>되돌리기</button>
        <button className="btn sm" onClick={redo} disabled={!canRedo} title={sc.redo}>다시 적용</button>
        {saveError
          ? <span className="saved bad" role="alert">저장 실패 <button className="btn sm danger" onClick={() => void retrySave().then((ok) => ok && toast("저장했습니다."))}>다시 저장</button></span>
          : <span className="saved" aria-live="polite">{savedAt ? `저장됨 ${savedAt}` : "자동 저장"}</span>}
      </header>
      <main className="main" id="main">
        {route.page === "notices" && <NoticesPage query={query} />}
        {route.page === "notice" && route.id && <NoticeDetail id={route.id} />}
        {route.page === "projects" && <ProjectsPage />}
        {route.page === "project" && route.id && <ProjectDetail key={route.id} id={route.id} tab={route.tab} />}
        {route.page === "pipeline" && <PipelinePage />}
        {route.page === "sourcing" && <SourcingPage />}
        {route.page === "analysis" && <AnalysisPage />}
        {route.page === "integrations" && <IntegrationsPage nextPollAt={nextPollAt} />}
        {route.page === "settings" && <SettingsPage />}
        {route.page === "help" && <HelpPage />}
      </main>
    </div>
  );
}

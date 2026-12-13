import { useState } from "react";
import { ADAPTERS, type AdapterInfo } from "../../adapters/registry";
import { noticesFromCsv, parseCsv } from "../../core/csv";
import { parseQuery } from "../../core/nlp";
import { runSavedSearches } from "../../core/searches";
import { KINDS, type AlertItem, type Kind, type SavedSearch } from "../../core/types";
import { isDesktop, readTextFile } from "../../platform";
import { collectOnce, mergeNotices } from "../collect";
import { Next, NumInput } from "../components";
import { DataTable, type Col } from "../DataTable";
import { uid, useApp } from "../state";

export function IntegrationsPage({ nextPollAt }: { nextPollAt: number | null }) {
  const { db, update, toast, today, nav } = useApp();
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState<number | null>(3);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const lastOk = (id: string) => db.adapterLog.find((l) => l.adapter === id && l.ok);
  const status = (a: AdapterInfo) => (lastOk(a.id) ? "실호출 확인" : a.status);

  const cols: Col<AdapterInfo>[] = [
    { key: "name", label: "수집원·공급처", width: 200, value: (a) => a.name },
    { key: "scope", label: "구분", width: 70, value: (a) => a.scope },
    { key: "target", label: "대상", width: 60, value: (a) => a.target },
    { key: "method", label: "방식", width: 160, value: (a) => a.method },
    { key: "status", label: "실제 상태", width: 110, value: (a) => status(a), render: (a) => { const s = status(a); return <span className={s === "실호출 확인" ? "v ok" : s === "미구현" ? "v none" : "v warn"}>{s}</span>; } },
    { key: "last", label: "마지막 확인", width: 140, value: (a) => lastOk(a.id)?.at.slice(0, 16).replace("T", " ") ?? "" },
    { key: "reason", label: "사유·조건", width: 420, value: (a) => a.reason },
  ];

  const collect = async () => {
    setBusy(true);
    try {
      const r = await collectOnce(db, db.settings.pollKinds, days ?? 3, today);
      update(r.apply);
      toast(r.summary, !r.ok);
    } finally { setBusy(false); }
  };
  const importNotices = async (f: File) => {
    const r = noticesFromCsv(parseCsv(await readTextFile(f)));
    let added = 0, alertN = 0;
    update((d) => {
      added = mergeNotices(d, r.notices);
      const s = runSavedSearches(d, today, new Date().toISOString());
      alertN = s.alerts.length;
      Object.assign(d, { notices: s.db.notices, projects: s.db.projects, searches: s.db.searches, alerts: s.db.alerts });
      d.adapterLog.unshift({ at: new Date().toISOString(), adapter: "g2b-csv", ok: r.notices.length > 0, message: `CSV ${r.notices.length}건 (신규 ${added})${r.errors.length ? `, 오류 ${r.errors.length}행` : ""}` });
    });
    setCsvMsg(`공고 ${r.notices.length}건 처리. ${r.errors.length ? `오류: ${r.errors.slice(0, 3).join(" / ")}. ` : ""}${r.missingColumns.length ? `없는 열(선택): ${r.missingColumns.join(", ")}` : "모든 열 인식"}`);
    toast(`CSV 공고 ${r.notices.length}건 가져옴, 저장 검색 알림 ${alertN}건`);
  };

  const sCols: Col<SavedSearch>[] = [
    { key: "name", label: "저장 검색", width: 180, value: (s) => s.name },
    { key: "q", label: "해석", width: 300, value: (s) => parseQuery(s.query).explain.join(", ") },
    { key: "alert", label: "알림", width: 60, value: (s) => (s.alert ? "켬" : "끔"), render: (s) => <input type="checkbox" checked={s.alert} onChange={(e) => update((d) => { d.searches.find((x) => x.id === s.id)!.alert = e.target.checked; })} aria-label="알림" /> },
    { key: "auto", label: "자동 소싱", width: 80, value: (s) => (s.autoSource ? "켬" : "끔"), render: (s) => <input type="checkbox" checked={s.autoSource} onChange={(e) => update((d) => { d.searches.find((x) => x.id === s.id)!.autoSource = e.target.checked; })} aria-label="자동 소싱" /> },
    { key: "seen", label: "확인한 공고", width: 90, num: true, value: (s) => s.lastSeen.length },
    { key: "del", label: "", width: 64, value: () => "", render: (s) => <button className="btn ghost sm" onClick={() => update((d) => { d.searches = d.searches.filter((x) => x.id !== s.id); })}>삭제</button> },
  ];
  const aCols: Col<AlertItem>[] = [
    { key: "at", label: "시각", width: 130, value: (a) => a.at.slice(0, 16).replace("T", " ") },
    { key: "text", label: "알림", width: 520, value: (a) => a.text, render: (a) => <span style={{ fontWeight: a.read ? 400 : 700 }}>{a.text}</span> },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>연동·수집</h1><p className="sub">나라장터 공식 API 우선, 키가 없으면 CSV로 같은 흐름을 진행합니다. 상태는 실제 호출 결과로만 '실호출 확인'이 됩니다.</p></div>
      </div>
      <Next>{db.settings.g2bKey ? "서비스키가 입력되어 있습니다. '지금 수집'으로 연결을 확인하십시오." : "서비스키가 없으면 나라장터 검색결과를 CSV로 내려받아 '공고 CSV 가져오기'를 사용하십시오."}</Next>
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="section">
          <h2>나라장터 공식 API</h2>
          <label className="field">공공데이터포털 서비스키(이 PC의 현재 모드 DB에만 저장)
            <input className="in" type="password" autoComplete="off" value={db.settings.g2bKey} onChange={(e) => update((d) => { d.settings.g2bKey = e.target.value.trim(); }, { history: false })} placeholder="data.go.kr 에서 활용신청 후 발급" />
          </label>
          <div className="toolbar">
            {KINDS.map((k) => <label key={k} className="small"><input type="checkbox" checked={db.settings.pollKinds.includes(k)} onChange={(e) => update((d) => { d.settings.pollKinds = e.target.checked ? [...d.settings.pollKinds, k] : d.settings.pollKinds.filter((x) => x !== k); })} /> {k}</label>)}
            <label className="small">최근 <NumInput className="in w-56" value={days} onChange={setDays} ariaLabel="조회 일수" allowNull={false} /> 일</label>
            <button className="btn primary" disabled={busy || !db.settings.pollKinds.length} onClick={collect}>{busy ? "수집 중" : "지금 수집"}</button>
          </div>
          {!isDesktop && <p className="small muted">브라우저 미리보기에서는 보안 정책(CORS)으로 호출이 막힐 수 있습니다. 설치본에서는 앱이 직접 호출합니다.</p>}
          <h3>실행 중 주기 수집</h3>
          <div className="toolbar">
            <label className="small"><input type="checkbox" checked={db.settings.pollEnabled} onChange={(e) => update((d) => { d.settings.pollEnabled = e.target.checked; })} /> 사용</label>
            <label className="small">주기 <NumInput className="in w-56" value={db.settings.pollMinutes} allowNull={false} onChange={(v) => update((d) => { d.settings.pollMinutes = Math.max(5, v ?? 30); }, { history: false })} ariaLabel="수집 주기(분)" /> 분 (최소 5분)</label>
            <span className="small muted">다음 실행: {nextPollAt ? new Date(nextPollAt).toLocaleTimeString("ko-KR", { hour12: false }) : "꺼짐"}</span>
          </div>
          <p className="small muted">마지막 수집: {db.settings.lastPollAt ? `${db.settings.lastPollAt.slice(0, 16).replace("T", " ")} — ${db.settings.lastPollResult}` : "없음"}. 앱을 닫으면 멈춥니다(서버 전환 시 같은 수집 함수를 예약 작업으로 이동).</p>
        </div>
        <div className="section">
          <h2>CSV 가져오기</h2>
          <p className="small">필수 열: 공고번호, 공고명. 선택 열: 공고기관, 수요기관, 업무구분, 입찰마감일시, 개찰일시, 추정가격, 기초금액, 지역, 낙찰하한율, 원문, URL. EUC-KR·UTF-8 모두 읽습니다.</p>
          <div className="toolbar"><label className="btn">공고 CSV 가져오기<input type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importNotices(f); e.target.value = ""; }} /></label><button className="btn" onClick={() => nav({ page: "analysis" })}>개찰결과 CSV는 개찰 분석에서</button></div>
          {csvMsg && <p className="small">{csvMsg}</p>}
          <h3>수집 기록</h3>
          <ul className="issues" style={{ maxHeight: 180, overflow: "auto" }}>
            {db.adapterLog.length === 0 ? <li className="muted">기록 없음</li> : db.adapterLog.slice(0, 30).map((l, i) => <li key={i}><span className={`lv ${l.ok ? "참고" : "오류"}`}>{l.ok ? "성공" : "실패"}</span><span className="muted small">{l.at.slice(5, 16).replace("T", " ")}</span><span>{l.message}</span></li>)}
          </ul>
        </div>
      </div>
      <h2>어댑터 상태</h2>
      <DataTable id="adapters" exportName="어댑터상태" cols={cols} rows={ADAPTERS} rowKey={(a) => a.id} views={false} maxHeight="34vh" />
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="section">
          <div className="section-head"><h2>저장 검색·알림·자동 소싱</h2><button className="btn sm" onClick={() => { let n = 0; update((d) => { const s = runSavedSearches(d, today, new Date().toISOString()); n = s.alerts.length; Object.assign(d, { projects: s.db.projects, searches: s.db.searches, alerts: s.db.alerts }); }); toast(`저장 검색 실행: 새 알림 ${n}건`); }}>지금 실행</button></div>
          <DataTable id="searches" exportName="저장검색" cols={sCols} rows={db.searches} rowKey={(s) => s.id} views={false} maxHeight="30vh" toolbar={<button className="btn sm" onClick={() => update((d) => { d.searches.push({ id: uid("SS"), name: "새 검색", query: "공사", alert: true, autoSource: false, lastSeen: [] }); })}>추가</button>} />
          <p className="small muted">검색어는 상단 검색창과 같은 자연어 규칙으로 해석합니다. 공고 화면에서 검색 후 '이 검색 저장'으로도 만들 수 있습니다.</p>
        </div>
        <div className="section">
          <div className="section-head"><h2>알림 {db.alerts.filter((a) => !a.read).length ? `(읽지 않음 ${db.alerts.filter((a) => !a.read).length})` : ""}</h2><button className="btn sm" disabled={!db.alerts.some((a) => !a.read)} onClick={() => update((d) => { d.alerts.forEach((a) => { a.read = true; }); })}>모두 읽음</button></div>
          <DataTable id="alerts" exportName="알림" cols={aCols} rows={db.alerts} rowKey={(a) => a.id} views={false} maxHeight="30vh" onOpen={(a) => { update((d) => { const x = d.alerts.find((y) => y.id === a.id); if (x) x.read = true; }); nav({ page: "notice", id: a.noticeId }); }} onSelect={() => {}} />
        </div>
      </div>
    </div>
  );
}
export type { Kind };

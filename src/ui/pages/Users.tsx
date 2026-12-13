import { useState } from "react";
import { ACTIONS, DEFAULT_SHORTCUTS, comboOf, shortcutConflicts, type ActionKey, type ChangeEntry } from "../../core/users";
import { DataTable, type Col } from "../DataTable";
import { uid, useApp } from "../state";

/** 사용자·단축키 편집 */
export function UsersPanel() {
  const { db, update, user, setUser, toast } = useApp();
  const [recording, setRecording] = useState<ActionKey | null>(null);
  const conflicts = shortcutConflicts(user.shortcuts);
  const setKey = (a: ActionKey, combo: string) => update((d) => { const u = d.users.find((x) => x.id === user.id)!; u.shortcuts[a] = combo; });
  return (
    <div className="section">
      <div className="section-head">
        <h2>사용자·단축키</h2>
        <button className="btn sm" onClick={() => { const id = uid("u"); update((d) => { d.users.push({ id, name: `사용자 ${d.users.length + 1}`, shortcuts: { ...DEFAULT_SHORTCUTS } }); }); setUser(id); toast("새 사용자를 만들고 전환했습니다. 표 열 설정·단축키는 사용자마다 따로 저장됩니다."); }}>사용자 추가</button>
      </div>
      <p className="small muted">현재 사용자의 표 열 너비·고정·정렬·보기 방식과 단축키는 이 사용자에게만 적용됩니다. 변경이력에는 사용자 이름이 남습니다. 로그인·권한 구분은 없습니다(같은 PC의 작업자 구분용).</p>
      <div className="toolbar" style={{ margin: "8px 0" }}>
        <label className="small">이름 <input className="in" value={user.name} onChange={(e) => update((d) => { d.users.find((x) => x.id === user.id)!.name = e.target.value; })} aria-label="사용자 이름" /></label>
        <span className="grow" />
        {db.users.length > 1 && <button className="btn sm ghost" onClick={() => { const rest = db.users.filter((u) => u.id !== user.id); update((d) => { d.users = d.users.filter((u) => u.id !== user.id); }); setUser(rest[0].id); }}>이 사용자 삭제</button>}
      </div>
      <div className="dt-wrap">
        <table className="dt" style={{ width: "100%" }}>
          <colgroup><col /><col style={{ width: 150 }} /><col style={{ width: 150 }} /></colgroup>
          <thead><tr><th>동작</th><th>단축키</th><th>변경</th></tr></thead>
          <tbody>{(Object.keys(ACTIONS) as ActionKey[]).map((a) => {
            const bad = conflicts.some((c) => c.actions.includes(a));
            return (
              <tr key={a}>
                <td>{ACTIONS[a]}</td>
                <td>{recording === a ? <span className="v warn">키를 누르십시오 (Esc 취소)</span> : <kbd className={bad ? "bad" : ""}>{user.shortcuts[a] || "없음"}</kbd>}{bad && <span className="small v bad"> 충돌</span>}</td>
                <td>
                  {recording === a
                    ? <input className="in" autoFocus aria-label={`${ACTIONS[a]} 새 단축키 입력`} style={{ width: 120 }} onBlur={() => setRecording(null)} onKeyDown={(e) => {
                        e.preventDefault(); e.stopPropagation();
                        if (e.key === "Escape") { setRecording(null); return; }
                        if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
                        const combo = comboOf(e.nativeEvent);
                        if (combo.length === 1 && combo !== "/") { toast("한 글자 단축키는 입력과 겹쳐 '/'만 허용합니다. Alt 또는 Ctrl 조합을 쓰십시오.", true); return; }
                        setKey(a, combo); setRecording(null);
                      }} />
                    : <><button className="btn sm" onClick={() => setRecording(a)}>바꾸기</button> <button className="btn sm ghost" onClick={() => setKey(a, DEFAULT_SHORTCUTS[a])}>기본값</button></>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {conflicts.length > 0 && <p className="small v bad" role="alert">충돌: {conflicts.map((c) => `${c.combo} → ${c.actions.map((a) => ACTIONS[a]).join(" / ")}`).join("; ")}. 먼저 정의된 동작만 실행됩니다.</p>}
    </div>
  );
}

/** 변경이력(최신 순, 최대 1000건) */
export function ChangeLogPanel() {
  const { db } = useApp();
  const cols: Col<ChangeEntry & { k: string }>[] = [
    { key: "at", label: "일시", width: 150, value: (e) => e.at, render: (e) => new Date(e.at).toLocaleString("ko-KR", { hour12: false }) },
    { key: "user", label: "사용자", width: 100, value: (e) => e.user },
    { key: "summary", label: "변경 내용", width: 520, value: (e) => e.summary.join(" · ") },
  ];
  const rows = db.changeLog.map((e, i) => ({ ...e, k: `${e.at}-${i}` }));
  return (
    <div className="section">
      <h2>변경이력</h2>
      <p className="small muted">공고·프로젝트·공급처·제안·견적·저장 검색·회사 정보·설정의 추가·수정·삭제를 기록합니다. 서비스키 값은 기록하지 않습니다. 표 보기 설정과 자동 수집 기록은 제외합니다.</p>
      <DataTable id="changelog" exportName="변경이력" cols={cols} rows={rows} rowKey={(e) => e.k} views={false} maxHeight="40vh" />
    </div>
  );
}

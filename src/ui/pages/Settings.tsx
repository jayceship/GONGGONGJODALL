import { useState } from "react";
import { backupText, migrate } from "../../store/db";
import { fileName } from "../../store/persist";
import { KINDS, type Company, type Kind } from "../../core/types";
import { exportText, isDesktop, openPath, readTextFile } from "../../platform";
import { Dialog, NumInput, Term, DelBtn } from "../components";
import { useApp } from "../state";
import { ChangeLogPanel, UsersPanel } from "./Users";

export function SettingsPage() {
  const { db, mode, switchMode, resetDemo, update, toast, location, replaceDb } = useApp();
  const [confirm, setConfirm] = useState<null | "reset" | "live">(null);
  const ed = (fn: (c: Company) => void) => update((d) => fn(d.company));
  const c = db.company;
  const backup = async () => toast(`백업 저장 — ${await exportText(`BIDORA_${mode}_백업_${new Date().toISOString().slice(0, 10)}.json`, backupText(db), "application/json")}` + " (서비스키는 백업에서 제외)");
  const restore = async (f: File) => {
    try {
      const d = migrate(JSON.parse(await readTextFile(f)));
      if (d.mode !== mode) { toast(`이 백업은 ${d.mode === "demo" ? "시연" : "실데이터"} 모드 파일입니다. 해당 모드로 전환한 뒤 복원하십시오.`, true); return; }
      if (!d.settings.g2bKey) d.settings.g2bKey = db.settings.g2bKey; // 백업에는 키가 없으므로 현재 키 유지
      replaceDb(d); toast("백업을 복원했습니다(되돌리기 가능).");
    } catch (e) { toast(`복원 실패: ${(e as Error).message}`, true); }
  };
  return (
    <div className="page">
      <div className="page-head"><div><h1>설정</h1><p className="sub">모드·데이터 파일·회사 정보. 회사 정보는 모든 자격 판정의 기준입니다.</p></div></div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="section">
          <h2>모드와 데이터</h2>
          <dl className="kv">
            <dt>현재 모드</dt><dd><b>{mode === "demo" ? "시연 모드(가상 데이터)" : "실데이터 모드"}</b></dd>
            <dt>데이터 위치</dt><dd className="small">{location}{isDesktop && <> <button className="btn sm" onClick={() => openPath(location)}>폴더 열기</button></>}</dd>
            <dt>시연 DB</dt><dd className="small">{fileName("demo")}</dd>
            <dt>실데이터 DB</dt><dd className="small">{fileName("live")} (시연 DB와 분리, 저장 시 직전 본을 .bak 보관)</dd>
          </dl>
          <div className="toolbar">
            {mode === "demo" ? <button className="btn primary" onClick={() => setConfirm("live")}>실데이터 모드로 전환</button> : <button className="btn" onClick={() => switchMode("demo")}>시연 모드로 전환</button>}
            <button className="btn danger" onClick={() => setConfirm("reset")}>시연 초기화</button>
            <button className="btn" onClick={backup}>현재 모드 백업 저장</button>
            <label className="btn">백업 복원<input type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ""; }} /></label>
          </div>
          <h2 style={{ marginTop: 8 }}>회사 정보</h2>
          <div className="grid2">
            <label className="field">회사명<input className="in" value={c.name} onChange={(e) => ed((x) => { x.name = e.target.value; })} /></label>
            <label className="field">사업자번호<input className="in" value={c.bizNo ?? ""} onChange={(e) => ed((x) => { x.bizNo = e.target.value; })} /></label>
            <label className="field">본점 소재지(시·도부터)<input className="in" value={c.region} onChange={(e) => ed((x) => { x.region = e.target.value; })} placeholder="예: 경상북도 구미시" /></label>
            <label className="field" title="법인등기부상 현 본점 소재지로 등기한 날. '공고일 전일부터 소재' 조건 판정에 씀. 비우면 확인필요">현 본점 등기일<input className="in" type="date" value={c.regionSince ?? ""} onChange={(e) => ed((x) => { x.regionSince = e.target.value || null; })} /></label>
          </div>
        </div>
        <div className="section">
          <div className="section-head"><h2><Term k="면허">보유 면허(업종)</Term></h2><button className="btn sm" onClick={() => ed((x) => { x.licenses.push({ name: "", validUntil: null }); })}>추가</button></div>
          <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}><colgroup><col /><col style={{ width: 130 }} /><col style={{ width: 140 }} /><col style={{ width: 60 }} /></colgroup>
            <thead><tr><th>업종명(공고 표기와 동일하게)</th><th>등록번호</th><th>유효기한</th><th /></tr></thead>
            <tbody>{c.licenses.map((l, i) => <tr key={i}>
              <td className="edit"><input value={l.name} onChange={(e) => ed((x) => { x.licenses[i].name = e.target.value; })} aria-label="업종명" placeholder="예: 실내건축공사업" /></td>
              <td className="edit"><input value={l.regNo ?? ""} onChange={(e) => ed((x) => { x.licenses[i].regNo = e.target.value; })} aria-label="등록번호" /></td>
              <td className="edit"><input type="date" value={l.validUntil ?? ""} onChange={(e) => ed((x) => { x.licenses[i].validUntil = e.target.value || null; })} aria-label="유효기한" /></td>
              <td><DelBtn label={`면허 ${i + 1}행`} onDelete={() => ed((x) => { x.licenses.splice(i, 1); })} /></td></tr>)}</tbody></table></div>
          <div className="section-head"><h2><Term k="실적">수행 실적</Term></h2><button className="btn sm" onClick={() => ed((x) => { x.performance.push({ title: "", amount: 0, date: new Date().toISOString().slice(0, 10), kind: "공사" }); })}>추가</button></div>
          <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}><colgroup><col /><col style={{ width: 64 }} /><col style={{ width: 120 }} /><col style={{ width: 130 }} /><col style={{ width: 60 }} /></colgroup>
            <thead><tr><th>계약명</th><th>분야</th><th className="num">금액(원)</th><th>준공·완료일</th><th /></tr></thead>
            <tbody>{c.performance.map((p, i) => <tr key={i}>
              <td className="edit"><input value={p.title} onChange={(e) => ed((x) => { x.performance[i].title = e.target.value; })} aria-label="계약명" /></td>
              <td className="edit"><select value={p.kind} onChange={(e) => ed((x) => { x.performance[i].kind = e.target.value as Kind; })} aria-label="분야">{KINDS.map((k) => <option key={k}>{k}</option>)}</select></td>
              <td className="edit"><NumInput value={p.amount} allowNull={false} onChange={(v) => ed((x) => { x.performance[i].amount = v ?? 0; })} ariaLabel="실적 금액" /></td>
              <td className="edit"><input type="date" value={p.date} onChange={(e) => ed((x) => { x.performance[i].date = e.target.value; })} aria-label="완료일" /></td>
              <td><DelBtn label={`실적 ${i + 1}행`} onDelete={() => ed((x) => { x.performance.splice(i, 1); })} /></td></tr>)}</tbody></table></div>
          <div className="section-head"><h2><Term k="공동수급">공동수급 협력사</Term></h2><button className="btn sm" onClick={() => ed((x) => { x.jvPartners.push({ name: "", region: "", licenses: [] }); })}>추가</button></div>
          <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}><colgroup><col style={{ width: 150 }} /><col style={{ width: 160 }} /><col /><col style={{ width: 60 }} /></colgroup>
            <thead><tr><th>업체명</th><th>소재지</th><th>보유 면허(쉼표)</th><th /></tr></thead>
            <tbody>{c.jvPartners.map((p, i) => <tr key={i}>
              <td className="edit"><input value={p.name} onChange={(e) => ed((x) => { x.jvPartners[i].name = e.target.value; })} aria-label="업체명" /></td>
              <td className="edit"><input value={p.region} onChange={(e) => ed((x) => { x.jvPartners[i].region = e.target.value; })} aria-label="소재지" /></td>
              <td className="edit"><input value={p.licenses.join(", ")} onChange={(e) => ed((x) => { x.jvPartners[i].licenses = e.target.value.split(",").map((s) => s.trim()).filter(Boolean); })} aria-label="보유 면허" /></td>
              <td><DelBtn label={`협력사 ${i + 1}행`} onDelete={() => ed((x) => { x.jvPartners.splice(i, 1); })} /></td></tr>)}</tbody></table></div>
        </div>
      </div>
      <div className="grid2" style={{ alignItems: "start", marginTop: 16 }}>
        <UsersPanel />
        <ChangeLogPanel />
      </div>
      <Dialog open={confirm === "reset"} onClose={() => setConfirm(null)} title="시연 데이터를 초기화할까요?" foot={<><button className="btn" onClick={() => setConfirm(null)}>취소</button><button className="btn danger" onClick={async () => { setConfirm(null); await resetDemo(); }}>시연 초기화</button></>}>
        <p>시연 DB({fileName("demo")})를 처음 상태로 되돌립니다. 시연 중 바꾼 공고·원가·진행 기록이 사라집니다. 실데이터 DB는 바뀌지 않습니다.</p>
      </Dialog>
      <Dialog open={confirm === "live"} onClose={() => setConfirm(null)} title="실데이터 모드로 전환" foot={<><button className="btn" onClick={() => setConfirm(null)}>취소</button><button className="btn primary" onClick={async () => { setConfirm(null); await switchMode("live"); }}>전환</button></>}>
        <p>실데이터 모드는 별도 파일({fileName("live")})을 씁니다. 처음 전환하면 비어 있으며, 설정에서 회사 정보를 입력하고 연동·수집에서 공고를 가져오십시오. 언제든 시연 모드로 돌아올 수 있습니다.</p>
      </Dialog>
    </div>
  );
}

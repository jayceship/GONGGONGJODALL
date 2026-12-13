import { useMemo, useState } from "react";
import { calcConstruction } from "../../core/construction";
import { checkEligibility } from "../../core/eligibility";
import { allStrategies, topPlans } from "../../core/goods";
import { fmtWon } from "../../core/money";
import { STAGE_HELP, currentStage, setStage } from "../../core/pipeline";
import { independentSourcing, projectSummary } from "../../core/projects";
import { renderReport } from "../../core/report";
import { projectHash, reviewState } from "../../core/review";
import { calcService } from "../../core/service";
import { STAGES, type Project, type Stage, type StageRecord } from "../../core/types";
import { validateConstruction, validateService } from "../../core/validate";
import { exportText, printHtml } from "../../platform";
import { Crumbs, Empty, Next, NumInput, Term, Won } from "../components";
import { DataTable, type Col } from "../DataTable";
import { nowStamp, uid, useApp } from "../state";
import { ConstructionEditor } from "./Construction";
import { GoodsEditor } from "./Goods";
import { ServiceEditor } from "./Service";

export function ProjectsPage() {
  const { db, nav, update, toast } = useApp();
  const [sel, setSel] = useState<string | null>(db.projects[0]?.id ?? null);
  const sums = useMemo(() => Object.fromEntries(db.projects.map((p) => [p.id, projectSummary(p, db)])), [db]);
  const cols: Col<Project>[] = [
    { key: "kind", label: "분야", width: 56, value: (p) => p.kind },
    { key: "title", label: "제목", width: 320, value: (p) => p.title },
    { key: "src", label: "구분", width: 90, value: (p) => (p.noticeId ? "공고" : "독립 소싱") },
    { key: "total", label: "산출 총액(원)", width: 130, num: true, value: (p) => sums[p.id].total, render: (p) => <Won n={sums[p.id].total} unknown="산출 불가" /> },
    { key: "bid", label: "투찰·판매액(원)", width: 130, num: true, value: (p) => sums[p.id].bid, render: (p) => (sums[p.id].bid === null ? <span className="muted">미입력</span> : fmtWon(sums[p.id].bid)) },
    { key: "profit", label: "예상 이익(원)", width: 120, num: true, value: (p) => sums[p.id].profit, render: (p) => (sums[p.id].profit === null ? <span className="muted">-</span> : <Won n={sums[p.id].profit} signed />) },
    { key: "review", label: "검토", width: 96, value: (p) => reviewState(p), render: (p) => { const s = reviewState(p); return <span className={s === "검토완료" ? "v ok" : s === "재검토 필요" ? "v warn" : "v none"}>{s}</span>; } },
    { key: "stage", label: "현재 단계", width: 84, value: (p) => currentStage(p.pipeline) },
    { key: "upd", label: "수정", width: 130, value: (p) => p.updatedAt.slice(0, 16).replace("T", " ") },
  ];
  const addIndependent = () => {
    const id = uid("P");
    update((d) => { d.projects.unshift(independentSourcing(id, "독립 소싱 " + new Date().toLocaleDateString("ko-KR"), new Date().toISOString())); });
    toast("공고 없이 소싱 프로젝트를 만들었습니다. 품목을 입력하십시오.");
    nav({ page: "project", id });
  };
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>원가 검토</h1><p className="sub">공고별 원가·소싱 프로젝트와 독립 소싱. 열어서 원가를 편집하고 보고서를 출력합니다.</p></div>
        <button className="btn" onClick={addIndependent}>독립 소싱 만들기</button>
      </div>
      <Next>{db.projects.some((p) => reviewState(p) === "재검토 필요") ? "입력이 바뀐 프로젝트가 있습니다 — '재검토 필요' 행을 열어 다시 검토하십시오." : "프로젝트를 열어 원가를 확정하고 '검토 완료'를 표시하면 보고서에 반영됩니다."}</Next>
      <DataTable id="projects" exportName="원가검토목록" cols={cols} rows={db.projects} rowKey={(p) => p.id} selected={sel} onSelect={(p) => setSel(p.id)} onOpen={(p) => nav({ page: "project", id: p.id })} compare
        renderDetail={(p) => (
          <>
            <div className="panel-head"><h2 style={{ whiteSpace: "normal" }}>{p.title}</h2><button className="btn primary" onClick={() => nav({ page: "project", id: p.id })}>열기</button></div>
            <div className="panel-body"><dl className="kv"><dt>분야</dt><dd>{p.kind}</dd><dt>산출 총액</dt><dd><Won n={sums[p.id].total} unknown="산출 불가" /></dd><dt>예상 이익</dt><dd>{sums[p.id].profit === null ? "-" : <Won n={sums[p.id].profit} signed />}</dd><dt>검토</dt><dd>{reviewState(p)}</dd><dt>현재 단계</dt><dd>{currentStage(p.pipeline)}</dd></dl></div>
          </>
        )}
        empty={<Empty title="프로젝트가 없습니다" action={<button className="btn" onClick={() => nav({ page: "notices" })}>공고에서 원가 검토 시작</button>}>공고를 열고 '원가 검토 시작'을 누르거나 독립 소싱을 만드십시오.</Empty>}
      />
    </div>
  );
}

export function ProjectDetail({ id, tab }: { id: string; tab?: string }) {
  const { db, nav, update, toast, mode, today } = useApp();
  const p = db.projects.find((x) => x.id === id);
  const [t, setT] = useState(tab ?? "cost");
  if (!p) return <div className="page"><Empty title="프로젝트를 찾을 수 없습니다" action={<button className="btn" onClick={() => nav({ page: "projects" })}>목록으로</button>} /></div>;
  const notice = p.noticeId ? db.notices.find((n) => n.id === p.noticeId) ?? null : null;
  const editP = (fn: (x: Project) => void) => update((d) => { const x = d.projects.find((y) => y.id === id)!; fn(x); x.updatedAt = new Date().toISOString(); });
  const rs = reviewState(p);

  const buildReport = () => {
    const checks = notice ? checkEligibility(notice, db.company, today) : [];
    const base = { title: p.title, kind: p.kind, mode, notice, company: db.company, checks, generatedAt: nowStamp() };
    if (p.construction) { const r = calcConstruction(p.construction); return renderReport({ ...base, construction: p.construction, result: r, issues: validateConstruction(p.construction, r, notice) }); }
    if (p.service) { const r = calcService(p.service); return renderReport({ ...base, service: p.service, serviceResult: r, issues: validateService(p.service, r, notice) }); }
    const g = p.goods!;
    const plan = g.items.length ? allStrategies(g.items, db.offers, db.suppliers, { asOf: g.asOf })[g.strategy] : null;
    return renderReport({ ...base, issues: plan ? plan.unknown.map((u) => ({ level: "오류" as const, target: "구매안", msg: u })) : [], goodsItems: g.items, plan, top: g.items.length ? topPlans(g.items, db.offers, db.suppliers, 3, { asOf: g.asOf }) : [], bidAmount: g.bidAmount });
  };

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <Crumbs items={[{ label: "원가 검토", onClick: () => nav({ page: "projects" }) }, { label: notice ? p.kind : `${p.kind} · 독립 소싱` }]} />
          <h1 style={{ whiteSpace: "normal" }}><input className="in" style={{ font: "inherit", fontWeight: 700, width: "min(720px, 60vw)", border: "1px solid transparent" }} value={p.title} onChange={(e) => editP((x) => { x.title = e.target.value; })} aria-label="프로젝트 제목" /></h1>
        </div>
        <div className="toolbar">
          {notice && <button className="btn" onClick={() => nav({ page: "notice", id: notice.id })}>자격 근거 보기</button>}
          <span className={rs === "검토완료" ? "v ok" : rs === "재검토 필요" ? "v warn" : "v none"}><Term k="검토 완료">{rs}</Term></span>
          <button className="btn" onClick={() => { editP((x) => { x.reviewed = { at: new Date().toISOString(), hash: projectHash(x), by: db.company.name || "담당자" }; }); toast("현재 입력값으로 검토 완료를 표시했습니다. 값이 바뀌면 재검토 필요로 바뀝니다."); }}>검토 완료 표시</button>
          <button className="btn" onClick={() => printHtml(buildReport())}>보고서 인쇄·PDF</button>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {[["cost", p.kind === "물품" ? "소싱·구매안" : "원가"], ["report", "검토 보고서"], ["pipeline", "진행 단계"]].map(([k, l]) => <button key={k} role="tab" aria-selected={t === k} onClick={() => setT(k)}>{l}</button>)}
      </div>
      {t === "cost" && p.construction && <ConstructionEditor est={p.construction} notice={notice} edit={(fn) => editP((x) => fn(x.construction!))} />}
      {t === "cost" && p.service && <ServiceEditor est={p.service} notice={notice} edit={(fn) => editP((x) => fn(x.service!))} />}
      {t === "cost" && p.goods && <GoodsEditor project={p} est={p.goods} edit={(fn) => editP((x) => fn(x.goods!))} />}
      {t === "report" && <ReportView html={buildReport()} name={p.title} />}
      {t === "pipeline" && <PipelineEditor p={p} />}
    </div>
  );
}

function ReportView({ html, name }: { html: string; name: string }) {
  const { toast } = useApp();
  return (
    <div className="section">
      <div className="toolbar">
        <button className="btn primary" onClick={() => printHtml(html)}>인쇄·PDF 저장</button>
        <button className="btn" onClick={async () => toast(`저장 — ${await exportText(`${name.replace(/[\\/:*?"<>|]/g, "_")}_검토보고서.html`, html, "text/html;charset=utf-8")}`)}>HTML 파일로 저장</button>
        <span className="small muted">현재 입력값으로 즉시 다시 만들어집니다.</span>
      </div>
      <iframe title="검토 보고서 미리보기" srcDoc={html} style={{ width: "100%", height: "calc(100vh - 240px)", border: "1px solid var(--line)", borderRadius: 4, background: "#fff" }} />
    </div>
  );
}

export function PipelineEditor({ p }: { p: Project }) {
  const { update, toast } = useApp();
  const set = (stage: Stage, patch: Partial<StageRecord>) => {
    try {
      const next = setStage(p.pipeline, stage, patch);
      update((d) => { const x = d.projects.find((y) => y.id === p.id)!; x.pipeline = next; x.updatedAt = new Date().toISOString(); });
    } catch (e) { toast((e as Error).message, true); }
  };
  return (
    <div className="dt-wrap">
      <table className="dt" style={{ width: "100%", minWidth: 860 }}>
        <colgroup>{[70, 96, 140, 150, 0].map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead><tr><th>단계</th><th>상태</th><th>일자</th><th className="num">금액(원)</th><th>메모 / 설명</th></tr></thead>
        <tbody>{STAGES.map((s) => { const r = p.pipeline.find((x) => x.stage === s)!; return (
          <tr key={s}>
            <td><b>{s}</b></td>
            <td className="edit"><select value={r.status} onChange={(e) => set(s, { status: e.target.value as StageRecord["status"] })} aria-label={`${s} 상태`}><option>대기</option><option>진행</option><option>완료</option></select></td>
            <td className="edit"><input type="date" value={r.date ?? ""} onChange={(e) => set(s, { date: e.target.value || null })} aria-label={`${s} 일자`} /></td>
            <td className="edit"><NumInput value={r.amount} onChange={(v) => set(s, { amount: v })} ariaLabel={`${s} 금액`} placeholder="" quiet /></td>
            <td className="edit"><input value={r.note} placeholder={STAGE_HELP[s]} onChange={(e) => set(s, { note: e.target.value })} aria-label={`${s} 메모`} /></td>
          </tr>); })}
        </tbody>
      </table>
    </div>
  );
}

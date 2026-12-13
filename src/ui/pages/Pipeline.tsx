import { useState } from "react";
import { currentStage } from "../../core/pipeline";
import { STAGES, type Project } from "../../core/types";
import { Empty, Next } from "../components";
import { DataTable, type Col } from "../DataTable";
import { useApp } from "../state";
import { PipelineEditor } from "./Projects";

/** 견적→입찰→계약→납품→검수→청구→정산 진행 현황 */
export function PipelinePage() {
  const { db, nav } = useApp();
  const [sel, setSel] = useState<string | null>(db.projects[0]?.id ?? null);
  const cols: Col<Project>[] = [
    { key: "title", label: "프로젝트", width: 280, value: (p) => p.title },
    { key: "kind", label: "분야", width: 56, value: (p) => p.kind },
    { key: "cur", label: "현재 단계", width: 84, value: (p) => currentStage(p.pipeline) },
    ...STAGES.map((s) => ({
      key: s, label: s, width: 92, value: (p: Project) => { const r = p.pipeline.find((x) => x.stage === s)!; return `${r.status}${r.date ? " " + r.date.slice(5) : ""}`; },
      render: (p: Project) => { const r = p.pipeline.find((x) => x.stage === s)!; return <span className={r.status === "완료" ? "v ok" : r.status === "진행" ? "v warn" : "v none"}>{r.status}{r.date ? <span className="muted small"> {r.date.slice(5)}</span> : null}</span>; },
    })),
  ];
  const doing = db.projects.filter((p) => p.pipeline.some((s) => s.status === "진행")).length;
  return (
    <div className="page">
      <div className="page-head"><div><h1>진행 관리</h1><p className="sub">계약 이후 납품·검수·청구·정산까지 로컬에 기록됩니다. 앞 단계를 완료해야 다음 단계를 완료할 수 있습니다.</p></div></div>
      <Next>진행 중 {doing}건. 행을 선택하고 오른쪽에서 단계 상태·일자·금액을 기록하십시오. 투찰 자체는 나라장터에서 직접 합니다.</Next>
      <DataTable id="pipeline" exportName="진행현황" cols={cols} rows={db.projects} rowKey={(p) => p.id} selected={sel} onSelect={(p) => setSel(p.id)} onOpen={(p) => nav({ page: "project", id: p.id, tab: "pipeline" })}
        renderDetail={(p) => <><div className="panel-head"><h2 style={{ whiteSpace: "normal" }}>{p.title}</h2><button className="btn" onClick={() => nav({ page: "project", id: p.id })}>원가 열기</button></div><div className="panel-body"><PipelineEditor p={p} /></div></>}
        empty={<Empty title="진행 중인 프로젝트가 없습니다">공고에서 원가 검토를 시작하면 이곳에 단계가 생깁니다.</Empty>} />
    </div>
  );
}

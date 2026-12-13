import { useMemo, useState } from "react";
import { bidStats } from "../../core/analysis";
import { bidResultsFromCsv, parseCsv } from "../../core/csv";
import { fmtPct, fmtWon } from "../../core/money";
import { KINDS, type BidResult, type Kind } from "../../core/types";
import { readTextFile } from "../../platform";
import { Empty, Next, Seg } from "../components";
import { DataTable, type Col } from "../DataTable";
import { useApp } from "../state";

/** 과거 개찰·발주 분석. 가져온 데이터에서만 계산하며 예측값을 만들지 않는다. */
export function AnalysisPage() {
  const { db, update, toast, mode } = useApp();
  const [kind, setKind] = useState<"all" | Kind>("all");
  const rows = useMemo(() => (kind === "all" ? db.bidResults : db.bidResults.filter((r) => r.kind === kind)), [db.bidResults, kind]);
  const s = useMemo(() => bidStats(rows), [rows]);
  const max = s ? Math.max(...s.buckets.map((b) => b.count)) : 1;
  const importCsv = async (f: File) => {
    const r = bidResultsFromCsv(parseCsv(await readTextFile(f)));
    update((d) => { const seen = new Set(d.bidResults.map((x) => x.bidNo)); d.bidResults.push(...r.rows.filter((x) => !seen.has(x.bidNo))); });
    toast(`개찰결과 ${r.rows.length}건 가져옴${r.errors.length ? `, 오류 ${r.errors.length}행` : ""}`, r.errors.length > 0);
  };
  const cols: Col<BidResult>[] = [
    { key: "open", label: "개찰일", width: 96, value: (r) => r.openDate },
    { key: "kind", label: "분야", width: 56, value: (r) => r.kind },
    { key: "title", label: "공고명", width: 240, value: (r) => r.title },
    { key: "base", label: "기초금액", width: 120, num: true, value: (r) => r.basePrice, render: (r) => fmtWon(r.basePrice, "-") },
    { key: "est", label: "예정가격", width: 120, num: true, value: (r) => r.estPrice, render: (r) => fmtWon(r.estPrice, "-") },
    { key: "win", label: "낙찰금액", width: 120, num: true, value: (r) => r.winAmount, render: (r) => fmtWon(r.winAmount, "-") },
    { key: "rate", label: "낙찰률(예정가 대비)", width: 130, num: true, value: (r) => (r.estPrice && r.winAmount ? r.winAmount / r.estPrice : null), render: (r) => (r.estPrice && r.winAmount ? fmtPct(r.winAmount / r.estPrice, 3) : "-") },
    { key: "bidders", label: "참가", width: 60, num: true, value: (r) => r.bidders },
    { key: "src", label: "출처", width: 90, value: (r) => r.source },
  ];
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>개찰 분석</h1><p className="sub">가져온 개찰결과만으로 계산한 기술 통계입니다. 낙찰 가능성이나 수익을 예측하지 않습니다.</p></div>
        <label className="btn">개찰결과 CSV 가져오기<input type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} /></label>
      </div>
      {mode === "demo" && db.bidResults.some((r) => r.source.startsWith("시연")) && <Next>현재 표는 시연용 가상 개찰 데이터입니다. 실데이터 모드에서는 가져온 CSV만 사용합니다.</Next>}
      <div className="toolbar"><Seg label="분야" value={kind} onChange={setKind} options={[{ v: "all", l: "전체" }, ...KINDS.map((k) => ({ v: k, l: k }))]} /></div>
      {!s ? (
        <Empty title="계산할 데이터가 없습니다">예정가격과 낙찰금액 열이 있는 개찰결과 CSV를 가져오면 통계를 계산합니다.</Empty>
      ) : (
        <div className="grid2" style={{ alignItems: "start" }}>
          <div className="section">
            <h2>요약 ({s.n}건, {s.from} ~ {s.to})</h2>
            <table className="sumtable"><tbody>
              <tr><th>평균 낙찰률</th><td className="num">{fmtPct(s.meanRate, 3)}</td></tr>
              <tr><th>중앙값</th><td className="num">{fmtPct(s.medianRate, 3)}</td></tr>
              <tr><th>최소 / 최대</th><td className="num">{fmtPct(s.minRate, 3)} / {fmtPct(s.maxRate, 3)}</td></tr>
              <tr><th>평균 참가업체</th><td className="num">{s.meanBidders === null ? "-" : s.meanBidders.toFixed(1)}</td></tr>
              <tr><th>데이터 출처</th><td>{s.sources.join(", ")}</td></tr>
            </tbody></table>
          </div>
          <div className="section">
            <h2>낙찰률 분포 (0.5%p 구간)</h2>
            <table className="sumtable"><tbody>{s.buckets.map((b) => <tr key={b.label}><th style={{ width: 120 }} className="num">{b.label}</th><td className="num" style={{ width: 40 }}>{b.count}</td><td><div className="bar" style={{ width: `${(b.count / max) * 100}%` }} aria-hidden="true" /></td></tr>)}</tbody></table>
          </div>
        </div>
      )}
      <DataTable id="bidresults" exportName="개찰결과" cols={cols} rows={rows} rowKey={(r) => r.bidNo} views={false} maxHeight="40vh" />
    </div>
  );
}

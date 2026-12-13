import { useMemo } from "react";
import { calcConstruction, defaultConstructionRates } from "../../core/construction";
import { breakEvenBid, fmtPct, fmtWon } from "../../core/money";
import type { ConstructionEstimate, Notice } from "../../core/types";
import { validateConstruction } from "../../core/validate";
import { NumInput, Term, Won, DelBtn } from "../components";
import { uid } from "../state";
import { IssueList } from "./shared";

export function ConstructionEditor({ est, notice, edit }: { est: ConstructionEstimate; notice: Notice | null; edit: (fn: (e: ConstructionEstimate) => void) => void }) {
  const r = useMemo(() => calcConstruction(est), [est]);
  const issues = useMemo(() => validateConstruction(est, r, notice), [est, r, notice]);
  const lowerLine = notice?.basePrice && notice.lowerRate ? Math.ceil((notice.basePrice * notice.lowerRate) / 100) : null;
  const setLine = (i: number, patch: Partial<ConstructionEstimate["lines"][number]>) => edit((e) => { Object.assign(e.lines[i], patch); });

  return (
    <div className="section" style={{ gap: 12 }}>
      <BidStrip
        total={r.total} own={r.ownCost} bid={est.bidAmount} profit={r.bid?.profit ?? null} rate={r.bid?.profitRate ?? null}
        breakEven={r.ownCost !== null ? breakEvenBid(r.ownCost) : null} lowerLine={lowerLine} incomplete={r.unknownLines.length + r.missingRates.length + (r.empty ? 1 : 0)}
        onBid={(v) => edit((e) => { e.bidAmount = v; })}
      />
      <div className="grid-cost">
        <div className="section">
          <div className="section-head">
            <h2>물량내역 <span className="small muted">수량 × 단가(재료·노무·경비). 빈 칸은 <Term k="원가 미확인">미확인</Term></span></h2>
            <div className="toolbar">
              <button className="btn sm" onClick={() => edit((e) => { e.lines.push({ id: uid("l"), name: "", spec: "", unit: "식", qty: null, material: null, labor: null, expense: null }); })}>행 추가</button>
            </div>
          </div>
          <div className="dt-wrap" style={{ maxHeight: "calc(100vh - 330px)" }}>
            <table className="dt" style={{ width: 1110 }}>
              <colgroup>{[36, 150, 118, 46, 66, 84, 84, 78, 96, 96, 88, 104, 64].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead><tr><th className="num">No</th><th>품명</th><th>규격</th><th>단위</th><th className="num">수량</th><th className="num">재료비 단가</th><th className="num">노무비 단가</th><th className="num">경비 단가</th><th className="num">재료비</th><th className="num">노무비</th><th className="num">경비</th><th className="num">합계</th><th>행</th></tr></thead>
              <tbody>
                {est.lines.map((l, i) => {
                  const a = r.lineAmounts[l.id];
                  return (
                    <tr key={l.id}>
                      <td className="num muted">{i + 1}</td>
                      <td className="edit"><input value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} aria-label={`${i + 1}행 품명`} placeholder="품명" /></td>
                      <td className="edit"><input value={l.spec} onChange={(e) => setLine(i, { spec: e.target.value })} aria-label={`${i + 1}행 규격`} /></td>
                      <td className="edit"><input value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} aria-label={`${i + 1}행 단위`} /></td>
                      <td className="edit"><NumInput value={l.qty} onChange={(v) => setLine(i, { qty: v })} ariaLabel={`${i + 1}행 수량`} /></td>
                      <td className="edit"><NumInput value={l.material} onChange={(v) => setLine(i, { material: v })} ariaLabel={`${i + 1}행 재료비 단가`} /></td>
                      <td className="edit"><NumInput value={l.labor} onChange={(v) => setLine(i, { labor: v })} ariaLabel={`${i + 1}행 노무비 단가`} /></td>
                      <td className="edit"><NumInput value={l.expense} onChange={(v) => setLine(i, { expense: v })} ariaLabel={`${i + 1}행 경비 단가`} /></td>
                      <td className="num"><Won n={a?.material} /></td>
                      <td className="num"><Won n={a?.labor} /></td>
                      <td className="num"><Won n={a?.expense} /></td>
                      <td className="num"><b><Won n={a?.sum} /></b></td>
                      <td><DelBtn label={`물량 ${i + 1}행`} onDelete={() => edit((e) => { e.lines.splice(i, 1); })} /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td /><td>직접비 계 {r.unknownLines.length ? `(확인된 행만)` : ""}</td><td /><td /><td /><td /><td /><td /><td className="num">{fmtWon(r.direct.material)}</td><td className="num">{fmtWon(r.direct.labor)}</td><td className="num">{fmtWon(r.direct.expense)}</td><td className="num">{fmtWon(r.direct.material + r.direct.labor + r.direct.expense)}</td><td /></tr></tfoot>
            </table>
          </div>
        </div>
        <div className="section">
          <div className="section-head"><h2>원가 집계</h2><button className="btn sm" onClick={() => edit((e) => { e.rates = defaultConstructionRates(); })} title="요율을 기본값으로">요율 기본값</button></div>
          <table className="sumtable">
            <tbody>
              <tr><th>재료비</th><td /><td className="num">{fmtWon(r.direct.material)}</td></tr>
              <tr><th>직접노무비</th><td /><td className="num">{fmtWon(r.direct.labor)}</td></tr>
              <tr><th>직접경비</th><td /><td className="num">{fmtWon(r.direct.expense)}</td></tr>
              {r.indirect.map((row, i) => (
                <tr key={row.key}>
                  <th title={`기준: ${row.basisLabel} ${fmtWon(row.base)}원\n${est.rates[i]?.source ?? ""}`}><Term k={row.label}>{row.label}</Term></th>
                  <td style={{ width: 86 }} className="edit"><span style={{ display: "flex", alignItems: "center", gap: 2 }}><NumInput className="in" value={est.rates[i].rate} allowNull={false} onChange={(v) => edit((e) => { e.rates[i].rate = v ?? 0; })} ariaLabel={`${row.label} 요율`} />%</span></td>
                  <td className="num">{fmtWon(row.amount)}</td>
                </tr>
              ))}
              <tr className="total"><th><Term k="순공사원가" /></th><td /><td className="num">{fmtWon(r.netCost)}</td></tr>
              <tr className="total"><th>공급가액</th><td className="small muted">원가계산</td><td className="num"><Won n={r.supply} unknown="산출 불가" /></td></tr>
              <tr><th>부가세</th><td className="small muted">10%</td><td className="num"><Won n={r.vat} unknown="산출 불가" /></td></tr>
              <tr className="total"><th>총액</th><td /><td className="num"><Won n={r.total} unknown="산출 불가" /></td></tr>
              <tr><th><Term k="실행원가" /></th><td className="small muted">이윤 제외</td><td className="num"><Won n={r.ownCost} unknown="산출 불가" /></td></tr>
            </tbody>
          </table>
          <p className="small muted">요율 기본값은 참고용입니다. 발주처 원가계산 기준·연도별 고시 요율로 바꾸십시오.</p>
          <h2>누락·불일치 점검</h2>
          <IssueList issues={issues} />
        </div>
      </div>
    </div>
  );
}

/** 투찰 요약 띠: 값이 바뀌면 즉시 다시 계산된다. */
export function BidStrip(p: { total: number | null; own: number | null; bid: number | null; profit: number | null; rate: number | null; breakEven: number | null; lowerLine: number | null; incomplete: number; onBid: (v: number | null) => void }) {
  return (
    <div className="strip" aria-live="polite">
      <div><span className="k">산출 총액(부가세 포함)</span><span className="val">{p.total === null ? <span className="unknown">산출 불가</span> : fmtWon(p.total)}</span></div>
      <div><span className="k"><Term k="실행원가" /></span><span className="val">{p.own === null ? <span className="unknown">{p.incomplete ? `미확인 ${p.incomplete}건` : "산출 불가"}</span> : fmtWon(p.own)}</span></div>
      <div><label htmlFor="bid-in"><Term k="투찰액" />(부가세 포함)</label><NumInputBid value={p.bid} onChange={p.onBid} /></div>
      <div><span className="k"><Term k="예상 이익" /></span><span className="val">{p.profit === null ? <span className="muted small">{p.own === null ? "원가 확정 필요" : "투찰액 입력 필요"}</span> : <Won n={p.profit} signed />}</span></div>
      <div><span className="k">이익률(공급가 대비)</span><span className="val">{p.rate === null ? "-" : <span className={p.rate < 0 ? "neg" : undefined}>{fmtPct(p.rate)}</span>}</span></div>
      <div><span className="k"><Term k="손익분기" /> 투찰액</span><span className="val">{p.breakEven === null ? "-" : fmtWon(p.breakEven)}</span></div>
      <div><span className="k"><Term k="낙찰하한 참고선" /></span><span className="val">{p.lowerLine === null ? <span className="muted small">공고값 없음</span> : fmtWon(p.lowerLine)}</span></div>
    </div>
  );
}
function NumInputBid({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return <span id="bid-in" style={{ display: "block" }}><NumInput value={value} onChange={onChange} placeholder="입력" ariaLabel="투찰액" integer /></span>;
}

import { useMemo } from "react";
import { breakEvenBid, fmtWon } from "../../core/money";
import { calcService } from "../../core/service";
import type { Deliverable, Notice, ServiceEstimate } from "../../core/types";
import { validateService } from "../../core/validate";
import { NumInput, Term, Won, DelBtn } from "../components";
import { uid } from "../state";
import { BidStrip } from "./Construction";
import { IssueList } from "./shared";

const STATUSES: Deliverable["status"][] = ["예정", "작성중", "제출", "승인"];

export function ServiceEditor({ est, notice, edit }: { est: ServiceEstimate; notice: Notice | null; edit: (fn: (e: ServiceEstimate) => void) => void }) {
  const r = useMemo(() => calcService(est), [est]);
  const issues = useMemo(() => validateService(est, r, notice), [est, r, notice]);
  return (
    <div className="section" style={{ gap: 12 }}>
      <BidStrip total={r.total} own={r.ownCost} bid={est.bidAmount} profit={r.bid?.profit ?? null} rate={r.bid?.profitRate ?? null}
        breakEven={r.ownCost !== null ? breakEvenBid(r.ownCost) : null} lowerLine={notice?.basePrice && notice.lowerRate ? Math.ceil((notice.basePrice * notice.lowerRate) / 100) : null}
        incomplete={r.unknown.length} onBid={(v) => edit((e) => { e.bidAmount = v; })} />
      <div className="grid-cost">
        <div className="section">
          <div className="section-head">
            <h2>투입 인력 <span className="small muted">인원 × 시간 × 시간단가 = <Term k="직접인건비" /></span></h2>
            <div className="toolbar">
              <label className="small">수행 기간 <NumInput className="in w-56" value={est.months} onChange={(v) => edit((e) => { e.months = v; })} ariaLabel="수행 기간(개월)" /> 개월</label>
              <button className="btn sm" onClick={() => edit((e) => { e.staff.push({ id: uid("s"), role: "", grade: "", headcount: 1, hours: null, rate: null }); })}>인력 추가</button>
            </div>
          </div>
          <div className="dt-wrap">
            <table className="dt" style={{ width: "100%", minWidth: 720 }}>
              <colgroup>{[150, 90, 70, 90, 110, 130, 64].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead><tr><th>역할</th><th>등급</th><th className="num">인원</th><th className="num">1인 시간</th><th className="num">시간단가</th><th className="num">금액</th><th>행</th></tr></thead>
              <tbody>{est.staff.map((s, i) => (
                <tr key={s.id}>
                  <td className="edit"><input value={s.role} onChange={(e) => edit((x) => { x.staff[i].role = e.target.value; })} aria-label="역할" placeholder="역할" /></td>
                  <td className="edit"><input value={s.grade} onChange={(e) => edit((x) => { x.staff[i].grade = e.target.value; })} aria-label="등급" /></td>
                  <td className="edit"><NumInput value={s.headcount} onChange={(v) => edit((x) => { x.staff[i].headcount = v; })} ariaLabel="인원" /></td>
                  <td className="edit"><NumInput value={s.hours} onChange={(v) => edit((x) => { x.staff[i].hours = v; })} ariaLabel="1인 투입시간" /></td>
                  <td className="edit"><NumInput value={s.rate} onChange={(v) => edit((x) => { x.staff[i].rate = v; })} ariaLabel="시간단가" /></td>
                  <td className="num"><Won n={r.staffAmounts[s.id]} /></td>
                  <td><DelBtn label={`인력 ${i + 1}행`} onDelete={() => edit((x) => { x.staff.splice(i, 1); })} /></td>
                </tr>))}
              </tbody>
              <tfoot><tr><td>계</td><td /><td /><td className="num">{r.totalHours.toLocaleString("ko-KR")}h</td><td /><td className="num">{fmtWon(r.labor)}</td><td /></tr></tfoot>
            </table>
          </div>
          <div className="section-head"><h2>직접경비</h2><button className="btn sm" onClick={() => edit((e) => { e.expenses.push({ id: uid("e"), name: "", qty: null, unitPrice: null }); })}>경비 추가</button></div>
          <div className="dt-wrap">
            <table className="dt" style={{ width: "100%", minWidth: 600 }}>
              <colgroup>{[220, 80, 120, 130, 64].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead><tr><th>항목</th><th className="num">수량</th><th className="num">단가</th><th className="num">금액</th><th>행</th></tr></thead>
              <tbody>{est.expenses.map((x, i) => (
                <tr key={x.id}>
                  <td className="edit"><input value={x.name} onChange={(e) => edit((s) => { s.expenses[i].name = e.target.value; })} aria-label="경비 항목" /></td>
                  <td className="edit"><NumInput value={x.qty} onChange={(v) => edit((s) => { s.expenses[i].qty = v; })} ariaLabel="수량" /></td>
                  <td className="edit"><NumInput value={x.unitPrice} onChange={(v) => edit((s) => { s.expenses[i].unitPrice = v; })} ariaLabel="단가" /></td>
                  <td className="num"><Won n={r.expenseAmounts[x.id]} /></td>
                  <td><DelBtn label={`경비 ${i + 1}행`} onDelete={() => edit((s) => { s.expenses.splice(i, 1); })} /></td>
                </tr>))}
              </tbody>
            </table>
          </div>
          <div className="section-head"><h2>과업 산출물</h2><button className="btn sm" onClick={() => edit((e) => { e.deliverables.push({ id: uid("d"), name: "", due: "", status: "예정" }); })}>산출물 추가</button></div>
          <div className="dt-wrap">
            <table className="dt" style={{ width: "100%", minWidth: 600 }}>
              <colgroup>{[260, 160, 110, 64].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead><tr><th>산출물</th><th>제출 시점</th><th>상태</th><th>행</th></tr></thead>
              <tbody>{est.deliverables.map((d, i) => (
                <tr key={d.id}>
                  <td className="edit"><input value={d.name} onChange={(e) => edit((s) => { s.deliverables[i].name = e.target.value; })} aria-label="산출물" /></td>
                  <td className="edit"><input value={d.due} onChange={(e) => edit((s) => { s.deliverables[i].due = e.target.value; })} aria-label="제출 시점" placeholder="예: 착수 후 30일" /></td>
                  <td className="edit"><select value={d.status} onChange={(e) => edit((s) => { s.deliverables[i].status = e.target.value as Deliverable["status"]; })} aria-label="상태">{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></td>
                  <td><DelBtn label={`산출물 ${i + 1}행`} onDelete={() => edit((s) => { s.deliverables.splice(i, 1); })} /></td>
                </tr>))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="section">
          <h2>원가 집계</h2>
          <table className="sumtable"><tbody>
            <tr><th><Term k="직접인건비" /></th><td /><td className="num">{fmtWon(r.labor)}</td></tr>
            <tr><th><Term k="제경비" /></th><td style={{ width: 86 }} className="edit"><span style={{ display: "flex", alignItems: "center", gap: 2 }}><NumInput className="in" value={est.overheadRate} allowNull={false} onChange={(v) => edit((e) => { e.overheadRate = v ?? 0; })} ariaLabel="제경비율" />%</span></td><td className="num">{fmtWon(r.overhead)}</td></tr>
            <tr><th><Term k="기술료" /></th><td className="edit"><span style={{ display: "flex", alignItems: "center", gap: 2 }}><NumInput className="in" value={est.techFeeRate} allowNull={false} onChange={(v) => edit((e) => { e.techFeeRate = v ?? 0; })} ariaLabel="기술료율" />%</span></td><td className="num">{fmtWon(r.techFee)}</td></tr>
            <tr><th>직접경비</th><td /><td className="num">{fmtWon(r.expense)}</td></tr>
            <tr className="total"><th>공급가액</th><td /><td className="num"><Won n={r.supply} unknown="산출 불가" /></td></tr>
            <tr><th>부가세</th><td className="small muted">10%</td><td className="num"><Won n={r.vat} unknown="산출 불가" /></td></tr>
            <tr className="total"><th>총액</th><td /><td className="num"><Won n={r.total} unknown="산출 불가" /></td></tr>
            <tr><th><Term k="실행원가" /></th><td className="small muted">기술료 제외</td><td className="num"><Won n={r.ownCost} unknown="산출 불가" /></td></tr>
          </tbody></table>
          <p className="small muted">제경비 110~120%, 기술료 20~40%는 엔지니어링 대가 기준의 통상 범위입니다. 발주처 기준으로 확인하십시오.</p>
          <h2>누락·불일치 점검</h2>
          <IssueList issues={issues} />
        </div>
      </div>
    </div>
  );
}

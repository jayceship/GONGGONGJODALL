import type { Check } from "../../core/eligibility";
import { remedies } from "../../core/remedy";
import type { Notice } from "../../core/types";
import { useApp } from "../state";
import type { Issue } from "../../core/validate";

export function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <ul className="issues"><li>점검 항목 없음 — 누락·불일치가 발견되지 않았습니다.</li></ul>;
  const order = { 오류: 0, 경고: 1, 참고: 2 } as const;
  return (
    <ul className="issues">
      {[...issues].sort((a, b) => order[a.level] - order[b.level]).map((i, k) => (
        <li key={k}><span className={`lv ${i.level}`}>{i.level}</span><b style={{ whiteSpace: "nowrap" }}>{i.target}</b><span>{i.msg}</span></li>
      ))}
    </ul>
  );
}

/** 미충족·확인필요 자격의 보완 안내 */
export function RemedyList({ n, checks, compact }: { n: Notice; checks: Check[]; compact?: boolean }) {
  const { db, today } = useApp();
  const list = remedies(n, db.company, checks, today);
  if (!list.length) return <p className="small muted">보완할 자격 항목이 없습니다.</p>;
  return (
    <div className="remedy" aria-label="자격 보완 안내">
      <h3>보완 안내 <span className="small muted">회사 정보·공고 조건 기준. 공고가 허용하지 않는 보완은 '불가'</span></h3>
      <ul>
        {list.map((r) => (
          <li key={r.key}>
            <div className="rh"><b>{r.label}</b><span className={`v ${r.feasibility === "불가" ? "bad" : r.feasibility === "가능" ? "ok" : r.feasibility === "확인" ? "none" : "warn"}`}>{r.feasibility === "조건부" ? "조건부 가능" : r.feasibility === "확인" ? "원문·정보 확인 먼저" : r.feasibility}</span></div>
            <ol>{(compact ? r.actions.slice(0, 2) : r.actions).map((a, i) => <li key={i}>{a}</li>)}</ol>
          </li>
        ))}
      </ul>
    </div>
  );
}

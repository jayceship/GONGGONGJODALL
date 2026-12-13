import { useMemo, useState } from "react";
import { attendanceKey, checkEligibility, overall, type Check } from "../../core/eligibility";
import { extractRequirements } from "../../core/extract";
import { projectFromNotice } from "../../core/projects";
import type { Company } from "../../core/types";
import { noticeConsistency } from "../../core/validate";
import { RemedyList } from "./shared";
import { extractFacts, type TextFacts } from "../../core/filters";
import { Crumbs, Empty, Next, Term, V, Won, dday } from "../components";
import { uid, useApp } from "../state";

const TERM_BY_KEY: Record<Check["key"], string> = { licenses: "면허", region: "지역 제한", performance: "실적", briefing: "현장설명", jointVenture: "공동수급", deadline: "입찰 마감" };

/** 자격 근거 페이지: 공고 원문과 판정을 나란히 놓고, 판정 대상 기업을 바꿔 볼 수 있다. */
export function NoticeDetail({ id }: { id: string }) {
  const { db, today, now, nav, update, toast } = useApp();
  const n = db.notices.find((x) => x.id === id);
  const [who, setWho] = useState("self");
  const [focus, setFocus] = useState<string | null>(null);
  const companies: { id: string; label: string; c: Company }[] = useMemo(() => [
    { id: "self", label: `${db.company.name || "우리 회사"} (등록 정보)`, c: db.company },
    ...db.company.jvPartners.map((p, i) => ({ id: `jv${i}`, label: `${p.name} (공동수급 협력사)`, c: { name: p.name, region: p.region, licenses: p.licenses.map((l) => ({ name: l })), performance: [], jvPartners: [] } as Company })),
  ], [db.company]);
  if (!n) return <div className="page"><Empty title="공고를 찾을 수 없습니다" action={<button className="btn" onClick={() => nav({ page: "notices" })}>공고 목록으로</button>} /></div>;
  const comp = companies.find((c) => c.id === who)?.c ?? db.company;
  const checks = checkEligibility(n, comp, now);
  const verdict = overall(checks);
  const x = extractRequirements(n.text);
  const consistency = noticeConsistency(n, x);
  const proj = db.projects.find((p) => p.noticeId === n.id);
  const evid = new Set(Object.values(n.req.evidence ?? {}));
  const focusLine = focus ? n.req.evidence?.[focus] : null;

  const startProject = () => {
    if (proj) { nav({ page: "project", id: proj.id }); return; }
    const pid = uid("P");
    update((d) => { d.projects.push(projectFromNotice(n, pid, new Date().toISOString())); });
    toast("원가 검토를 시작했습니다.");
    nav({ page: "project", id: pid });
  };
  const nextText = verdict === "불충족"
    ? `불충족 항목(${checks.filter((c) => c.status === "불충족").map((c) => c.label).join(", ")})이 있어 단독 참가가 어렵습니다. 공동수급 가능 여부를 보거나 다른 공고를 검토하십시오.`
    : verdict === "확인필요"
      ? `확인필요: ${checks.filter((c) => c.status === "확인필요").map((c) => `${c.label}(${c.next})`).join(", ")}. 확인 후 원가 검토로 넘어가십시오.`
      : "모든 항목 충족. 원가 검토를 시작하십시오.";

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <Crumbs items={[{ label: "공고 목록", onClick: () => nav({ page: "notices" }) }, { label: "자격 근거" }]} />
          <h1 style={{ whiteSpace: "normal" }}>{n.title}</h1>
          <p className="sub">{n.bidNo} / {n.org}{n.demandOrg ? ` / 수요: ${n.demandOrg}` : ""} / 마감 {n.closeAt?.replace("T", " ") ?? "미확인"} ({dday(n.closeAt, today).text})</p>
        </div>
        <div className="toolbar">
          <label className="field">판정 대상 기업
            <select className="in" value={who} onChange={(e) => setWho(e.target.value)}>{companies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          </label>
          <button className="btn primary" style={{ alignSelf: "flex-end" }} onClick={startProject}>{proj ? "원가 검토 열기" : "원가 검토 시작"}</button>
        </div>
      </div>
      <Next>종합 판정 <V v={verdict} /> — {nextText}</Next>
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="section">
          <div className="section-head"><h2>판정과 근거</h2><span className="small muted">행을 누르면 오른쪽 원문 위치가 강조됩니다</span></div>
          <div className="dt-wrap">
            <table className="dt" style={{ width: "100%" }}>
              <colgroup><col style={{ width: 92 }} /><col style={{ width: 82 }} /><col /><col /></colgroup>
              <thead><tr><th>항목</th><th>판정</th><th>요구(원문 근거)</th><th>회사 근거 / 다음 행동</th></tr></thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.key} className={focus === c.key ? "sel" : ""} onClick={() => setFocus(c.key)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setFocus(c.key)} style={{ cursor: "pointer" }}>
                    <td><Term k={TERM_BY_KEY[c.key]}>{c.label}</Term></td>
                    <td><V v={c.status} /></td>
                    <td style={{ whiteSpace: "normal", padding: "5px 8px" }}><div>{c.requirement}</div><div className="ev" style={{ marginTop: 3 }}>{c.evidence}</div></td>
                    <td style={{ whiteSpace: "normal", padding: "5px 8px" }}><div>{c.basis}</div><div className="small muted" style={{ marginTop: 3 }}>다음: {c.next}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {n.req.briefing?.mandatory && (
            <div className="toolbar" role="group" aria-label="현장설명 참석 등록" style={{ marginTop: 8 }}>
              <span className="small">현장설명 참석 — <b>{attendanceKey(comp)}</b></span>
              {([[undefined, "미등록"], [true, "참석 완료"], [false, "미참석"]] as const).map(([v, l]) => (
                <label key={l} className="small"><input type="radio" name="brief-att" checked={n.briefingAttendance?.[attendanceKey(comp)] === v} onChange={() => update((d) => {
                  const t = d.notices.find((x) => x.id === n.id)!;
                  const m = { ...(t.briefingAttendance ?? {}) };
                  if (v === undefined) delete m[attendanceKey(comp)]; else m[attendanceKey(comp)] = v;
                  t.briefingAttendance = m;
                })} /> {l}</label>
              ))}
              <span className="small muted">판정 대상 기업마다 따로 기록합니다</span>
            </div>
          )}
          <RemedyList n={n} checks={checks} />
          <h2 style={{ marginTop: 6 }}>원문 추출 조건 <span className="small muted">필터에 쓰이는 값과 근거 문장. 빈 값은 확인필요</span></h2>
          <FactTable n={n} />
          <h2 style={{ marginTop: 6 }}>금액·일정</h2>
          <dl className="kv">
            <dt><Term k="추정가격" /></dt><dd><Won n={n.budget ?? null} />원</dd>
            <dt><Term k="기초금액" /></dt><dd><Won n={n.basePrice ?? null} />원</dd>
            <dt><Term k="낙찰하한율" /></dt><dd>{n.lowerRate ? `${n.lowerRate}%` : <span className="unknown">미확인</span>}</dd>
            <dt>계약 방법</dt><dd>{n.contractMethod ?? "-"}</dd>
            <dt>출처</dt><dd>{n.source}{n.url ? <> / <span className="small">{n.url}</span></> : null}</dd>
          </dl>
          <h2 style={{ marginTop: 6 }}>목록값과 원문 대조</h2>
          <ul className="issues">
            {consistency.length === 0 ? <li>목록값과 원문 추출값이 일치합니다.</li> : consistency.map((i, k) => <li key={k}><span className={`lv ${i.level}`}>{i.level}</span><b>{i.target}</b><span>{i.msg}</span></li>)}
          </ul>
          {n.items?.length ? (
            <>
              <h2 style={{ marginTop: 6 }}>요구 품목 (<Term k="동일 상품">동일 상품</Term>만 인정)</h2>
              <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}><thead><tr><th>품명</th><th>제조사</th><th>모델</th><th>규격</th><th>포장</th><th className="num">수량</th></tr></thead>
                <tbody>{n.items.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.maker}</td><td>{i.model}</td><td>{i.spec}</td><td>{i.packUnit}</td><td className="num">{i.qty}</td></tr>)}</tbody></table></div>
            </>
          ) : null}
        </div>
        <div className="section">
          <div className="section-head"><h2>공고 원문</h2><span className="small muted">노란 표시 = 판정에 쓴 문장</span></div>
          <div className="source" aria-label="공고 원문">
            {n.text.split(/\r?\n/).map((line, i) => {
              const hit = [...evid].find((e) => e && line.includes(e.slice(0, Math.min(18, e.length))));
              return <div key={i}>{hit ? <mark className={focusLine && hit === focusLine ? "focus" : ""}>{line}</mark> : line || " "}</div>;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

const FACT_LABEL: [keyof TextFacts, string, (v: unknown) => string][] = [
  ["awardMethod", "낙찰방식", (v) => String(v)], ["deposit", "입찰보증금", (v) => (v === 0 ? "면제" : `${v}%`)], ["deliveryDays", "납기·기간", (v) => `${v}일`],
  ["siteVisit", "현장방문", (v) => (v ? "참석·방문 필요" : "없음")], ["install", "설치·배송", () => "조건 있음"], ["directProduction", "직접생산", (v) => (v ? "확인 요구" : "요구 없음")],
  ["makerLimit", "제조제한", () => "제조업체 한정"], ["certs", "인증", (v) => (v as string[]).join(", ")], ["detailCodes", "세부품명번호", (v) => (v as string[]).join(", ")], ["rebid", "재공고·유찰", (v) => (v ? "해당" : "표기 없음")],
];
function FactTable({ n }: { n: { text: string; title: string } }) {
  const f = extractFacts(n.text, n.title);
  return (
    <table className="sumtable">
      <tbody>{FACT_LABEL.map(([k, label, fmt]) => { const x = f[k]; return (
        <tr key={k}><th style={{ width: 96 }}>{label}</th><td style={{ width: 120 }}>{x ? fmt(x.value) : <span className="unknown">확인필요</span>}</td><td className="small muted">{x?.evidence ?? "원문에서 찾지 못함"}</td></tr>
      ); })}</tbody>
    </table>
  );
}

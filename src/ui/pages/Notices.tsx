import { useEffect, useMemo, useState } from "react";
import { activeFilterCount, applyFilters, deriveFacts, emptyFilter, recommend, type NoticeFilter } from "../../core/filters";
import { FilterPanel } from "./FilterPanel";
import { RemedyList } from "./shared";
import { checkEligibility, overall } from "../../core/eligibility";
import { extractRequirements } from "../../core/extract";
import { fmtKoreanUnit } from "../../core/money";
import { applyQuery, parseQuery } from "../../core/nlp";
import { projectFromNotice } from "../../core/projects";
import { KINDS, type Kind, type Notice, type Verdict } from "../../core/types";
import { readTextFile } from "../../platform";
import { Dialog, Next, Seg, StarIcon, Term, V, Won, dday } from "../components";
import { DataTable, type Col } from "../DataTable";
import { uid, useApp } from "../state";

const SRC_LABEL: Record<string, string> = { demo: "시연", g2b: "나라장터 API", csv: "CSV", text: "원문 분석", manual: "수동" };

export function NoticesPage({ query }: { query: string }) {
  const { db, today, now, update, nav, toast, user } = useApp();
  const fKey = `bidora-filter-${db.mode}-${user.id}`;
  const [f, setF] = useState<NoticeFilter>(() => { try { return { ...emptyFilter(), ...JSON.parse(localStorage.getItem(fKey) ?? "{}") }; } catch { return emptyFilter(); } });
  useEffect(() => { try { setF({ ...emptyFilter(), ...JSON.parse(localStorage.getItem(fKey) ?? "{}") }); } catch { setF(emptyFilter()); } }, [fKey]);
  const setFilter = (p: Partial<NoticeFilter>) => setF((cur) => { const n = { ...cur, ...p }; localStorage.setItem(fKey, JSON.stringify(n)); return n; });
  const [panel, setPanel] = useState(false);
  useEffect(() => { const h = () => setPanel(true); window.addEventListener("bidora:filters", h); return () => window.removeEventListener("bidora:filters", h); }, []);
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [verdict, setVerdict] = useState<"all" | Verdict>("all");
  const [starOnly, setStarOnly] = useState(false);
  const [sel, setSel] = useState<string | null>(db.notices[0]?.id ?? null);
  const [addOpen, setAddOpen] = useState(false);

  const verdicts = useMemo(() => Object.fromEntries(db.notices.map((n) => [n.id, overall(checkEligibility(n, db.company, now))])), [db.notices, db.company, now]);
  const q = useMemo(() => parseQuery(query), [query]);
  const facts = useMemo(() => {
    const ctx = { company: db.company, today, now, bidResults: db.bidResults, projects: db.projects, db };
    return db.notices.map((n) => deriveFacts(n, ctx));
  }, [db, today, now]);
  const filtered = useMemo(() => applyFilters(facts, f, db.company), [facts, f, db.company]);
  const fmeta = useMemo(() => Object.fromEntries(filtered.map((x) => [x.notice.id, x])), [filtered]);
  const rows = useMemo(() => {
    let r = (query.trim() ? applyQuery(db.notices, q, today) : db.notices).filter((n) => fmeta[n.id]);
    if (kind !== "all") r = r.filter((n) => n.kind === kind);
    if (verdict !== "all") r = r.filter((n) => verdicts[n.id] === verdict);
    if (starOnly) r = r.filter((n) => n.starred);
    return r;
  }, [db.notices, q, query, kind, verdict, starOnly, verdicts, today, fmeta]);

  const openProject = (n: Notice) => {
    const existing = db.projects.find((p) => p.noticeId === n.id);
    if (existing) { nav({ page: "project", id: existing.id }); return; }
    const id = uid("P");
    update((d) => { d.projects.push(projectFromNotice(n, id, new Date().toISOString())); });
    toast(`원가 검토를 시작했습니다: ${n.title}`);
    nav({ page: "project", id });
  };
  const toggleStar = (n: Notice) => update((d) => { const x = d.notices.find((y) => y.id === n.id)!; x.starred = !x.starred; });

  const cols: Col<Notice>[] = [
    { key: "star", label: "관심", width: 54, value: (n) => (n.starred ? 1 : 0), render: (n) => <button className={`star ${n.starred ? "on" : ""}`} onClick={(e) => { e.stopPropagation(); toggleStar(n); }} aria-label={n.starred ? "관심 해제" : "관심 표시"} aria-pressed={!!n.starred}><StarIcon on={!!n.starred} /></button> },
    { key: "title", label: "공고명", width: 330, value: (n) => n.title },
    { key: "kind", label: "분야", width: 56, value: (n) => n.kind },
    { key: "verdict", label: "자격", width: 86, value: (n) => verdicts[n.id], render: (n) => <V v={verdicts[n.id]} /> },
    { key: "close", label: "마감", width: 74, value: (n) => dday(n.closeAt, today).n, num: true, render: (n) => { const d = dday(n.closeAt, today); return <span className={d.n !== null && d.n <= 3 ? "neg" : undefined}>{d.text}</span>; } },
    { key: "budget", label: "추정가격(원)", width: 124, num: true, value: (n) => n.budget ?? null, render: (n) => <Won n={n.budget ?? null} /> },
    { key: "org", label: "공고기관", width: 140, value: (n) => n.org },
    { key: "region", label: "지역", width: 120, value: (n) => n.region ?? "" },
    { key: "bidNo", label: "공고번호", width: 140, value: (n) => n.bidNo },
    { key: "src", label: "출처", width: 90, value: (n) => SRC_LABEL[n.source] ?? n.source },
    { key: "score", label: "추천점수", width: 84, num: true, value: (n) => fmeta[n.id]?.score ?? null, render: (n) => { const fx = fmeta[n.id]; if (!fx) return null; const r = recommend(fx.facts, db.company); return <span title={r.parts.map((p) => `${p.label} ${p.points}/${p.max} — ${p.reason}`).join("\n") + "\n(규칙 점수, 낙찰 가능성과 무관)"}>{r.score}</span>; } },
    { key: "unk", label: "확인필요 조건", width: 130, value: (n) => fmeta[n.id]?.unknownFilters.join(", ") ?? "", render: (n) => { const u = fmeta[n.id]?.unknownFilters ?? []; return u.length ? <span className="v warn" title="원문에 값이 없어 필터를 확인하지 못함">{u.join(", ")}</span> : null; } },
    { key: "memo", label: "메모", width: 180, value: (n) => n.memo ?? "" },
  ];

  const stars = db.notices.filter((n) => n.starred).length;
  const soon = db.notices.filter((n) => { const d = dday(n.closeAt, today).n; return d !== null && d >= 0 && d <= 3; }).length;
  const saveSearch = () => {
    const nf = activeFilterCount(f);
    if (!query.trim() && !nf) { toast("검색어나 상세 필터를 정한 뒤 저장하십시오.", true); return; }
    const name = [query.trim(), nf ? `상세 필터 ${nf}개` : ""].filter(Boolean).join(" + ");
    update((d) => { d.searches.push({ id: uid("SS"), name, query: query.trim(), alert: true, autoSource: false, lastSeen: rows.map((r) => r.id), filter: nf ? f : undefined }); });
    toast(`조건 저장: ${name} — 신규 공고가 수집되면 알림, 소싱 실행 대상으로 선택 가능`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>공고</h1><p className="sub">자유검색 결과와 회사 기준 자격 판정. 행을 열면 원문 대조 근거를 봅니다.</p></div>
        <div className="toolbar">
          <button className="btn" onClick={() => setAddOpen(true)}>공고 원문 붙여넣기</button>
          <button className="btn" onClick={() => nav({ page: "integrations" })}>수집·CSV 가져오기</button>
        </div>
      </div>
      <Next>{stars ? `관심 공고 ${stars}건` : "관심 공고 없음"}{soon ? `, 3일 내 마감 ${soon}건` : ""}. 자격이 <b>확인필요</b>인 공고는 열어서 원문 근거를 확인하고, 참가할 공고는 <b>원가 검토 시작</b>을 누르십시오.</Next>
      {query.trim() && (
        <div className="toolbar small">
          <span className="muted">검색 해석:</span>
          {q.explain.length ? q.explain.map((e) => <span key={e} className="ev">{e}</span>) : <span className="muted">조건 없음</span>}
          <button className="btn sm" onClick={saveSearch}>이 검색 저장·알림</button>
        </div>
      )}
      {panel && <FilterPanel f={f} set={setFilter} onSave={saveSearch} onClose={() => setPanel(false)} counts={{ shown: filtered.length, unknown: filtered.filter((x) => x.unknownFilters.length).length }} />}
      <DataTable
        id="notices"
        exportName="공고목록"
        cols={cols}
        rows={rows}
        rowKey={(n) => n.id}
        selected={sel}
        onSelect={(n) => setSel(n.id)}
        onOpen={(n) => nav({ page: "notice", id: n.id })}
        compare
        toolbar={
          <>
            <Seg label="분야" value={kind} onChange={setKind} options={[{ v: "all", l: "전체" }, ...KINDS.map((k) => ({ v: k, l: k }))]} />
            <Seg label="자격 판정" value={verdict} onChange={setVerdict} options={[{ v: "all", l: "자격 전체" }, { v: "충족", l: "충족" }, { v: "확인필요", l: "확인필요" }, { v: "불충족", l: "불충족" }]} />
            <label className="small"><input type="checkbox" checked={starOnly} onChange={(e) => setStarOnly(e.target.checked)} /> 관심만</label>
            <button className={`btn${activeFilterCount(f) ? " primary" : ""}`} onClick={() => setPanel((v) => !v)} aria-expanded={panel} title={user.shortcuts.filters}>상세 필터{activeFilterCount(f) ? ` ${activeFilterCount(f)}` : ""}</button>
          </>
        }
        renderCard={(n) => (
          <>
            <div className="row"><span>{n.kind} / {n.org}</span><V v={verdicts[n.id]} /></div>
            <div className="t" title={n.title}>{n.title}{n.starred ? " (관심)" : ""}</div>
            <div className="row"><span>추정 {fmtKoreanUnit(n.budget ?? null)}</span><span className="num">{dday(n.closeAt, today).text}</span></div>
          </>
        )}
        renderDetail={(n) => <NoticeBrief n={n} onOpen={() => nav({ page: "notice", id: n.id })} onProject={() => openProject(n)} />}
        empty={<div className="empty"><b>조건에 맞는 공고가 없습니다</b>{activeFilterCount(f) ? <>상세 필터 {activeFilterCount(f)}개 사용 중 — '원문에 없는 값도 포함'을 켜거나 <button className="btn sm" onClick={() => setFilter(emptyFilter())}>필터 초기화</button></> : "검색어를 줄이거나 분야·자격 필터를 전체로 바꾸십시오."}</div>}
      />
      <AddNoticeDialog open={addOpen} onClose={() => setAddOpen(false)} onSaved={(id) => { setSel(id); nav({ page: "notice", id }); }} />
    </div>
  );
}

function NoticeBrief({ n, onOpen, onProject }: { n: Notice; onOpen: () => void; onProject: () => void }) {
  const { db, today, now, update } = useApp();
  const checks = checkEligibility(n, db.company, now);
  const proj = db.projects.find((p) => p.noticeId === n.id);
  return (
    <>
      <div className="panel-head">
        <div style={{ minWidth: 0 }}><h2 style={{ whiteSpace: "normal" }}>{n.title}</h2><p className="small muted">{n.bidNo} / {n.org}</p></div>
      </div>
      <div className="panel-body">
        <div className="toolbar"><button className="btn primary" onClick={onProject}>{proj ? "원가 검토 열기" : "원가 검토 시작"}</button><button className="btn" onClick={onOpen}>자격 근거 보기</button></div>
        <dl className="kv">
          <dt><Term k="추정가격" /></dt><dd className="num" style={{ textAlign: "left" }}><Won n={n.budget ?? null} />원</dd>
          <dt><Term k="기초금액" /></dt><dd><Won n={n.basePrice ?? null} />원</dd>
          <dt>입찰 마감</dt><dd>{n.closeAt?.replace("T", " ") ?? <span className="unknown">미확인</span>} ({dday(n.closeAt, today).text})</dd>
          <dt>계약 방법</dt><dd>{n.contractMethod ?? "-"}</dd>
        </dl>
        <table className="sumtable">
          <tbody>{checks.map((c) => <tr key={c.key}><th style={{ width: 90 }}>{c.label}</th><td style={{ width: 86 }}><V v={c.status} /></td><td className="small">{c.basis}</td></tr>)}</tbody>
        </table>
        <RemedyList n={n} checks={checks} compact />
        <label className="field">관심 메모
          <textarea className="in" rows={3} value={n.memo ?? ""} onChange={(e) => update((d) => { d.notices.find((x) => x.id === n.id)!.memo = e.target.value; })} placeholder="판단 메모, 확인할 점" />
        </label>
      </div>
    </>
  );
}

/** 공고 원문(텍스트·첨부 .txt)을 분석해 공고로 등록. 추출값마다 근거 문장을 보여준다. */
export function AddNoticeDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const { update, toast } = useApp();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>("공사");
  const x = useMemo(() => extractRequirements(text), [text]);
  const save = () => {
    const id = uid("N");
    const t = title.trim() || text.split(/\r?\n/).find((l) => l.trim())?.trim() || "(제목 없음)";
    update((d) => {
      d.notices.unshift({ id, source: "text", kind, bidNo: id, title: t, org: "", closeAt: x.closeAt, budget: x.budget, basePrice: x.basePrice, lowerRate: x.lowerRate, req: x.req, text, fetchedAt: new Date().toISOString() });
    });
    toast("공고를 등록했습니다. 자격 판정과 원문 근거를 확인하십시오.");
    setText(""); setTitle(""); onClose(); onSaved(id);
  };
  return (
    <Dialog open={open} onClose={onClose} title="공고 원문 붙여넣기·첨부 분석" wide foot={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!text.trim()} onClick={save}>공고로 등록</button></>}>
      <div className="toolbar">
        <label className="field" style={{ flex: 1 }}>공고명(비우면 첫 줄 사용)<input className="in" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field">분야<Seg label="분야" value={kind} onChange={setKind} options={KINDS.map((k) => ({ v: k, l: k }))} /></label>
        <label className="btn" style={{ alignSelf: "flex-end" }}>텍스트 파일 열기<input type="file" accept=".txt,.csv,.md" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await readTextFile(f)); }} /></label>
      </div>
      <p className="small muted">HWP·PDF는 본문을 복사해 붙여넣으십시오(파일 직접 분석은 미지원).</p>
      <div className="grid2">
        <textarea className="in" rows={16} value={text} onChange={(e) => setText(e.target.value)} placeholder="공고문의 입찰참가자격·현장설명·공동수급·마감·금액 부분을 붙여넣으십시오." aria-label="공고 원문" />
        <div className="dt-wrap" style={{ maxHeight: 360 }}>
          <table className="dt" style={{ width: "100%" }}>
            <thead><tr><th style={{ width: 90 }}>항목</th><th style={{ width: 150 }}>추출값</th><th>원문 근거</th></tr></thead>
            <tbody>
              {x.fields.length === 0 && <tr><td colSpan={3} className="muted">추출된 항목 없음 — 붙여넣으면 바로 분석합니다</td></tr>}
              {x.fields.map((f) => <tr key={f.key}><td>{f.label}</td><td style={{ whiteSpace: "normal" }}>{f.value}</td><td style={{ whiteSpace: "normal" }} className="small">{f.evidence}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}

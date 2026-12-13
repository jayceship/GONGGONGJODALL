import type { ReactNode } from "react";
import { FILTER_DEFS, PLATFORM_OF, activeFilterCount, emptyFilter, type NoticeFilter, type Tri } from "../../core/filters";
import { REGIONS } from "../../core/extract";
import { KINDS, type Kind, type Verdict } from "../../core/types";
import { NumInput } from "../components";

const SRC_TAG: Record<string, string> = { "공고값": "공고", "원문 추출": "원문", "계산": "계산", "사용자 입력": "입력" };
const def = (key: string) => FILTER_DEFS.find((d) => d.key === key)!;
const AWARDS = ["적격심사", "최저가", "제한적최저가", "협상", "종합심사", "2단계"];
const REGION_NAMES = REGIONS.map(([full]) => full);

/** 미연동 플랫폼: 공고가 들어오지 않으므로 필터 결과가 비어 보일 수 있음을 알린다 */
const NOT_CONNECTED = ["한국전력 전자조달", "LH 전자조달", "학교장터(S2B)", "민간 입찰정보"];

function F({ k, children, wide }: { k: string; children: ReactNode; wide?: boolean }) {
  const d = def(k);
  return (
    <div className={`ff${wide ? " wide" : ""}`}>
      <div className="ff-l"><span>{d.label}</span><span className={`src s-${SRC_TAG[d.source]}`} title={`${d.source}: ${d.note}`}>{SRC_TAG[d.source]}</span></div>
      {children}
    </div>
  );
}
const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
function Chips<T extends string>({ value, options, onChange, label }: { value: T[]; options: T[]; onChange: (v: T[]) => void; label: string }) {
  return <div className="chips" role="group" aria-label={label}>{options.map((o) => <button key={o} type="button" className={`chip${value.includes(o) ? " on" : ""}`} aria-pressed={value.includes(o)} onClick={() => onChange(toggle(value, o))}>{o}</button>)}</div>;
}
function TriSel({ value, onChange, label, yes = "요구", no = "요구 없음" }: { value: Tri; onChange: (v: Tri) => void; label: string; yes?: string; no?: string }) {
  return <select className="in" value={value} onChange={(e) => onChange(e.target.value as Tri)} aria-label={label}><option value="any">상관없음</option><option value="required">{yes}</option><option value="notRequired">{no}</option></select>;
}
const words = (s: string) => s.split(/[,\s]+/).filter(Boolean);

export function FilterPanel({ f, set, onSave, onClose, counts }: { f: NoticeFilter; set: (p: Partial<NoticeFilter>) => void; onSave: () => void; onClose: () => void; counts: { shown: number; unknown: number } }) {
  return (
    <section className="filters" aria-label="상세 필터">
      <div className="section-head">
        <h2>상세 필터 <span className="small muted">{activeFilterCount(f)}개 사용 · 결과 {counts.shown}건{f.unknown === "include" && counts.unknown ? ` (확인필요 포함 ${counts.unknown}건)` : ""}</span></h2>
        <div className="toolbar">
          <label className="small"><input type="checkbox" checked={f.unknown === "include"} onChange={(e) => set({ unknown: e.target.checked ? "include" : "exclude" })} /> 원문에 없는 값(확인필요)도 결과에 포함</label>
          <button className="btn sm" onClick={() => set(emptyFilter())}>초기화</button>
          <button className="btn sm" onClick={onSave}>이 조건 저장</button>
          <button className="btn sm ghost" onClick={onClose}>닫기</button>
        </div>
      </div>
      <p className="small muted">출처 표시 — <b>공고</b>: 공고 목록값, <b>원문</b>: 공고 원문·첨부 텍스트에서 추출(근거 문장 보관), <b>계산</b>: 회사 정보·원가 검토·개찰 자료로 계산, <b>입력</b>: 사용자 입력. 미연동 플랫폼({NOT_CONNECTED.join(", ")})의 공고는 수집되지 않으므로 CSV·원문 붙여넣기로 넣은 것만 걸러집니다.</p>
      <div className="fgroup"><h3>기본</h3><div className="fgrid">
        <F k="text"><input className="in" value={f.text} onChange={(e) => set({ text: e.target.value })} placeholder="공고명·공고번호" aria-label="명칭·번호" /></F>
        <F k="platforms"><Chips label="플랫폼" value={f.platforms} options={[...new Set(Object.values(PLATFORM_OF))]} onChange={(v) => set({ platforms: v })} /></F>
        <F k="org"><input className="in" value={f.org} onChange={(e) => set({ org: e.target.value })} placeholder="공고·수요기관" aria-label="기관" /></F>
        <F k="kinds"><Chips<Kind> label="분야" value={f.kinds} options={[...KINDS]} onChange={(v) => set({ kinds: v })} /></F>
        <F k="joinRegions"><select className="in" multiple size={3} value={f.joinRegions} onChange={(e) => set({ joinRegions: [...e.target.selectedOptions].map((o) => o.value) })} aria-label="참가지역(여러 개는 Ctrl+클릭)">{REGION_NAMES.map((r) => <option key={r}>{r}</option>)}</select></F>
        <F k="workRegions"><select className="in" multiple size={3} value={f.workRegions} onChange={(e) => set({ workRegions: [...e.target.selectedOptions].map((o) => o.value) })} aria-label="수행지역(여러 개는 Ctrl+클릭)">{REGION_NAMES.map((r) => <option key={r}>{r}</option>)}</select></F>
        <F k="amount"><div className="range"><NumInput className="in" value={f.amountMin} onChange={(v) => set({ amountMin: v })} placeholder="이상" ariaLabel="금액 이상(원)" quiet /><span>~</span><NumInput className="in" value={f.amountMax} onChange={(v) => set({ amountMax: v })} placeholder="이하" ariaLabel="금액 이하(원)" quiet /></div></F>
        <F k="contractMethod"><input className="in" value={f.contractMethod} onChange={(e) => set({ contractMethod: e.target.value })} placeholder="예: 제한경쟁" aria-label="계약방식" /></F>
        <F k="awardMethods"><Chips label="낙찰방식" value={f.awardMethods} options={AWARDS} onChange={(v) => set({ awardMethods: v })} /></F>
        <F k="closeWithinDays"><div className="range"><NumInput className="in" value={f.closeWithinDays} onChange={(v) => set({ closeWithinDays: v })} placeholder="일" ariaLabel="마감 N일 이내" quiet /><span className="small">일 이내</span></div></F>
      </div></div>
      <div className="fgroup"><h3>자격·조건</h3><div className="fgrid">
        <F k="ownLicenseOnly"><label className="small"><input type="checkbox" checked={f.ownLicenseOnly} onChange={(e) => set({ ownLicenseOnly: e.target.checked })} /> 보유 면허로 참가 가능(공동수급 보완 포함)</label></F>
        <F k="performance"><select className="in" value={f.performance} onChange={(e) => set({ performance: e.target.value as NoticeFilter["performance"] })} aria-label="실적"><option value="any">상관없음</option><option value="met">충족</option><option value="notMet">불충족</option></select></F>
        <F k="verdicts"><Chips<Verdict> label="자격" value={f.verdicts} options={["충족", "확인필요", "불충족"]} onChange={(v) => set({ verdicts: v })} /></F>
        <F k="jointVenture"><select className="in" value={f.jointVenture} onChange={(e) => set({ jointVenture: e.target.value as NoticeFilter["jointVenture"] })} aria-label="공동수급"><option value="any">상관없음</option><option value="allowed">허용</option><option value="forbidden">불허</option></select></F>
        <F k="siteVisit"><TriSel label="현장방문" value={f.siteVisit} onChange={(v) => set({ siteVisit: v })} yes="참석·방문 필요" no="필요 없음" /></F>
        <F k="depositMax"><div className="range"><NumInput className="in" value={f.depositMax} onChange={(v) => set({ depositMax: v })} placeholder="%" ariaLabel="보증금 % 이하" quiet /><span className="small">% 이하</span></div></F>
        <F k="directProduction"><TriSel label="직접생산" value={f.directProduction} onChange={(v) => set({ directProduction: v })} /></F>
        <F k="makerLimit"><select className="in" value={f.makerLimit} onChange={(e) => set({ makerLimit: e.target.value as NoticeFilter["makerLimit"] })} aria-label="제조제한"><option value="any">상관없음</option><option value="limited">제조업체 한정</option><option value="none">제한 없음</option></select></F>
        <F k="cert"><input className="in" value={f.cert} onChange={(e) => set({ cert: e.target.value })} placeholder="KC, 우수조달 …" aria-label="인증" /></F>
        <F k="detailCode"><input className="in" value={f.detailCode} onChange={(e) => set({ detailCode: e.target.value.replace(/\D/g, "") })} placeholder="앞자리 일치" inputMode="numeric" aria-label="세부품명번호" /></F>
        <F k="deliveryMaxDays"><div className="range"><NumInput className="in" value={f.deliveryMaxDays} onChange={(v) => set({ deliveryMaxDays: v })} placeholder="일" ariaLabel="납기 N일 이하" quiet /><span className="small">일 이하</span></div></F>
        <F k="installDelivery"><TriSel label="설치배송" value={f.installDelivery} onChange={(v) => set({ installDelivery: v })} yes="설치·배송 조건 있음" no="없음" /></F>
      </div></div>
      <div className="fgroup"><h3>원가·경쟁</h3><div className="fgrid">
        <F k="costKnown"><select className="in" value={f.costKnown} onChange={(e) => set({ costKnown: e.target.value as NoticeFilter["costKnown"] })} aria-label="원가"><option value="any">상관없음</option><option value="known">산출됨</option><option value="unknown">미산출</option></select></F>
        <F k="profit"><div className="range"><NumInput className="in" value={f.profitMin} onChange={(v) => set({ profitMin: v })} placeholder="이익 원 이상" ariaLabel="예상 이익 원 이상" quiet /><NumInput className="in" value={f.profitRateMin} onChange={(v) => set({ profitRateMin: v })} placeholder="이익률 % 이상" ariaLabel="이익률 % 이상" quiet /></div></F>
        <F k="upfrontMax"><NumInput className="in" value={f.upfrontMax} onChange={(v) => set({ upfrontMax: v })} placeholder="원 이하" ariaLabel="선투자금 원 이하" quiet /></F>
        <F k="competitorsMax"><div className="range"><NumInput className="in" value={f.competitorsMax} onChange={(v) => set({ competitorsMax: v })} placeholder="업체 수" ariaLabel="과거 평균 참가업체 수 이하" quiet /><span className="small">이하</span></div></F>
        <F k="rebid"><select className="in" value={f.rebid} onChange={(e) => set({ rebid: e.target.value as NoticeFilter["rebid"] })} aria-label="유찰"><option value="any">상관없음</option><option value="only">재공고·유찰만</option><option value="exclude">제외</option></select></F>
        <F k="scoreMin"><div className="range"><NumInput className="in" value={f.scoreMin} onChange={(v) => set({ scoreMin: v })} placeholder="점" ariaLabel="추천점수 이상" quiet /><span className="small">점 이상(100점)</span></div></F>
      </div></div>
      <div className="fgroup"><h3>문구</h3><div className="fgrid">
        <F k="words" wide><div className="range"><input className="in" defaultValue={f.include.join(" ")} onBlur={(e) => set({ include: words(e.target.value) })} placeholder="포함어(모두 포함, 띄어쓰기 구분)" aria-label="포함어" /><input className="in" defaultValue={f.exclude.join(" ")} onBlur={(e) => set({ exclude: words(e.target.value) })} placeholder="제외어(하나라도 있으면 제외)" aria-label="제외어" /></div></F>
        <F k="bodyText" wide><input className="in" value={f.bodyText} onChange={(e) => set({ bodyText: e.target.value })} placeholder="공고 원문·첨부 텍스트 안에서만 검색" aria-label="첨부본문" /></F>
      </div></div>
    </section>
  );
}

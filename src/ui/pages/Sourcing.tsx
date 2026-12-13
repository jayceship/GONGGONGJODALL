import { useState } from "react";
import { parseCsv } from "../../core/csv";
import { FILE_KIND_LABEL, TARGET_LABEL, runSourcing, sourcingTargets, syncSupplierFile, type Change, type FileKind, type StockScope, type TargetSel } from "../../core/catalog";
import { checkEligibility, overall } from "../../core/eligibility";
import { fmtWon } from "../../core/money";
import type { Offer, QuoteRequest, Supplier } from "../../core/types";
import { readTextFile } from "../../platform";
import { Dialog, Empty, Next, NumInput, V, Won } from "../components";
import { DataTable, type Col } from "../DataTable";
import { uid, useApp } from "../state";

/** 공급처·제안 관리: 가격·재고·납기·증빙·가격이력을 기록한다. */
export function SourcingPage() {
  const { db, update, toast } = useApp();
  const [tab, setTab] = useState<"offers" | "suppliers" | "quotes">("offers");
  const [sel, setSel] = useState<string | null>(db.offers[0]?.id ?? null);
  const sup = (id: string) => db.suppliers.find((s) => s.id === id);

  const offerCols: Col<Offer>[] = [
    { key: "sup", label: "공급처", width: 130, value: (o) => sup(o.supplierId)?.name ?? o.supplierId },
    { key: "maker", label: "제조사", width: 110, value: (o) => o.maker },
    { key: "model", label: "모델", width: 100, value: (o) => o.model },
    { key: "spec", label: "규격", width: 130, value: (o) => o.spec },
    { key: "pack", label: "포장단위", width: 76, value: (o) => o.packUnit },
    { key: "price", label: "단가(원)", width: 100, num: true, value: (o) => o.unitPrice, render: (o) => <Won n={o.unitPrice} /> },
    { key: "vat", label: "부가세", width: 60, value: (o) => (o.vatIncluded ? "포함" : "별도") },
    { key: "status", label: "상태", width: 76, value: (o) => o.status, render: (o) => <span className={o.status === "판매중" ? "v ok" : o.status === "품절" ? "v bad" : "v warn"}>{o.status}</span> },
    { key: "stock", label: "재고", width: 64, num: true, value: (o) => o.stock, render: (o) => (o.stock === null ? <span className="unknown">미확인</span> : o.stock) },
    { key: "lead", label: "납기(일)", width: 70, num: true, value: (o) => o.leadDays, render: (o) => (o.leadDays === null ? <span className="unknown">미확인</span> : o.leadDays) },
    { key: "moq", label: "최소주문", width: 70, num: true, value: (o) => o.moq ?? null },
    { key: "docs", label: "증빙", width: 110, value: (o) => o.docs.join(", ") },
    { key: "hist", label: "가격이력", width: 70, num: true, value: (o) => o.priceHistory.length },
    { key: "checked", label: "확인일", width: 96, value: (o) => o.checkedAt ?? sup(o.supplierId)?.checkedAt ?? "" },
  ];
  const supCols: Col<Supplier>[] = [
    { key: "name", label: "공급처", width: 160, value: (s) => s.name },
    { key: "ship", label: "배송비(원)", width: 100, num: true, value: (s) => s.shippingFee, render: (s) => <Won n={s.shippingFee} /> },
    { key: "free", label: "무료배송 기준(원)", width: 130, num: true, value: (s) => s.freeShippingOver, render: (s) => (s.freeShippingOver === null ? <span className="muted">없음</span> : fmtWon(s.freeShippingOver)) },
    { key: "offers", label: "제안 수", width: 70, num: true, value: (s) => db.offers.filter((o) => o.supplierId === s.id).length },
    { key: "src", label: "출처", width: 70, value: (s) => s.source },
    { key: "checked", label: "확인일", width: 96, value: (s) => s.checkedAt ?? "" },
  ];
  const quoteCols: Col<QuoteRequest>[] = [
    { key: "proj", label: "프로젝트", width: 260, value: (q) => db.projects.find((p) => p.id === q.projectId)?.title ?? q.projectId },
    { key: "sup", label: "공급처", width: 140, value: (q) => sup(q.supplierId)?.name ?? q.supplierId },
    { key: "status", label: "상태", width: 70, value: (q) => q.status },
    { key: "created", label: "작성", width: 130, value: (q) => q.createdAt.slice(0, 16).replace("T", " ") },
    { key: "approved", label: "승인", width: 130, value: (q) => q.approvedAt?.slice(0, 16).replace("T", " ") ?? "" },
  ];

  const [fileOpen, setFileOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const addOffer = () => {
    if (!db.suppliers.length) { toast("먼저 공급처를 추가하십시오.", true); setTab("suppliers"); return; }
    const id = uid("o");
    update((d) => { d.offers.unshift({ id, supplierId: d.suppliers[0].id, maker: "", model: "", spec: "", packUnit: "1개", unitPrice: null, vatIncluded: false, stock: null, status: "확인필요", leadDays: null, docs: [], priceHistory: [], checkedAt: new Date().toISOString().slice(0, 10) }); });
    setSel(id); setTab("offers");
  };
  const addSupplier = () => update((d) => { d.suppliers.push({ id: uid("s"), name: "새 공급처", shippingFee: null, freeShippingOver: null, source: "수동", checkedAt: new Date().toISOString().slice(0, 10) }); });

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>소싱</h1><p className="sub">공급처 제안(가격·재고·납기·증빙)과 가격이력. 원가 미확인은 0원이 아니라 미확인으로 남습니다.</p></div>
        <div className="toolbar">
          <button className="btn" onClick={addOffer}>제안 추가</button>
          <button className="btn" onClick={addSupplier}>공급처 추가</button>
          <button className="btn" onClick={() => setFileOpen(true)}>가격표·카탈로그·재고 가져오기</button>
          <button className="btn primary" onClick={() => setRunOpen(true)}>소싱 실행</button>
        </div>
      </div>
      <Next>미확인 단가 {db.offers.filter((o) => o.unitPrice === null).length}건, 품절 {db.offers.filter((o) => o.status === "품절").length}건. 미확인 제안은 원가 검토 화면의 견적 요청으로 확인하십시오.</Next>
      <div className="tabs" role="tablist">
        {([["offers", `제안 ${db.offers.length}`], ["suppliers", `공급처 ${db.suppliers.length}`], ["quotes", `견적 요청 ${db.quotes.length}`]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === "offers" && <DataTable id="offers" exportName="공급처제안" cols={offerCols} rows={db.offers} rowKey={(o) => o.id} selected={sel} onSelect={(o) => setSel(o.id)} compare renderDetail={(o) => <OfferForm o={o} />} />}
      {tab === "suppliers" && <DataTable id="suppliers" exportName="공급처" cols={supCols} rows={db.suppliers} rowKey={(s) => s.id} selected={sel} onSelect={(s) => setSel(s.id)} renderDetail={(s) => <SupplierForm s={s} />} />}
      <SupplierFileDialog open={fileOpen} onClose={() => setFileOpen(false)} />
      <SourcingRunDialog open={runOpen} onClose={() => setRunOpen(false)} />
      {tab === "quotes" && <DataTable id="quotes" exportName="견적요청" cols={quoteCols} rows={db.quotes} rowKey={(q) => q.id} selected={sel} onSelect={(q) => setSel(q.id)} renderDetail={(q) => <div className="panel-body"><div className="pre">{q.body}</div><p className="small muted">외부 발송 기능 없음. 승인한 본문은 복사해 직접 전달합니다.</p></div>} empty={<Empty title="견적 요청이 없습니다">물품 원가 검토 화면에서 '견적 요청 작성'을 누르십시오.</Empty>} />}
    </div>
  );
}

function OfferForm({ o }: { o: Offer }) {
  const { db, update } = useApp();
  const [hd, setHd] = useState(new Date().toISOString().slice(0, 10));
  const [hp, setHp] = useState<number | null>(null);
  const ed = (fn: (x: Offer) => void) => update((d) => { fn(d.offers.find((y) => y.id === o.id)!); });
  const txt = (k: "maker" | "model" | "spec" | "packUnit", l: string) => <label className="field">{l}<input className="in" value={o[k]} onChange={(e) => ed((x) => { x[k] = e.target.value; })} /></label>;
  const num = (l: string, v: number | null | undefined, set: (x: Offer, v: number | null) => void) => <label className="field">{l}<NumInput className="in" value={v ?? null} onChange={(nv) => ed((x) => set(x, nv))} ariaLabel={l} /></label>;
  return (
    <>
      <div className="panel-head"><h2>{o.maker} {o.model}</h2><button className="btn danger sm" onClick={() => update((d) => { d.offers = d.offers.filter((x) => x.id !== o.id); })}>제안 삭제</button></div>
      <div className="panel-body">
        <div className="grid2">
          <label className="field">공급처<select className="in" value={o.supplierId} onChange={(e) => ed((x) => { x.supplierId = e.target.value; })}>{db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field">상태<select className="in" value={o.status} onChange={(e) => ed((x) => { x.status = e.target.value as Offer["status"]; })}><option>판매중</option><option>품절</option><option>확인필요</option></select></label>
          {txt("maker", "제조사")}{txt("model", "모델")}{txt("spec", "규격")}{txt("packUnit", "포장단위")}
          {num("단가(빈 칸=미확인)", o.unitPrice, (x, v) => { x.unitPrice = v; })}
          <label className="field">부가세<select className="in" value={o.vatIncluded ? "1" : "0"} onChange={(e) => ed((x) => { x.vatIncluded = e.target.value === "1"; })}><option value="0">별도</option><option value="1">포함</option></select></label>
          {num("재고", o.stock, (x, v) => { x.stock = v; })}{num("납기(일)", o.leadDays, (x, v) => { x.leadDays = v; })}
          {num("최소주문수량", o.moq, (x, v) => { x.moq = v; })}{num("포장 배수", o.packMultiple, (x, v) => { x.packMultiple = v; })}
          {num("설치비(단위당)", o.installFee, (x, v) => { x.installFee = v; })}
          <label className="field">수입품<select className="in" value={o.imported ? "1" : "0"} onChange={(e) => ed((x) => { x.imported = e.target.value === "1"; })}><option value="0">국내</option><option value="1">수입(관세 반영)</option></select></label>
          {o.imported && num("관세율(%)", o.dutyRate, (x, v) => { x.dutyRate = v; })}
          {o.imported && num("통관 수수료(원)", o.customsFee, (x, v) => { x.customsFee = v; })}
          <label className="field">증빙(쉼표 구분)<input className="in" value={o.docs.join(", ")} onChange={(e) => ed((x) => { x.docs = e.target.value.split(",").map((s) => s.trim()).filter(Boolean); })} /></label>
          <label className="field">수량할인(수량:%, 쉼표)<input className="in" value={(o.discounts ?? []).map((d) => `${d.minQty}:${d.rate}`).join(", ")} onChange={(e) => ed((x) => { x.discounts = e.target.value.split(",").map((s) => s.split(":").map((t) => Number(t.trim()))).filter((a) => a.length === 2 && a.every(Number.isFinite)).map(([minQty, rate]) => ({ minQty, rate })); })} /></label>
        </div>
        <h3>가격이력</h3>
        <div className="dt-wrap" style={{ minHeight: 0 }}><table className="dt" style={{ width: "100%" }}><thead><tr><th>일자</th><th className="num">단가</th><th /></tr></thead>
          <tbody>{[...o.priceHistory].sort((a, b) => (a.date < b.date ? 1 : -1)).map((h) => <tr key={h.date}><td>{h.date}</td><td className="num">{fmtWon(h.price)}</td><td><button className="btn ghost sm" onClick={() => ed((x) => { x.priceHistory = x.priceHistory.filter((y) => y.date !== h.date); })}>삭제</button></td></tr>)}
            {!o.priceHistory.length && <tr><td colSpan={3} className="muted">이력 없음 — 기준일 재계산 시 현재가를 사용</td></tr>}</tbody></table></div>
        <div className="toolbar">
          <input className="in" type="date" value={hd} onChange={(e) => setHd(e.target.value)} aria-label="이력 일자" />
          <span style={{ width: 120 }}><NumInput className="in" value={hp} onChange={setHp} ariaLabel="이력 단가" placeholder="단가" /></span>
          <button className="btn sm" disabled={hp === null} onClick={() => { ed((x) => { x.priceHistory = [...x.priceHistory.filter((y) => y.date !== hd), { date: hd, price: hp! }]; if (hd >= (x.checkedAt ?? "")) { x.unitPrice = hp; x.checkedAt = hd; } }); setHp(null); }}>이력 추가</button>
        </div>
      </div>
    </>
  );
}

function SupplierForm({ s }: { s: Supplier }) {
  const { update } = useApp();
  const ed = (fn: (x: Supplier) => void) => update((d) => { fn(d.suppliers.find((y) => y.id === s.id)!); });
  return (
    <>
      <div className="panel-head"><h2>{s.name}</h2></div>
      <div className="panel-body grid2">
        <label className="field">공급처명<input className="in" value={s.name} onChange={(e) => ed((x) => { x.name = e.target.value; })} /></label>
        <label className="field">연락처 메모<input className="in" value={s.contact ?? ""} onChange={(e) => ed((x) => { x.contact = e.target.value; })} /></label>
        <label className="field">배송비(빈 칸=미확인)<NumInput className="in" value={s.shippingFee} onChange={(v) => ed((x) => { x.shippingFee = v; })} ariaLabel="배송비" /></label>
        <label className="field">무료배송 기준(빈 칸=없음)<NumInput className="in" value={s.freeShippingOver} onChange={(v) => ed((x) => { x.freeShippingOver = v; })} ariaLabel="무료배송 기준" placeholder="없음" /></label>
        <label className="field">확인일<input className="in" type="date" value={s.checkedAt ?? ""} onChange={(e) => ed((x) => { x.checkedAt = e.target.value; })} /></label>
      </div>
    </>
  );
}

/** 공급처 파일 가져오기: 종류 선택 → 미리보기(변경 목록) → 적용 */
function SupplierFileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, update, toast, today } = useApp();
  const [kind, setKind] = useState<FileKind>("pricelist");
  const [scope, setScope] = useState<StockScope>("changed");
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<null | ReturnType<typeof syncSupplierFile> & { file: string }>(null);
  const load = async (f: File, sc: StockScope = scope) => { setLastFile(f); setPreview({ ...syncSupplierFile(db.offers, db.suppliers, parseCsv(await readTextFile(f)), kind, today, { stockScope: sc }), file: f.name }); };
  const apply = () => {
    if (!preview) return;
    update((d) => { d.offers = preview.offers; d.suppliers.push(...preview.suppliers); });
    toast(`${FILE_KIND_LABEL[kind]} 적용: 변경 ${preview.changes.length}건${preview.suppliers.length ? `, 신규 공급처 ${preview.suppliers.length}곳` : ""} (되돌리기 가능)`);
    setPreview(null); onClose();
  };
  const count = (k: Change["kind"]) => preview?.changes.filter((c) => c.kind === k).length ?? 0;
  return (
    <Dialog open={open} onClose={() => { setPreview(null); onClose(); }} title="공급처 파일 가져오기" wide foot={<><button className="btn" onClick={() => { setPreview(null); onClose(); }}>취소</button><button className="btn primary" disabled={!preview || !!preview.errors.length && !preview.changes.length} onClick={apply}>변경 {preview?.changes.length ?? 0}건 적용</button></>}>
      <div className="toolbar">
        {(Object.keys(FILE_KIND_LABEL) as FileKind[]).map((k) => <label key={k} className="small"><input type="radio" name="fk" checked={kind === k} onChange={() => { setKind(k); setPreview(null); }} /> {FILE_KIND_LABEL[k]}</label>)}
      </div>
      <p className="small muted">
        {kind === "pricelist" && "열: 공급처, 제조사, 모델, 규격, 포장단위, 단가, 재고, 납기, 최소주문, 설치비, 증빙, 부가세포함, 확인일. 단가 빈 칸은 미확인으로 남고, 단가는 확인일 기준 가격이력에 쌓입니다."}
        {kind === "catalog" && "열: 공급처, 제조사, 모델, 규격, 포장단위, 증빙(인증). 가격이 없는 상품은 0원이 아니라 '확인필요'로 들어오며 견적 요청 대상이 됩니다."}
        {kind === "stock" && "열: 공급처, 제조사, 모델, 규격, 포장단위, 재고. 재고만 바꿉니다(가격 열은 무시). 0은 품절, 품절 상품에 재고가 생기면 판매중."}
        {" "}동일 상품 판정은 공급처·제조사·모델·규격·포장단위 완전 일치만 — 비슷한 모델은 별도 상품입니다. 공급처 쇼핑몰·ERP 실시간 연동은 미구현(파일만).
      </p>
      {kind === "stock" && (
        <div className="toolbar" role="radiogroup" aria-label="재고 파일 범위">
          <span className="small"><b>재고 파일 범위</b></span>
          <label className="small"><input type="radio" name="sc" checked={scope === "changed"} onChange={() => { setScope("changed"); if (lastFile) void load(lastFile, "changed"); }} /> 변경된 품목만 — 파일에 없는 상품은 그대로 유지(기본)</label>
          <label className="small"><input type="radio" name="sc" checked={scope === "full"} onChange={() => { setScope("full"); if (lastFile) void load(lastFile, "full"); }} /> 전체 재고 목록 — 파일에 없는 같은 공급처 상품은 재고 미확인</label>
        </div>
      )}
      <label className="btn">CSV 파일 선택<input type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} /></label>
      {preview && (
        <>
          <p className="small" style={{ marginTop: 8 }}><b>{preview.file}</b> — 신규 {count("신규")}, 가격변경 {count("가격변경")}, 재고변경 {count("재고변경")}, 품절전환 {count("품절전환")}, 재입고 {count("재입고")}, 재고 미확인 {count("재고 미확인")}, 기타 {count("정보변경")}{preview.errors.length ? `, 오류 ${preview.errors.length}행` : ""}</p>
          <div className="dt-wrap" style={{ maxHeight: 280 }}>
            <table className="dt" style={{ width: "100%" }}>
              <colgroup><col style={{ width: 90 }} /><col /><col style={{ width: 120 }} /><col style={{ width: 150 }} /></colgroup>
              <thead><tr><th>구분</th><th>상품</th><th className="num">이전</th><th className="num">이후</th></tr></thead>
              <tbody>
                {preview.errors.map((e, i) => <tr key={`e${i}`}><td><span className="v bad">오류</span></td><td colSpan={3} className="small">{e}</td></tr>)}
                {preview.changes.map((c, i) => <tr key={i}><td><span className={`v ${c.kind === "품절전환" || c.kind === "재고 미확인" ? "warn" : c.kind === "신규" || c.kind === "재입고" ? "ok" : "none"}`}>{c.kind}</span></td><td>{c.label}</td><td className="num">{c.before ?? ""}</td><td className="num">{c.after ?? ""}</td></tr>)}
                {!preview.changes.length && !preview.errors.length && <tr><td colSpan={4} className="muted">바뀌는 내용이 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** 소싱 실행: 실행 시점에 대상(직접 선택·관심·참가 가능·저장 조건)을 고른다 */
function SourcingRunDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, update, toast, today, now, nav } = useApp();
  const [by, setBy] = useState<TargetSel["by"]>("starred");
  const [ids, setIds] = useState<string[]>([]);
  const [searchId, setSearchId] = useState<string>(db.searches[0]?.id ?? "");
  const sel: TargetSel = by === "manual" ? { by, ids } : by === "saved" ? { by, searchId } : { by };
  const targets = sourcingTargets(db, sel, today, now);
  const plan = runSourcing(db, targets, new Date().toISOString());
  const reason = (id: string) => plan.created.includes(id) ? "소싱 프로젝트 생성·구매안 계산" : plan.existing.includes(id) ? "이미 있음 — 최신 제안으로 재계산" : plan.skipped.find((x) => x.id === id)?.reason ?? "";
  const run = () => {
    update((d) => { d.projects = plan.db.projects; });
    toast(`소싱 실행(${TARGET_LABEL[by]}): 생성 ${plan.created.length}, 기존 ${plan.existing.length}, 건너뜀 ${plan.skipped.length}`);
    onClose();
    const first = plan.created[0] ?? plan.existing[0];
    const p = first && plan.db.projects.find((x) => x.noticeId === first);
    if (p) nav({ page: "project", id: p.id });
  };
  const goods = db.notices.filter((n) => n.kind === "물품");
  return (
    <Dialog open={open} onClose={onClose} title="소싱 실행 — 대상 선택" wide foot={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!plan.created.length && !plan.existing.length} onClick={run}>실행 ({plan.created.length + plan.existing.length}건)</button></>}>
      <div className="toolbar">
        {(Object.keys(TARGET_LABEL) as TargetSel["by"][]).map((k) => <label key={k} className="small"><input type="radio" name="tb" checked={by === k} onChange={() => setBy(k)} /> {TARGET_LABEL[k]}</label>)}
        {by === "saved" && (db.searches.length ? <select className="in" value={searchId} onChange={(e) => setSearchId(e.target.value)} aria-label="저장 조건">{db.searches.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : <span className="small muted">저장 조건 없음 — 공고 화면에서 '이 조건 저장'</span>)}
      </div>
      {by === "manual" && (
        <div className="dt-wrap" style={{ maxHeight: 180, marginBottom: 8 }}>
          <table className="dt" style={{ width: "100%" }}><tbody>{goods.map((n) => <tr key={n.id}><td style={{ width: 34 }}><input type="checkbox" checked={ids.includes(n.id)} onChange={() => setIds((v) => (v.includes(n.id) ? v.filter((x) => x !== n.id) : [...v, n.id]))} aria-label={`${n.title} 선택`} /></td><td>{n.title}</td><td style={{ width: 90 }}><V v={overall(checkEligibility(n, db.company, now))} /></td></tr>)}</tbody></table>
        </div>
      )}
      <p className="small muted">물품 공고 중 품목(제조사·모델·규격·포장단위)이 있는 것만 소싱합니다. 동일 상품만 매칭하며 품절이어도 대체 모델로 바꾸지 않습니다. 이미 있는 프로젝트는 새로 만들지 않고 최신 제안으로 다시 계산됩니다.</p>
      <div className="dt-wrap" style={{ maxHeight: 260 }}>
        <table className="dt" style={{ width: "100%" }}>
          <colgroup><col /><col style={{ width: 60 }} /><col style={{ width: 300 }} /></colgroup>
          <thead><tr><th>대상 공고 ({targets.length})</th><th>분야</th><th>처리</th></tr></thead>
          <tbody>{targets.map((n) => <tr key={n.id}><td>{n.title}</td><td>{n.kind}</td><td className="small">{reason(n.id)}</td></tr>)}
            {!targets.length && <tr><td colSpan={3} className="muted">선택한 기준에 해당하는 공고가 없습니다.</td></tr>}</tbody>
        </table>
      </div>
    </Dialog>
  );
}

import { useMemo, useState } from "react";
import { allStrategies, evaluateOffers, topPlans, type Plan } from "../../core/goods";
import { breakEvenBid, fmtWon, profitOf, supplyOf } from "../../core/money";
import { STRATEGY_LABEL, type GoodsSourcing, type Project, type Strategy } from "../../core/types";
import { Dialog, NumInput, Seg, Term, Won, DelBtn } from "../components";
import { uid, useApp } from "../state";
import { BidStrip } from "./Construction";

const STRATS: Strategy[] = ["item-min", "total-min", "fewest-suppliers", "single"];

export function GoodsEditor({ project, est, edit }: { project: Project; est: GoodsSourcing; edit: (fn: (e: GoodsSourcing) => void) => void }) {
  const { db } = useApp();
  const opts = { asOf: est.asOf };
  const plans = useMemo(() => (est.items.length ? allStrategies(est.items, db.offers, db.suppliers, opts) : null), [est.items, db.offers, db.suppliers, est.asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = useMemo(() => (est.items.length ? topPlans(est.items, db.offers, db.suppliers, 3, opts) : []), [est.items, db.offers, db.suppliers, est.asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = useMemo(() => (est.asOf && est.items.length ? allStrategies(est.items, db.offers, db.suppliers)[est.strategy] : null), [est.asOf, est.items, est.strategy, db.offers, db.suppliers]);
  const evals = useMemo(() => est.items.map((it) => evaluateOffers(it, db.offers, db.suppliers, opts)), [est.items, db.offers, db.suppliers, est.asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const plan = plans?.[est.strategy] ?? null;
  const supName = (id: string) => db.suppliers.find((s) => s.id === id)?.name ?? id;
  const profit = plan?.supply != null && est.bidAmount ? profitOf(est.bidAmount, plan.supply) : null;
  const unknownCount = plan ? plan.unknown.length : 0;

  return (
    <div className="section" style={{ gap: 12 }}>
      <BidStrip total={plan?.total ?? null} own={plan?.supply ?? null} bid={est.bidAmount} profit={profit} rate={profit !== null && est.bidAmount ? profit / supplyOf(est.bidAmount) : null}
        breakEven={plan?.supply != null ? breakEvenBid(plan.supply) : null} lowerLine={null} incomplete={unknownCount} onBid={(v) => edit((e) => { e.bidAmount = v; })} />

      <div className="section">
        <div className="section-head">
          <h2>품목 <span className="small muted">제조사·모델·규격·포장단위가 모두 같은 <Term k="동일 상품" />만 매칭, 대체품 불인정</span></h2>
          <button className="btn sm" onClick={() => edit((e) => { e.items.push({ id: uid("i"), name: "", maker: "", model: "", spec: "", packUnit: "1개", qty: 1, unit: "개", deliveryDays: null, requiredDocs: [] }); })}>품목 추가</button>
        </div>
        <div className="dt-wrap">
          <table className="dt" style={{ width: 1180 }}>
            <colgroup>{[150, 110, 110, 150, 80, 70, 56, 64, 90, 150, 60].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr><th>품명</th><th>제조사</th><th>모델</th><th>규격</th><th>포장단위</th><th className="num">수량</th><th>단위</th><th>설치</th><th className="num">납기(일)</th><th>필수 증빙(쉼표)</th><th>행</th></tr></thead>
            <tbody>{est.items.map((it, i) => (
              <tr key={it.id}>
                {(["name", "maker", "model", "spec", "packUnit"] as const).map((k) => <td key={k} className="edit"><input value={it[k]} onChange={(e) => edit((g) => { g.items[i][k] = e.target.value; })} aria-label={k} /></td>)}
                <td className="edit"><NumInput value={it.qty} allowNull={false} onChange={(v) => edit((g) => { g.items[i].qty = v ?? 1; })} ariaLabel="수량" /></td>
                <td className="edit"><input value={it.unit} onChange={(e) => edit((g) => { g.items[i].unit = e.target.value; })} aria-label="단위" /></td>
                <td style={{ textAlign: "center" }}><input type="checkbox" checked={!!it.needInstall} onChange={(e) => edit((g) => { g.items[i].needInstall = e.target.checked; })} aria-label="설치 포함" /></td>
                <td className="edit"><NumInput value={it.deliveryDays ?? null} onChange={(v) => edit((g) => { g.items[i].deliveryDays = v; })} ariaLabel="납기 일수" placeholder="제한 없음" /></td>
                <td className="edit"><input value={(it.requiredDocs ?? []).join(", ")} onChange={(e) => edit((g) => { g.items[i].requiredDocs = e.target.value.split(",").map((s) => s.trim()).filter(Boolean); })} aria-label="필수 증빙" /></td>
                <td><DelBtn label={`품목 ${i + 1}행`} onDelete={() => edit((g) => { g.items.splice(i, 1); })} /></td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </div>

      {!est.items.length ? <div className="empty"><b>품목을 추가하십시오</b>품목을 입력하면 등록된 공급처 제안과 동일 상품 여부를 대조해 구매안을 계산합니다.</div> : plans && (
        <>
          <div className="toolbar">
            <span className="small">구매 전략</span>
            <Seg label="구매 전략" value={est.strategy} onChange={(v) => edit((e) => { e.strategy = v; })} options={STRATS.map((s) => ({ v: s, l: STRATEGY_LABEL[s] }))} />
            <Term k={STRATEGY_LABEL[est.strategy]}><span className="small muted">설명</span></Term>
            <span className="grow" />
            <label className="small"><Term k="기준일 재계산">가격 기준일</Term> <input className="in" type="date" value={est.asOf ?? ""} onChange={(e) => edit((g) => { g.asOf = e.target.value || null; })} aria-label="가격 기준일" /></label>
            {est.asOf && <button className="btn sm" onClick={() => edit((g) => { g.asOf = null; })}>현재가로</button>}
            <button className="btn" onClick={() => setQuoteOpen(true)}>견적 요청 작성</button>
          </div>
          {est.asOf && current && plan && (
            <p className="small">기준일 {est.asOf} 가격으로 재계산: 공급가 <Won n={plan.supply} unknown="산출 불가" />원 / 현재가 <Won n={current.supply} unknown="산출 불가" />원{plan.supply !== null && current.supply !== null ? <> (차이 <Won n={current.supply - plan.supply} signed />원)</> : null}</p>
          )}
          <div className="grid2" style={{ alignItems: "start" }}>
            <div className="section">
              <h2>전략별 결과</h2>
              <div className="dt-wrap">
                <table className="dt" style={{ width: "100%" }}>
                  <thead><tr><th>전략</th><th className="num">공급가</th><th className="num">총액(부가세)</th><th className="num">공급처</th><th className="num">최장 납기</th><th>상태</th></tr></thead>
                  <tbody>{STRATS.map((s) => { const p = plans[s]; return (
                    <tr key={s} className={s === est.strategy ? "sel" : ""} onClick={() => edit((e) => { e.strategy = s; })} style={{ cursor: "pointer" }}>
                      <td>{STRATEGY_LABEL[s]}</td><td className="num"><Won n={p.supply} unknown="산출 불가" /></td><td className="num"><Won n={p.total} unknown="산출 불가" /></td>
                      <td className="num">{p.supplierCount || "-"}</td><td className="num">{p.maxLeadDays ?? "-"}</td><td className="small">{p.complete ? p.method : p.unknown[0]}</td>
                    </tr>); })}
                  </tbody>
                </table>
              </div>
              <h2>근거 있는 상위 3안</h2>
              {top.length === 0 ? <div className="empty"><b>확정 가능한 조합이 없습니다</b>원가·재고·배송비 미확인 또는 동일 상품 공급처가 없습니다. 견적 요청으로 확인하십시오.</div> : (
                <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}>
                  <colgroup><col style={{ width: 48 }} /><col style={{ width: 110 }} /><col /></colgroup>
                  <thead><tr><th>안</th><th className="num">공급가</th><th>근거</th></tr></thead>
                  <tbody>{top.map((t) => <tr key={t.key}><td>{t.label}</td><td className="num">{fmtWon(t.supply)}</td><td style={{ whiteSpace: "normal", padding: "4px 8px" }} className="small">{t.picks.map((p) => `${est.items.find((i) => i.id === p.itemId)?.name}: ${supName(p.supplierId)}`).join(" / ")}<br />{t.reasons.join(" · ")}</td></tr>)}</tbody>
                </table></div>
              )}
            </div>
            <PlanDetail plan={plan} items={est.items} supName={supName} offersById={Object.fromEntries(db.offers.map((o) => [o.id, o]))} evals={evals} />
          </div>
          <div className="section">
            <div className="section-head">
              <h2>전체 결과 — 품목별 모든 제안과 제외 사유</h2>
              <label className="small"><input type="checkbox" checked={showOther} onChange={(e) => setShowOther(e.target.checked)} /> 모델·규격이 모두 다른 제안도 보기</label>
            </div>
            <div className="dt-wrap" style={{ maxHeight: 360 }}>
              <table className="dt" style={{ width: 1180 }}>
                <colgroup>{[150, 130, 110, 90, 100, 100, 70, 80, 90, 260].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
                <thead><tr><th>품목</th><th>공급처</th><th>모델</th><th className="num">단가(공급가)</th><th className="num">구매수량</th><th className="num">원가(배송 제외)</th><th className="num">재고</th><th className="num">납기</th><th>판정</th><th>사유</th></tr></thead>
                <tbody>{evals.flatMap((ev) => { const isOther = (r: string[]) => r.includes("모델 불일치") && r.includes("규격 불일치"); const shown = showOther ? ev.rejected : ev.rejected.filter((rj) => !isOther(rj.reasons)); const hidden = ev.rejected.length - shown.length; return [
                  ...ev.candidates.map((c, k) => (
                    <tr key={`${ev.item.id}-c-${c.offer.id}`}>
                      <td>{k === 0 ? ev.item.name : ""}</td><td>{c.supplier.name}</td><td>{c.offer.model}</td><td className="num">{fmtWon(c.unitNet)}</td><td className="num">{c.buyQty}{c.buyQty > ev.item.qty ? " (최소주문)" : ""}</td>
                      <td className="num">{fmtWon(c.cost)}</td><td className="num">{c.offer.stock ?? "-"}</td><td className="num">{c.offer.leadDays}일</td><td><span className="v ok">후보</span></td>
                      <td className="small">{[c.discountRate ? `수량할인 ${c.discountRate}%` : "", c.duty ? `관세·통관 ${fmtWon(c.duty)}` : "", c.install ? `설치 ${fmtWon(c.install)}` : "", c.offer.vatIncluded ? "부가세 포함가 환산" : ""].filter(Boolean).join(", ") || "-"}</td>
                    </tr>)),
                  ...shown.map((rj) => (
                    <tr key={`${ev.item.id}-r-${rj.offer.id}`} className="muted">
                      <td>{ev.candidates.length === 0 && rj === shown[0] ? ev.item.name : ""}</td><td>{rj.supplierName}</td><td>{rj.offer.model}</td><td className="num">{rj.offer.unitPrice === null ? <span className="unknown">미확인</span> : fmtWon(rj.offer.unitPrice)}</td><td /><td className="num">-</td><td className="num">{rj.offer.stock ?? "-"}</td><td className="num">{rj.offer.leadDays ?? "-"}</td><td><span className="v bad">제외</span></td>
                      <td className="small" style={{ whiteSpace: "normal" }}>{rj.reasons.join(", ")}</td>
                    </tr>)),
                  ...(hidden > 0 ? [<tr key={`${ev.item.id}-hidden`} className="muted"><td>{ev.candidates.length + shown.length === 0 ? ev.item.name : ""}</td><td colSpan={9} className="small">다른 제품 제안 {hidden}건 숨김(모델·규격 모두 불일치)</td></tr>] : []),
                  ...(ev.candidates.length + ev.rejected.length === 0 ? [<tr key={`${ev.item.id}-none`}><td>{ev.item.name}</td><td colSpan={9} className="small">등록된 공급처 제안 없음 — 소싱 메뉴에서 제안을 추가하거나 견적을 요청하십시오</td></tr>] : []),
                ]; })}</tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <QuoteDialog open={quoteOpen} onClose={() => setQuoteOpen(false)} project={project} evals={evals} />
    </div>
  );
}

function PlanDetail({ plan, items, supName, offersById, evals }: { plan: Plan | null; items: GoodsSourcing["items"]; supName: (id: string) => string; offersById: Record<string, { model: string; status: string }>; evals: ReturnType<typeof evaluateOffers>[] }) {
  if (!plan) return null;
  const outOfStock = evals.flatMap((e) => e.rejected.filter((r) => r.reasons.includes("품절")).map((r) => ({ item: e.item.name, sup: r.supplierName, alt: e.candidates.map((c) => c.supplier.name) })));
  return (
    <div className="section">
      <h2>선택 구매안 — {plan.label}</h2>
      <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}>
        <thead><tr><th>품목</th><th>공급처</th><th>모델</th><th className="num">원가</th><th className="num">납기</th></tr></thead>
        <tbody>
          {plan.picks.map((p) => <tr key={p.itemId}><td>{items.find((i) => i.id === p.itemId)?.name}</td><td>{supName(p.supplierId)}</td><td>{offersById[p.offerId]?.model}</td><td className="num">{fmtWon(p.cost)}</td><td className="num">{p.leadDays ?? "-"}일</td></tr>)}
          {plan.missing.map((m) => <tr key={m}><td>{items.find((i) => i.id === m)?.name}</td><td colSpan={4}><span className="unknown">동일 상품 공급처 없음</span></td></tr>)}
          {plan.shipping.map((s) => <tr key={`ship-${s.supplierId}`}><td className="muted">배송비</td><td>{s.name}</td><td className="small muted">소계 {fmtWon(s.subtotal)}</td><td className="num"><Won n={s.fee} /></td><td /></tr>)}
        </tbody>
        <tfoot>
          <tr><td>공급가 합계</td><td colSpan={2} /><td className="num"><Won n={plan.supply} unknown="산출 불가" /></td><td /></tr>
          <tr><td>부가세 포함 총액</td><td colSpan={2} className="small muted">부가세 <Won n={plan.vat} unknown="산출 불가" /></td><td className="num"><Won n={plan.total} unknown="산출 불가" /></td><td /></tr>
        </tfoot>
      </table></div>
      <ul className="issues">{plan.reasons.map((r) => <li key={r}>{r}</li>)}{plan.complete && <li>부가세 <b className="num">{fmtWon(plan.vat)}</b>원, 총액 <b className="num">{fmtWon(plan.total)}</b>원</li>}</ul>
      {outOfStock.length > 0 && <ul className="issues">{outOfStock.map((o, i) => <li key={i}><span className="lv 경고">품절</span><span>{o.item}: {o.sup} 품절 → 동일 상품 다른 공급처 {o.alt.length ? o.alt.join(", ") : "없음(견적 요청 필요)"}</span></li>)}</ul>}
    </div>
  );
}

/** 견적 요청: 미리보기 후 건별 승인. 외부로 발송하지 않으며 승인 시 본문을 클립보드에 복사한다. */
function QuoteDialog({ open, onClose, project, evals }: { open: boolean; onClose: () => void; project: Project; evals: ReturnType<typeof evaluateOffers>[] }) {
  const { db, update, toast } = useApp();
  const mine = db.quotes.filter((q) => q.projectId === project.id && q.status !== "취소");
  const [sel, setSel] = useState<string | null>(null);
  const draftAll = () => {
    const bySup = new Map<string, string[]>();
    for (const ev of evals) {
      const ids = new Set([...ev.candidates.map((c) => c.supplier.id), ...ev.rejected.filter((r) => r.reasons.some((x) => /미확인|품절|재고/.test(x))).map((r) => r.offer.supplierId)]);
      for (const sid of ids) bySup.set(sid, [...(bySup.get(sid) ?? []), `- ${ev.item.name} / ${ev.item.maker} ${ev.item.model} / ${ev.item.spec} / ${ev.item.packUnit} / ${ev.item.qty}${ev.item.unit}${ev.item.needInstall ? " / 설치 포함" : ""}${ev.item.requiredDocs?.length ? ` / 증빙: ${ev.item.requiredDocs.join(", ")}` : ""}`]);
    }
    let n = 0;
    update((d) => {
      for (const [sid, lines] of bySup) {
        if (d.quotes.some((q) => q.projectId === project.id && q.supplierId === sid && q.status === "초안")) continue;
        const s = d.suppliers.find((x) => x.id === sid);
        d.quotes.push({ id: uid("Q"), projectId: project.id, supplierId: sid, status: "초안", approvedAt: null, createdAt: new Date().toISOString(),
          body: `${s?.name ?? sid} 담당자님께\n\n아래 품목의 견적을 요청드립니다. 동일 제조사·모델·규격·포장단위 제품만 가능하며 대체품은 받지 않습니다.\n\n${lines.join("\n")}\n\n회신 요청 항목: 단가(부가세 포함 여부), 현재 재고, 납기(일), 최소주문수량, 수량할인, 배송비·무료배송 기준, 설치비, 증빙 서류 제공 여부\n\n${db.company.name || "(회사명)"} 드림` });
        n++;
      }
    });
    toast(n ? `견적 요청 초안 ${n}건 작성 — 건별로 확인 후 승인하십시오` : "새로 작성할 초안이 없습니다");
  };
  const approve = async (id: string) => {
    const q = db.quotes.find((x) => x.id === id)!;
    try { await navigator.clipboard.writeText(q.body); } catch { /* 클립보드 거부 시에도 승인 기록은 남긴다 */ }
    update((d) => { const x = d.quotes.find((y) => y.id === id)!; x.status = "승인"; x.approvedAt = new Date().toISOString(); });
    toast("승인 완료 — 본문을 클립보드에 복사했습니다. 프로그램은 외부로 발송하지 않습니다.");
  };
  const cur = mine.find((q) => q.id === sel) ?? mine[0];
  return (
    <Dialog open={open} onClose={onClose} wide title="견적 요청 — 미리보기와 건별 승인" foot={<><span className="small muted" style={{ marginRight: "auto" }}>이 프로그램은 메일·문자를 보내지 않습니다. 승인한 본문은 복사되어 직접 전달합니다.</span><button className="btn" onClick={draftAll}>초안 작성</button><button className="btn" onClick={onClose}>닫기</button></>}>
      {mine.length === 0 ? <div className="empty"><b>초안이 없습니다</b>초안 작성을 누르면 후보·확인필요 공급처별로 요청서를 만듭니다.</div> : (
        <div className="grid2" style={{ gridTemplateColumns: "280px 1fr" }}>
          <div className="dt-wrap"><table className="dt" style={{ width: "100%" }}><thead><tr><th>공급처</th><th>상태</th></tr></thead>
            <tbody>{mine.map((q) => <tr key={q.id} className={cur?.id === q.id ? "sel" : ""} onClick={() => setSel(q.id)} style={{ cursor: "pointer" }}><td>{db.suppliers.find((s) => s.id === q.supplierId)?.name}</td><td>{q.status}</td></tr>)}</tbody></table></div>
          {cur && (
            <div className="section">
              <textarea className="in" rows={14} value={cur.body} readOnly={cur.status !== "초안"} onChange={(e) => update((d) => { d.quotes.find((x) => x.id === cur.id)!.body = e.target.value; })} aria-label="견적 요청 본문" />
              <div className="toolbar">
                {cur.status === "초안" ? <button className="btn primary" onClick={() => approve(cur.id)}>이 건 승인·복사</button> : <span className="small">승인 {cur.approvedAt?.slice(0, 16).replace("T", " ")}</span>}
                {cur.status === "초안" && <button className="btn danger" onClick={() => update((d) => { d.quotes.find((x) => x.id === cur.id)!.status = "취소"; })}>이 건 취소</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

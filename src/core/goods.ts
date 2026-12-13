import { fmtWon, lineAmount, pct, supplyOf, vatOf } from "./money";
import { STRATEGY_LABEL, type GoodsItem, type Offer, type Strategy, type Supplier } from "./types";

/** 동일성 비교용 정규화: 전각→반각, 공백 축약, 대문자. 하이픈·기호는 모델 구분자이므로 유지. */
export function norm(s: string | undefined | null): string {
  return (s ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export interface Candidate {
  offer: Offer;
  supplier: Supplier;
  price: number; // 기준일 단가(원래 표기)
  unitNet: number; // 공급가 단가
  buyQty: number;
  discountRate: number;
  goods: number;
  duty: number;
  install: number;
  cost: number; // goods+duty+install (배송비 제외)
}
export interface Rejected { offer: Offer; supplierName: string; reasons: string[] }
export interface Evaluation { item: GoodsItem; candidates: Candidate[]; rejected: Rejected[] }
export interface Opts { asOf?: string | null }

export function priceAt(offer: Offer, asOf?: string | null): number | null {
  if (!asOf) return offer.unitPrice;
  // 이력이 없는 제안은 현재가를 그대로 쓴다(화면에 "이력 없음"으로 표시). 이력이 있는데 기준일 이전 값이 없으면 미확인.
  if (!offer.priceHistory.length) return offer.unitPrice;
  const hist = [...offer.priceHistory].filter((h) => h.date <= asOf).sort((a, b) => (a.date < b.date ? -1 : 1));
  return hist.length ? hist[hist.length - 1].price : null;
}

export function evaluateOffers(item: GoodsItem, offers: Offer[], suppliers: Supplier[], opts: Opts = {}): Evaluation {
  const candidates: Candidate[] = [];
  const rejected: Rejected[] = [];
  const sup = new Map(suppliers.map((s) => [s.id, s]));
  for (const offer of offers) {
    const supplier = sup.get(offer.supplierId);
    const reasons: string[] = [];
    const sameAny = norm(offer.model) === norm(item.model) || norm(offer.maker) === norm(item.maker);
    // 다른 품목의 제안은 아예 비교 대상이 아님(모델·제조사 모두 다르면 건너뜀)
    if (!sameAny) continue;
    if (norm(offer.maker) !== norm(item.maker)) reasons.push("제조사 불일치");
    if (norm(offer.model) !== norm(item.model)) reasons.push("모델 불일치");
    if (norm(offer.spec) !== norm(item.spec)) reasons.push("규격 불일치");
    if (norm(offer.packUnit) !== norm(item.packUnit)) reasons.push("포장단위 불일치");
    if (reasons.length && norm(offer.model) !== norm(item.model) && norm(offer.maker) !== norm(item.maker)) continue;
    if (!supplier) reasons.push("공급처 정보 없음");
    if (offer.status === "품절") reasons.push("품절");
    else if (offer.status === "확인필요") reasons.push("판매 상태 확인 필요");

    const price = priceAt(offer, opts.asOf);
    if (price === null) reasons.push(opts.asOf && offer.unitPrice !== null ? `기준일(${opts.asOf}) 가격 없음` : "원가 미확인");

    const moq = offer.moq ?? 1;
    const mult = offer.packMultiple ?? 1;
    const buyQty = Math.ceil(Math.max(item.qty, moq) / mult) * mult;
    if (offer.stock === null) reasons.push("재고 미확인");
    else if (offer.status !== "품절" && offer.stock < buyQty) reasons.push(`재고 부족(${offer.stock}<${buyQty})`);
    if (item.deliveryDays != null) {
      if (offer.leadDays === null) reasons.push("납기 미확인");
      else if (offer.leadDays > item.deliveryDays) reasons.push(`납기 초과(${offer.leadDays}일>${item.deliveryDays}일)`);
    }
    for (const d of item.requiredDocs ?? []) if (!offer.docs.map(norm).includes(norm(d))) reasons.push(`증빙 미보유: ${d}`);
    if (item.needInstall && (offer.installFee === null || offer.installFee === undefined)) reasons.push("설치비 미확인");
    if (offer.imported && (offer.dutyRate === null || offer.dutyRate === undefined)) reasons.push("관세율 미확인");

    if (reasons.length || price === null || !supplier) {
      rejected.push({ offer, supplierName: supplier?.name ?? offer.supplierId, reasons });
      continue;
    }
    const unitNet = offer.vatIncluded ? supplyOf(price) : price;
    const discountRate = Math.max(0, ...(offer.discounts ?? []).filter((d) => buyQty >= d.minQty).map((d) => d.rate));
    const gross = lineAmount(buyQty, unitNet);
    const goods = gross - pct(gross, discountRate);
    const duty = offer.imported ? pct(goods, offer.dutyRate ?? 0) + (offer.customsFee ?? 0) : 0;
    const install = item.needInstall ? lineAmount(item.qty, offer.installFee ?? 0) : 0;
    candidates.push({ offer, supplier, price, unitNet, buyQty, discountRate, goods, duty, install, cost: goods + duty + install });
  }
  candidates.sort((a, b) => a.cost - b.cost || (a.offer.id < b.offer.id ? -1 : 1));
  return { item, candidates, rejected };
}

export interface Pick { itemId: string; offerId: string; supplierId: string; cost: number; leadDays: number | null }
export interface Plan {
  strategy: Strategy | "rank";
  label: string;
  key: string;
  picks: Pick[];
  missing: string[];
  shipping: { supplierId: string; name: string; subtotal: number; fee: number | null }[];
  goodsCost: number;
  supply: number | null;
  vat: number | null;
  total: number | null;
  complete: boolean;
  supplierCount: number;
  maxLeadDays: number | null;
  unknown: string[];
  method: "완전탐색" | "근사(탐욕+개선)";
  reasons: string[];
}

const LIMIT = 20000;

function buildPlan(evals: Evaluation[], choice: (Candidate | null)[], strategy: Plan["strategy"], method: Plan["method"]): Plan {
  const picks: Pick[] = [];
  const missing: string[] = [];
  const subtotals = new Map<string, { s: Supplier; sum: number }>();
  choice.forEach((c, i) => {
    if (!c) { missing.push(evals[i].item.id); return; }
    picks.push({ itemId: evals[i].item.id, offerId: c.offer.id, supplierId: c.supplier.id, cost: c.cost, leadDays: c.offer.leadDays });
    const cur = subtotals.get(c.supplier.id) ?? { s: c.supplier, sum: 0 };
    cur.sum += c.cost;
    subtotals.set(c.supplier.id, cur);
  });
  const unknown: string[] = [];
  const shipping = [...subtotals.values()]
    .sort((a, b) => (a.s.id < b.s.id ? -1 : 1))
    .map(({ s, sum }) => {
      let fee: number | null;
      if (s.freeShippingOver !== null && sum >= s.freeShippingOver) fee = 0;
      else fee = s.shippingFee;
      if (fee === null) unknown.push(`배송비 미확인: ${s.name}`);
      return { supplierId: s.id, name: s.name, subtotal: sum, fee };
    });
  for (const m of missing) unknown.push(`공급처 없음: ${evals.find((e) => e.item.id === m)?.item.name ?? m}`);
  const goodsCost = picks.reduce((a, p) => a + p.cost, 0);
  const complete = unknown.length === 0;
  const supply = complete ? goodsCost + shipping.reduce((a, s) => a + (s.fee ?? 0), 0) : null;
  const vat = supply === null ? null : vatOf(supply);
  const leads = picks.map((p) => p.leadDays).filter((x): x is number => x !== null);
  return {
    strategy,
    label: strategy === "rank" ? "순위안" : STRATEGY_LABEL[strategy],
    key: picks.map((p) => p.offerId).join("+") || "none",
    picks,
    missing,
    shipping,
    goodsCost,
    supply,
    vat,
    total: supply === null || vat === null ? null : supply + vat,
    complete,
    supplierCount: subtotals.size,
    maxLeadDays: leads.length ? Math.max(...leads) : null,
    unknown,
    method,
    reasons: [],
  };
}

const planCost = (p: Plan) => (p.supply ?? Number.MAX_SAFE_INTEGER);

function enumerate(evals: Evaluation[]): (Candidate | null)[][] | null {
  const lists = evals.map((e) => (e.candidates.length ? e.candidates : [null]));
  const n = lists.reduce((a, l) => a * l.length, 1);
  if (n > LIMIT) return null;
  let out: (Candidate | null)[][] = [[]];
  for (const l of lists) out = out.flatMap((pre) => l.map((c) => [...pre, c]));
  return out;
}

function compare(strategy: Strategy) {
  return (a: Plan, b: Plan) => {
    if (strategy === "fewest-suppliers" && a.supplierCount !== b.supplierCount) return a.supplierCount - b.supplierCount;
    return planCost(a) - planCost(b) || a.goodsCost - b.goodsCost || (a.key < b.key ? -1 : 1);
  };
}

function explain(p: Plan, best: Plan | null): string[] {
  const r: string[] = [];
  if (!p.complete) { r.push(...p.unknown.map((u) => `확정 불가 — ${u}`)); return r; }
  r.push(`공급가 합계 ${fmtWon(p.supply)}원 (상품·관세·설치 ${fmtWon(p.goodsCost)} + 배송 ${fmtWon((p.supply ?? 0) - p.goodsCost)})`);
  r.push(`공급처 ${p.supplierCount}곳, 최장 납기 ${p.maxLeadDays ?? "미확인"}일`);
  const free = p.shipping.filter((s) => s.fee === 0).map((s) => s.name);
  if (free.length) r.push(`무료배송 적용: ${free.join(", ")}`);
  if (best && best.key !== p.key && best.supply !== null && p.supply !== null) r.push(`1안 대비 +${fmtWon(p.supply - best.supply)}원`);
  return r;
}

export function optimize(items: GoodsItem[], offers: Offer[], suppliers: Supplier[], strategy: Strategy, opts: Opts = {}): Plan {
  const evals = items.map((it) => evaluateOffers(it, offers, suppliers, opts));
  return optimizeEvals(evals, suppliers, strategy);
}

export function optimizeEvals(evals: Evaluation[], suppliers: Supplier[], strategy: Strategy): Plan {
  const itemMin = () => buildPlan(evals, evals.map((e) => e.candidates[0] ?? null), strategy, "완전탐색");
  if (strategy === "item-min") { const p = itemMin(); p.reasons = ["품목마다 배송비 제외 최저가 후보 선택", ...explain(p, null)]; return p; }

  const all = enumerate(evals);
  let best: Plan;
  if (strategy === "single") {
    const plans = suppliers.map((s) => {
      const ch = evals.map((e) => e.candidates.find((c) => c.supplier.id === s.id) ?? null);
      return buildPlan(evals, ch, strategy, "완전탐색");
    }).filter((p) => p.missing.length === 0 && p.picks.length > 0);
    plans.sort(compare("total-min"));
    best = plans[0] ?? buildPlan(evals, evals.map(() => null), strategy, "완전탐색");
    best.reasons = plans[0] ? ["모든 품목을 한 공급처에서 구매 가능한 경우 중 최저", ...explain(best, null)] : ["모든 품목을 공급하는 단일 업체 없음"];
    return best;
  }
  if (all) {
    const plans = all.map((ch) => buildPlan(evals, ch, strategy, "완전탐색"));
    plans.sort(compare(strategy));
    best = plans[0];
  } else {
    // 근사: 개별 최저에서 시작해 품목별 교체로 개선
    let ch = evals.map((e) => e.candidates[0] ?? null);
    let cur = buildPlan(evals, ch, strategy, "근사(탐욕+개선)");
    for (let improved = true, guard = 0; improved && guard < 50; guard++) {
      improved = false;
      for (let i = 0; i < evals.length; i++) for (const c of evals[i].candidates) {
        const next = [...ch]; next[i] = c;
        const p = buildPlan(evals, next, strategy, "근사(탐욕+개선)");
        if (compare(strategy)(p, cur) < 0) { cur = p; ch = next; improved = true; }
      }
    }
    best = cur;
  }
  best.reasons = [strategy === "total-min" ? "배송비·무료배송 기준 포함 전체 공급가 최소" : "공급처 수 최소, 같으면 총액 최소", ...explain(best, null)];
  return best;
}

export function allStrategies(items: GoodsItem[], offers: Offer[], suppliers: Supplier[], opts: Opts = {}): Record<Strategy, Plan> {
  const evals = items.map((it) => evaluateOffers(it, offers, suppliers, opts));
  return {
    "item-min": optimizeEvals(evals, suppliers, "item-min"),
    "total-min": optimizeEvals(evals, suppliers, "total-min"),
    "fewest-suppliers": optimizeEvals(evals, suppliers, "fewest-suppliers"),
    single: optimizeEvals(evals, suppliers, "single"),
  };
}

/** 총액 순 상위 k개 서로 다른 조합(확정 가능한 것만). */
export function topPlans(items: GoodsItem[], offers: Offer[], suppliers: Supplier[], k = 3, opts: Opts = {}): Plan[] {
  const evals = items.map((it) => evaluateOffers(it, offers, suppliers, opts));
  const all = enumerate(evals);
  let plans: Plan[];
  if (all) plans = all.map((ch) => buildPlan(evals, ch, "rank", "완전탐색"));
  else plans = (["item-min", "total-min", "fewest-suppliers", "single"] as Strategy[]).map((s) => optimizeEvals(evals, suppliers, s));
  const seen = new Set<string>();
  const uniq = plans.filter((p) => p.complete).sort(compare("total-min")).filter((p) => (seen.has(p.key) ? false : (seen.add(p.key), true))).slice(0, k);
  uniq.forEach((p, i) => { p.label = `${i + 1}안`; p.reasons = explain(p, uniq[0]); });
  return uniq;
}

import { profitOf } from "./money";
import { calcConstruction, defaultConstructionRates } from "./construction";
import { allStrategies } from "./goods";
import { newPipeline } from "./pipeline";
import { calcService } from "./service";
import type { Db, Notice, Project } from "./types";

export function projectFromNotice(n: Notice, id: string, nowIso: string): Project {
  const base = { id, noticeId: n.id, kind: n.kind, title: n.title, reviewed: null, pipeline: newPipeline(), createdAt: nowIso, updatedAt: nowIso };
  if (n.kind === "공사") return { ...base, construction: { lines: [{ id: `${id}-l1`, name: "", spec: "", unit: "식", qty: null, material: null, labor: null, expense: null }], rates: defaultConstructionRates(), bidAmount: null } };
  if (n.kind === "용역") return { ...base, service: { months: null, staff: [{ id: `${id}-s1`, role: "책임기술자", grade: "", headcount: 1, hours: null, rate: null }], expenses: [], overheadRate: 110, techFeeRate: 20, deliverables: [], bidAmount: null } };
  return { ...base, goods: { items: structuredClone(n.items ?? []), strategy: "total-min", asOf: null, bidAmount: null } };
}

export function independentSourcing(id: string, title: string, nowIso: string): Project {
  return { id, noticeId: null, kind: "물품", title, goods: { items: [], strategy: "total-min", asOf: null, bidAmount: null }, reviewed: null, pipeline: newPipeline(), createdAt: nowIso, updatedAt: nowIso };
}

/** 목록용 요약(산출 총액·투찰액·예상 이익). 미확인은 null */
export function projectSummary(p: Project, db: Db): { total: number | null; bid: number | null; profit: number | null; complete: boolean; ownCost: number | null } {
  if (p.construction) {
    const r = calcConstruction(p.construction);
    return { total: r.total, bid: p.construction.bidAmount, profit: r.bid?.profit ?? null, complete: r.complete, ownCost: r.ownCost };
  }
  if (p.service) {
    const r = calcService(p.service);
    return { total: r.total, bid: p.service.bidAmount, profit: r.bid?.profit ?? null, complete: r.complete, ownCost: r.ownCost };
  }
  if (p.goods) {
    if (!p.goods.items.length) return { total: null, bid: p.goods.bidAmount, profit: null, complete: false, ownCost: null };
    const plan = allStrategies(p.goods.items, db.offers, db.suppliers, { asOf: p.goods.asOf })[p.goods.strategy];
    const profit = plan.supply !== null && p.goods.bidAmount ? profitOf(p.goods.bidAmount, plan.supply) : null;
    return { total: plan.total, bid: p.goods.bidAmount, profit, complete: plan.complete, ownCost: plan.supply };
  }
  return { total: null, bid: null, profit: null, complete: false, ownCost: null };
}

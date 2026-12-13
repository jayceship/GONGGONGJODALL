import { breakEvenBid, lineAmount, MAX_WON, pct, supplyOf, tryWon, vatOf } from "./money";
import type { ConstructionEstimate, CostLine, RateItem, RateKey } from "./types";

const SRC = "기본값(참고) — 발주처 원가계산 요율로 교체 필요";

/** 공사 원가계산 기본 요율. 실제 요율은 공고·발주처 기준과 연도별 고시로 확인해야 한다. */
export function defaultConstructionRates(): RateItem[] {
  return [
    { key: "indirectLabor", label: "간접노무비", rate: 9.3, basisLabel: "직접노무비", source: SRC },
    { key: "accident", label: "산재보험료", rate: 3.56, basisLabel: "노무비 계", source: SRC },
    { key: "employment", label: "고용보험료", rate: 1.01, basisLabel: "노무비 계", source: SRC },
    { key: "health", label: "국민건강보험료", rate: 3.595, basisLabel: "직접노무비", source: SRC },
    { key: "longterm", label: "노인장기요양보험료", rate: 13.14, basisLabel: "건강보험료", source: SRC },
    { key: "pension", label: "국민연금보험료", rate: 4.75, basisLabel: "직접노무비", source: SRC },
    { key: "safety", label: "산업안전보건관리비", rate: 2.93, basisLabel: "재료비+직접노무비", source: SRC },
    { key: "other", label: "기타경비", rate: 4.6, basisLabel: "재료비+노무비 계", source: SRC },
    { key: "overhead", label: "일반관리비", rate: 6, basisLabel: "순공사원가", source: SRC },
    { key: "profit", label: "이윤", rate: 15, basisLabel: "노무비+경비+일반관리비", source: SRC },
  ];
}

export interface IndirectRow { key: RateKey; label: string; base: number; rate: number; amount: number; basisLabel: string }
export interface UnknownLine { id: string; name: string; fields: string[] }
export interface BidCalc { amount: number; supply: number; profit: number; profitRate: number; breakEven: number }

export interface ConstructionResult {
  complete: boolean;
  /** 비어 있거나 숫자가 아닌 필수 요율 이름(하나라도 있으면 산출 불가) */
  missingRates: string[];
  /** 물량내역이 비어 있음(미작성) */
  empty: boolean;
  unknownLines: UnknownLine[];
  /** 확인된 행만 합산(참고용) */
  known: { material: number; labor: number; expense: number };
  direct: { material: number; labor: number; expense: number };
  indirect: IndirectRow[];
  laborTotal: number;
  expenseTotal: number;
  netCost: number; // 순공사원가
  supply: number | null; // 원가계산 공급가액(이윤 포함)
  vat: number | null;
  total: number | null;
  /** 업체 실행원가 = 순공사원가 + 일반관리비 (이윤 제외, 부가세 제외) */
  ownCost: number | null;
  bid: BidCalc | null;
  lineAmounts: Record<string, { material: number | null; labor: number | null; expense: number | null; sum: number | null }>;
}

const FIELD_LABEL: Record<"qty" | "material" | "labor" | "expense", string> = { qty: "수량", material: "재료비", labor: "노무비", expense: "경비" };

export function calcConstruction(est: ConstructionEstimate): ConstructionResult {
  const unknownLines: UnknownLine[] = [];
  const known = { material: 0, labor: 0, expense: 0 };
  const lineAmounts: ConstructionResult["lineAmounts"] = {};

  for (const l of est.lines) {
    const missing = (["qty", "material", "labor", "expense"] as const).filter((f) => l[f] === null || l[f] === undefined);
    if (missing.length) unknownLines.push({ id: l.id, name: l.name, fields: missing.map((f) => FIELD_LABEL[f]) });
    let over = false;
    const amt = (u: number | null) => { if (l.qty === null || u === null) return null; const v = tryWon(() => lineAmount(l.qty!, u)); if (v === null || v > MAX_WON) { over = true; return null; } return v; };
    const m = amt(l.material), lb = amt(l.labor), e = amt(l.expense);
    if (over) unknownLines.push({ id: l.id, name: l.name, fields: ["금액 범위 초과(1,000조 원)"] });
    if (m !== null) known.material += m;
    if (lb !== null) known.labor += lb;
    if (e !== null) known.expense += e;
    lineAmounts[l.id] = { material: m, labor: lb, expense: e, sum: m === null || lb === null || e === null ? null : m + lb + e };
  }

  // 요율이 없거나 숫자가 아니면 0%로 계산하지 않고 산출 불가로 둔다(명시적 0%는 허용)
  const REQUIRED = defaultConstructionRates();
  const missingRates = REQUIRED.filter((d) => { const x = est.rates.find((y) => y.key === d.key); return !x || x.rate === null || x.rate === undefined || !Number.isFinite(x.rate); }).map((d) => d.label);
  const empty = est.lines.length === 0 || est.lines.every((l) => !l.name.trim() && l.qty === null && l.material === null && l.labor === null && l.expense === null);
  const r = (k: RateKey) => { const v = est.rates.find((x) => x.key === k)?.rate; return v !== null && v !== undefined && Number.isFinite(v) ? v : 0; };
  const lab = (k: RateKey) => est.rates.find((x) => x.key === k)?.label ?? k;
  const basis = (k: RateKey) => est.rates.find((x) => x.key === k)?.basisLabel ?? "";
  if (known.material + known.labor + known.expense > MAX_WON) unknownLines.push({ id: "_sum", name: "직접비 합계", fields: ["금액 범위 초과(1,000조 원)"] });
  const M = known.material, L = known.labor, E0 = known.expense;
  const rows: IndirectRow[] = [];
  const add = (key: RateKey, base: number) => {
    const amount = pct(base, r(key));
    rows.push({ key, label: lab(key), base, rate: r(key), amount, basisLabel: basis(key) });
    return amount;
  };

  const IL = add("indirectLabor", L);
  const LT = L + IL;
  const acc = add("accident", LT);
  const emp = add("employment", LT);
  const health = add("health", L);
  const lt = add("longterm", health);
  const pen = add("pension", L);
  const safety = add("safety", M + L);
  const other = add("other", M + LT);
  const ET = E0 + acc + emp + health + lt + pen + safety + other;
  const N = M + LT + ET;
  const G = add("overhead", N);
  const P = add("profit", LT + ET + G);

  const complete = unknownLines.length === 0 && missingRates.length === 0 && !empty;
  const supply = complete ? N + G + P : null;
  const vat = supply === null ? null : vatOf(supply);
  const ownCost = complete ? N + G : null;
  let bid: BidCalc | null = null;
  if (ownCost !== null && est.bidAmount !== null && est.bidAmount > 0) {
    const s = supplyOf(est.bidAmount);
    const profit = s - ownCost;
    bid = { amount: est.bidAmount, supply: s, profit, profitRate: Math.round((profit / s) * 1e6) / 1e6, breakEven: breakEvenBid(ownCost) };
  }

  return {
    complete,
    missingRates,
    empty,
    unknownLines,
    known,
    direct: { material: M, labor: L, expense: E0 },
    indirect: rows,
    laborTotal: LT,
    expenseTotal: ET,
    netCost: N,
    supply,
    vat,
    total: supply === null || vat === null ? null : supply + vat,
    ownCost,
    bid,
    lineAmounts,
  };
}

export const emptyCostLine = (id: string): CostLine => ({ id, name: "", spec: "", unit: "식", qty: null, material: null, labor: null, expense: null });

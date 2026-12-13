/**
 * 외부 검토(GPT, 2026-12-14) 지적 재현 테스트. docs/REVIEW-TRIAGE.md 의 ID와 같다.
 * 수정 전 실패를 확인한 뒤 고쳤다.
 */
import { describe, it, expect } from "vitest";
import { calcConstruction, defaultConstructionRates } from "../src/core/construction";
import { calcService } from "../src/core/service";
import { evaluateOffers, optimize } from "../src/core/goods";
import { breakEvenBid, lineAmount, parseAmount, supplyOf } from "../src/core/money";
import { checkEligibility } from "../src/core/eligibility";
import { extractRequirements } from "../src/core/extract";
import { applyFilters, deriveFacts, emptyFilter, extractFacts } from "../src/core/filters";
import { syncSupplierFile } from "../src/core/catalog";
import { createStore, memoryBackend, DbCorruptError } from "../src/store/persist";
import { SaveQueue } from "../src/store/saveQueue";
import { emptyDb } from "../src/store/db";
import type { Company, GoodsItem, Notice, Offer, Supplier } from "../src/core/types";

const company = (p: Partial<Company> = {}): Company => ({ name: "가람", region: "경상북도 구미시", licenses: [{ name: "실내건축공사업" }], performance: [], jvPartners: [], ...p });
const notice = (text: string, p: Partial<Notice> = {}): Notice => {
  const x = extractRequirements(text);
  return { id: "N", source: "text", kind: "공사", bidNo: "B", title: "t", org: "o", text, req: x.req, closeAt: x.closeAt, ...p };
};
const chk = (n: Notice, c: Company, today: string, key: string) => checkEligibility(n, c, today).find((x) => x.key === key)!;

describe("금액", () => {
  it("R01 요율이 빠지면 0%로 계산하지 않고 산출 불가", () => {
    const r = calcConstruction({ lines: [{ id: "l", name: "a", spec: "", unit: "식", qty: 1, material: 50_000_000, labor: 30_000_000, expense: 10_000_000 }], rates: [], bidAmount: null });
    expect(r.complete).toBe(false);
    expect(r.supply).toBeNull();
    expect(r.missingRates.length).toBe(10);
  });
  it("R01 요율 하나만 빠져도 산출 불가", () => {
    const rates = defaultConstructionRates().filter((x) => x.key !== "safety");
    const r = calcConstruction({ lines: [{ id: "l", name: "a", spec: "", unit: "식", qty: 1, material: 1000, labor: 1000, expense: 0 }], rates, bidAmount: null });
    expect(r.complete).toBe(false);
    expect(r.missingRates).toEqual(["산업안전보건관리비"]);
  });
  it("R02 수입품 통관 수수료 미확인은 0원이 아니라 후보 제외", () => {
    const item: GoodsItem = { id: "i", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 1, unit: "개" };
    const o: Offer = { id: "o", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 1_000_000, vatIncluded: false, stock: 10, status: "판매중", leadDays: 1, docs: [], priceHistory: [], imported: true, dutyRate: 8, customsFee: null };
    const ev = evaluateOffers(item, [o], [{ id: "s", name: "s", shippingFee: 0, freeShippingOver: null, source: "t" }]);
    expect(ev.candidates).toEqual([]);
    expect(ev.rejected[0].reasons).toContain("통관 수수료 미확인");
  });
  it("R03 1.005 × 100원 = 101원(부동소수 오차 보정)", () => {
    expect(lineAmount(1.005, 100)).toBe(101);
    expect(lineAmount(2.675, 1000)).toBe(2675);
    expect(lineAmount(0.1 + 0.2, 10)).toBe(3);
  });
  it("R04 손익분기 투찰액 = 이익이 0 이상이 되는 최소 투찰액", () => {
    expect(supplyOf(11001) - 10001).toBe(0);
    expect(breakEvenBid(10001)).toBe(11001);
    for (const own of [1, 999, 10001, 188_342_167, 123_456_789]) {
      const b = breakEvenBid(own);
      expect(supplyOf(b) - own).toBeGreaterThanOrEqual(0);
      expect(supplyOf(b - 1) - own).toBeLessThan(0);
    }
  });
  it("R05 안전한 정수 범위를 넘는 금액·지수 표기는 입력 거부", () => {
    expect(parseAmount("222800000215000000").ok).toBe(false);
    expect(parseAmount("1e9").ok).toBe(false);
    expect(parseAmount("12.5", true).ok).toBe(false);
    expect(parseAmount("12.5")).toEqual({ ok: true, value: 12.5 });
    expect(parseAmount("215,000,000")).toEqual({ ok: true, value: 215_000_000 });
  });
  it("R06 빈 내역은 0원이 아니라 미작성(산출 불가)", () => {
    expect(calcService({ months: 1, staff: [], expenses: [], overheadRate: 0, techFeeRate: 0, deliverables: [], bidAmount: null }).complete).toBe(false);
    expect(calcConstruction({ lines: [], rates: defaultConstructionRates(), bidAmount: null }).complete).toBe(false);
    expect(optimize([], [], [], "total-min").complete).toBe(false);
  });
});

describe("물품", () => {
  const sup = (id: string): Supplier => ({ id, name: id, shippingFee: 0, freeShippingOver: null, source: "t" });
  it("R07 같은 상품을 두 품목에서 사면 재고를 합산해 확인", () => {
    const it1: GoodsItem = { id: "i1", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 6, unit: "개" };
    const it2: GoodsItem = { ...it1, id: "i2" };
    const o: Offer = { id: "o", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 1080, vatIncluded: false, stock: 6, status: "판매중", leadDays: 1, docs: [], priceHistory: [] };
    const p = optimize([it1, it2], [o], [sup("s")], "total-min");
    expect(p.complete).toBe(false);
    expect(p.unknown.join()).toContain("재고 초과");
  });
  it("R08 요구 상품의 제조사·규격·포장단위가 비어 있으면 자동 매칭하지 않음", () => {
    const item: GoodsItem = { id: "i", name: "a", maker: "", model: "M", spec: "", packUnit: "", qty: 1, unit: "개" };
    const o: Offer = { id: "o", supplierId: "s", maker: "", model: "M", spec: "", packUnit: "", unitPrice: 100, vatIncluded: false, stock: 9, status: "판매중", leadDays: 1, docs: [], priceHistory: [] };
    const ev = evaluateOffers(item, [o], [sup("s")]);
    expect(ev.candidates).toEqual([]);
    expect(ev.rejected[0].reasons.join()).toContain("식별정보 누락");
  });
  it("R09 기존 상품 가격표 갱신 시 MOQ·설치비·부가세 포함 여부도 반영하고 변경으로 표시", () => {
    const o: Offer = { id: "o", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 10000, vatIncluded: false, stock: 10, status: "판매중", leadDays: 1, moq: 1, installFee: 0, docs: [], priceHistory: [] };
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "단가", "최소주문", "설치비", "부가세포함"], ["s", "A", "M", "S", "1개", "9000", "100", "50000", "포함"]];
    const r = syncSupplierFile([o], [sup("s")], rows, "pricelist", "2026-12-14");
    expect(r.offers[0]).toMatchObject({ unitPrice: 9000, moq: 100, installFee: 50000, vatIncluded: true });
    expect(r.changes.filter((c) => c.kind === "정보변경").map((c) => c.after).join()).toMatch(/최소주문.*설치비.*부가세|부가세/);
  });
  it("R10 공급처 최소 전략도 원가 미확인 안보다 확정 안을 먼저", () => {
    const item: GoodsItem = { id: "i1", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 1, unit: "개" };
    const item2: GoodsItem = { ...item, id: "i2", model: "N" };
    const off = (id: string, s: string, model: string): Offer => ({ id, supplierId: s, maker: "A", model, spec: "S", packUnit: "1개", unitPrice: 100, vatIncluded: false, stock: 9, status: "판매중", leadDays: 1, docs: [], priceHistory: [] });
    const sups: Supplier[] = [{ ...sup("x"), shippingFee: null }, sup("y"), sup("z")];
    const p = optimize([item, item2], [off("a", "x", "M"), off("b", "x", "N"), off("c", "y", "M"), off("d", "z", "N")], sups, "fewest-suppliers");
    expect(p.complete).toBe(true);
    expect(p.supplierCount).toBe(2);
  });
  it("R11 납기 미확인 품목이 있으면 최장 납기를 확정하지 않음", () => {
    const a: GoodsItem = { id: "a", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 1, unit: "개" };
    const b: GoodsItem = { ...a, id: "b", model: "N" };
    const o = (id: string, model: string, lead: number | null): Offer => ({ id, supplierId: "s", maker: "A", model, spec: "S", packUnit: "1개", unitPrice: 100, vatIncluded: false, stock: 9, status: "판매중", leadDays: lead, docs: [], priceHistory: [] });
    const p = optimize([a, b], [o("1", "M", 7), o("2", "N", null)], [sup("s")], "total-min");
    expect(p.maxLeadDays).toBeNull();
    expect(p.knownMaxLeadDays).toBe(7);
    expect(p.unknownLeadCount).toBe(1);
  });
  it("R-S 재고 파일 기본은 '변경분' — 파일에 없는 상품 재고를 지우지 않음", () => {
    const o1: Offer = { id: "o1", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 1, vatIncluded: false, stock: 5, status: "판매중", leadDays: 1, docs: [], priceHistory: [] };
    const o2: Offer = { ...o1, id: "o2", model: "N", stock: 8 };
    const rows = [["공급처", "제조사", "모델", "규격", "포장단위", "재고"], ["s", "A", "M", "S", "1개", "3"]];
    const r = syncSupplierFile([o1, o2], [sup("s")], rows, "stock", "2026-12-14");
    expect(r.offers.find((x) => x.id === "o2")!.stock).toBe(8);
    const full = syncSupplierFile([o1, o2], [sup("s")], rows, "stock", "2026-12-14", { stockScope: "full" });
    expect(full.offers.find((x) => x.id === "o2")!.stock).toBeNull();
  });
});

describe("참가 자격", () => {
  it("R12 마감 당일 마감 시각이 지나면 불충족, 시각을 모르면 확인필요", () => {
    const n = notice("", { closeAt: "2026-12-14T10:00" });
    expect(chk(n, company(), "2026-12-14T15:00", "deadline").status).toBe("불충족");
    expect(chk(n, company(), "2026-12-14T09:00", "deadline").status).toBe("충족");
    expect(chk(n, company(), "2026-12-14", "deadline").status).toBe("확인필요");
    expect(chk(n, company(), "2026-12-13", "deadline").status).toBe("충족");
  });
  it("R13 '참석한 자에 한하여' 류는 참석 의무, '필수사항이 아닙니다'는 선택", () => {
    const must = ["현장설명: 2026-12-10 10:00, 현장설명에 참석한 자에 한하여 입찰에 참가할 수 있습니다.", "현장설명 참가업체에 한해 견적 제출을 허용한다. 2026-12-10 10:00", "현장설명에 참여한 업체만 입찰서를 제출할 수 있다. 2026-12-10 10:00"];
    for (const t of must) expect(extractRequirements(t).req.briefing?.mandatory, t).toBe(true);
    const opt = ["현장설명회 참석은 필수사항이 아닙니다. 2026-12-10 10:00", "현장설명은 실시하되 참석 여부는 입찰참가자격과 무관하다. 2026-12-10 10:00"];
    for (const t of opt) expect(extractRequirements(t).req.briefing?.mandatory, t).toBe(false);
  });
  it("R14 현장설명 일시가 지나도 참석 완료 등록이면 충족, 미등록이면 확인필요", () => {
    const n = notice("현장설명: 2026-12-10 10:00 (참석 의무)");
    expect(chk(n, company(), "2026-12-14", "briefing").status).toBe("확인필요");
    expect(chk({ ...n, briefingAttendance: { 가람: true } }, company(), "2026-12-14", "briefing").status).toBe("충족");
    expect(chk({ ...n, briefingAttendance: { 가람: false } }, company(), "2026-12-14", "briefing").status).toBe("불충족");
  });
  it("R15 공동수급 허용만으로 충족 아님 — 협력사가 필요한 공고는 구성·지분 확인필요", () => {
    const n = notice("면허: 기계설비공사업을 등록한 업체\n공동수급: 공동이행방식 허용, 구성원 3개사 이하, 지역업체 지분 40% 이상");
    const c = company({ jvPartners: [{ name: "P", region: "경상북도 포항시", licenses: ["기계설비공사업"] }] });
    expect(chk(n, c, "2026-12-01", "jointVenture").status).toBe("확인필요");
    const solo = notice("면허: 실내건축공사업을 등록한 업체\n공동수급: 공동이행방식 허용");
    expect(chk(solo, c, "2026-12-01", "jointVenture").status).toBe("충족");
  });
  it("R16 실적 업종이 다르면 금액이 커도 충족 아님(확인필요)", () => {
    const n = notice("실적: 최근 5년 이내 단일 실내건축공사 1억원 이상 실적 보유");
    const c = company({ performance: [{ title: "도로포장공사", amount: 300_000_000, date: "2025-01-01", kind: "공사" }] });
    expect(chk(n, c, "2026-12-01", "performance").status).toBe("확인필요");
    const ok = company({ performance: [{ title: "가상중 실내건축공사", amount: 300_000_000, date: "2025-01-01", kind: "공사" }] });
    expect(chk(n, ok, "2026-12-01", "performance").status).toBe("충족");
    const future = company({ performance: [{ title: "실내건축공사", amount: 300_000_000, date: "2027-01-01", kind: "공사" }] });
    expect(chk(n, future, "2026-12-01", "performance").status).not.toBe("충족");
  });
  it("R17 소재지 유지 기간 조건이 있으면 현재 소재지만으로 충족 아님", () => {
    const n = notice("지역: 공고일 전일부터 입찰일까지 법인등기부상 본점 소재지가 경상북도에 있는 업체", { noticeAt: "2026-12-01" });
    expect(chk(n, company(), "2026-12-05", "region").status).toBe("확인필요");
    expect(chk(n, company({ regionSince: "2020-01-01" }), "2026-12-05", "region").status).toBe("충족");
  });
  it("R18 공동수급 문장이 허용·불허를 말하지 않으면 확인필요, '인정하지 아니합니다'는 불허", () => {
    expect(extractRequirements("공동수급에 관한 사항은 입찰유의서를 참조하시기 바랍니다.").req.jointVenture).toBeUndefined();
    expect(extractRequirements("공동도급은 인정하지 아니합니다.").req.jointVenture?.allowed).toBe(false);
    expect(extractRequirements("공동수급: 공동이행방식 허용").req.jointVenture?.allowed).toBe(true);
  });
  it("R19 '면제 대상자를 제외하고 5%'는 면제 아님, '제출하지 않아도'는 직접생산 불요", () => {
    expect(extractFacts("입찰보증금은 면제 대상자를 제외하고 입찰금액의 5% 이상을 납부하여야 한다.", "").deposit?.value).toBe(5);
    expect(extractFacts("직접생산확인증명서를 제출하지 않아도 됩니다.", "").directProduction?.value).toBe(false);
  });
  it("R20 참가지역 필터: 지역 제한 없음 공고는 '미확인'이 아니라 통과", () => {
    const n = notice("입찰참가 지역제한: 제한 없음(전국)");
    expect(n.req.regionLimit).toBeNull();
    const db = emptyDb("demo");
    const facts = [deriveFacts(n, { company: db.company, today: "2026-12-01", bidResults: [], projects: [], db })];
    expect(applyFilters(facts, { ...emptyFilter(), joinRegions: ["경상북도"] })).toHaveLength(1);
  });
});

describe("저장", () => {
  it("R21 손상 복구 후 저장해도 정상 백업이 손상본으로 바뀌지 않음, 손상본은 별도 보존", async () => {
    const be = memoryBackend();
    const good = JSON.stringify(emptyDb("live"));
    be.files["bidora-live.json"] = "{bad";
    be.files["bidora-live.json.bak"] = good;
    const s = createStore(be);
    const d = await s.load("live");
    expect(d.mode).toBe("live");
    await s.save("live", d);
    expect(() => JSON.parse(be.files["bidora-live.json.bak"])).not.toThrow();
    expect(Object.keys(be.files).some((k) => k.startsWith("bidora-live-corrupt-"))).toBe(true);
  });
  it("R22 형식만 JSON인 빈 객체·모드 불일치는 손상으로 거부", async () => {
    const be = memoryBackend();
    be.files["bidora-live.json"] = "{}";
    await expect(createStore(be).load("live")).rejects.toBeInstanceOf(DbCorruptError);
    const be2 = memoryBackend();
    be2.files["bidora-live.json"] = JSON.stringify(emptyDb("demo"));
    await expect(createStore(be2).load("live")).rejects.toBeInstanceOf(DbCorruptError);
  });
  it("R23 저장 실패 시 변경을 버리지 않고 다음 시도에서 다시 저장", async () => {
    let fail = true; const saved: number[] = [];
    const q = new SaveQueue<number>(async (d) => { if (fail) throw new Error("디스크"); saved.push(d); });
    q.schedule(1);
    await expect(q.flush()).rejects.toThrow("디스크");
    expect(q.hasPending()).toBe(true);
    fail = false;
    await q.flush();
    expect(saved).toEqual([1]);
    expect(q.hasPending()).toBe(false);
  });
  it("R23 저장 중 새 변경이 들어오면 실패해도 새 변경이 남음", async () => {
    let release!: () => void; const saved: number[] = [];
    const q = new SaveQueue<number>((d) => new Promise((ok, no) => { release = () => (d === 1 ? no(new Error("x")) : (saved.push(d), ok())); }));
    q.schedule(1);
    const p = q.flush();
    q.schedule(2);
    release();
    await expect(p).rejects.toThrow();
    expect(q.hasPending()).toBe(true);
    const p2 = q.flush(); release(); await p2;
    expect(saved).toEqual([2]);
  });
  it("R26 수동 백업 문자열에는 서비스키가 들어가지 않음", async () => {
    const { backupText } = await import("../src/store/db");
    const d = emptyDb("live");
    d.settings.g2bKey = "SECRET-KEY-123";
    expect(backupText(d)).not.toContain("SECRET-KEY-123");
    expect(JSON.parse(backupText(d)).settings.g2bKey).toBe("");
  });
});

describe("나라장터 연동", () => {
  const KEY = "ab+cd/ef==가";
  const q = { key: KEY, kind: "물품" as const, from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-07T00:00:00Z"), rows: 1 };
  const leaks = (u: string | undefined) => [KEY, encodeURIComponent(KEY), new URLSearchParams({ k: KEY }).toString().slice(2)].some((v) => (u ?? "").includes(v));
  it("R27 어떤 오류 경로에서도 기록 주소에 서비스키가 남지 않음", async () => {
    const { fetchG2b } = await import("../src/adapters/g2b");
    const net = await fetchG2b(q, async () => { throw new Error("x"); });
    const http = await fetchG2b(q, async () => ({ ok: false, status: 500, text: async () => "err" }) as unknown as Response);
    const auth = await fetchG2b(q, async () => ({ ok: true, status: 200, text: async () => "<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>30</returnReasonCode><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>" }) as unknown as Response);
    for (const r of [net, http, auth]) { expect(r.ok).toBe(false); expect(leaks((r as { url?: string }).url)).toBe(false); }
  });
  it("R-API 최대 페이지에서 멈추면 부분 수집으로 표시", async () => {
    const { fetchG2b } = await import("../src/adapters/g2b");
    const body = JSON.stringify({ response: { header: { resultCode: "00" }, body: { totalCount: 5, items: [{ bidNtceNo: "1", bidNtceNm: "a", ntceInsttNm: "o" }] } } });
    const r = await fetchG2b(q, async () => ({ ok: true, status: 200, text: async () => body }) as unknown as Response, 2);
    expect(r.ok && r.partial).toBe(true);
    expect(leaks(r.ok ? r.url : "")).toBe(false);
  });
});

describe("CSV 내보내기", () => {
  it("R28 문자열은 앞 공백·제어문자 뒤의 수식 시작 문자도 텍스트 처리, 숫자 타입은 그대로", async () => {
    const { toCsv } = await import("../src/core/csv");
    const out = toCsv([[" =1+1", "\t=cmd", "\r@SUM(A1)", "-2+3", 1234, -5, "정상"]]).slice(1);
    const cells = out.split(",");
    expect(cells[0].startsWith("'") || cells[0].startsWith("\"'")).toBe(true);
    expect(cells[1].startsWith("'") || cells[1].startsWith("\"'")).toBe(true);
    expect(cells[2].startsWith("\"'")).toBe(true);
    expect(cells[3]).toBe("'-2+3");
    expect(cells[4]).toBe("1234");
    expect(cells[5]).toBe("-5");
    expect(cells[6]).toBe("정상");
  });
});

describe("수집 기간 분할", () => {
  it("R-API2 30일 조회는 7일 이하 구간 5개로 나뉘고 빈틈이 없다", async () => {
    const { splitRange } = await import("../src/adapters/g2b");
    const to = new Date("2026-12-14T00:00:00Z"), from = new Date(to.getTime() - 30 * 86400000);
    const r = splitRange(from, to);
    expect(r).toHaveLength(5);
    expect(r[0].from.getTime()).toBe(from.getTime());
    expect(r[4].to.getTime()).toBe(to.getTime());
    for (let i = 1; i < r.length; i++) expect(r[i].from.getTime()).toBe(r[i - 1].to.getTime());
    for (const x of r) expect(x.to.getTime() - x.from.getTime()).toBeLessThanOrEqual(7 * 86400000);
  });
});

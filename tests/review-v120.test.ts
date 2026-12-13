/// <reference types="vite/client" />
/**
 * v1.1.0 재검토(GPT, 2026-12-14, 64/100) 지적 재현 테스트. ID는 재검토서의 NEW-xx.
 * 수정 전 실행해 실패를 확인한 뒤 고쳤다(docs/REVIEW-TRIAGE-v1.2.md).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { breakEvenBid, lineAmount, pct, supplyOf } from "../src/core/money";
import { checkEligibility } from "../src/core/eligibility";
import { extractRequirements } from "../src/core/extract";
import { extractFacts } from "../src/core/filters";
import { optimize } from "../src/core/goods";
import { sourcingTargets } from "../src/core/catalog";
import { createStore, memoryBackend, DbNewerError } from "../src/store/persist";
import { SaveQueue } from "../src/store/saveQueue";
import { emptyDb } from "../src/store/db";
import type { Company, GoodsItem, Notice, Offer, Supplier } from "../src/core/types";

const company = (p: Partial<Company> = {}): Company => ({ name: "가람", region: "경상북도 구미시", licenses: [{ name: "실내건축공사업" }], performance: [], jvPartners: [], ...p });
const notice = (text: string, p: Partial<Notice> = {}): Notice => {
  const x = extractRequirements(text);
  return { id: "N", source: "text", kind: "공사", bidNo: "B", title: "t", org: "o", text, req: x.req, closeAt: x.closeAt, ...p };
};
const chk = (n: Notice, c: Company, now: string, key: string) => checkEligibility(n, c, now).find((x) => x.key === key)!;
// 같은 문자열을 비교해야 하므로 한 번만 만든다(createdAt 이 호출마다 달라짐)
const GOOD = { live: JSON.stringify(emptyDb("live")), demo: JSON.stringify(emptyDb("demo")) };
const good = (mode: "live" | "demo" = "live") => GOOD[mode];

afterEach(() => { vi.useRealTimers(); });

describe("저장 (Top 1)", () => {
  it("NEW-01 저장소 계약: 데스크톱과 같이 JSON 이 아닌 내용은 쓰기 거부", async () => {
    const be = memoryBackend();
    await expect(be.write("bidora-live.json", "{bad")).rejects.toThrow();
  });
  it("NEW-01 문법이 깨진 본 파일: 손상본은 바이트 그대로 보존, 본 파일은 백업으로 복구, 백업은 그대로", async () => {
    const be = memoryBackend();
    be.files["bidora-live.json"] = "{bad";
    be.files["bidora-live.json.bak"] = good();
    const s = createStore(be);
    const d = await s.load("live");
    expect(d.mode).toBe("live");
    const copies = Object.keys(be.files).filter((k) => k.startsWith("bidora-live-corrupt-"));
    expect(copies).toHaveLength(1);
    expect(be.files[copies[0]]).toBe("{bad");
    expect(be.files["bidora-live.json.bak"]).toBe(good());
    expect(JSON.parse(be.files["bidora-live.json"]).mode).toBe("live");
  });
  it("NEW-02 문법은 맞지만 DB가 아닌 본 파일({}, [], 모드만)은 복구 때 정상 백업을 덮지 않음", async () => {
    for (const bad of ["{}", "[]", '{"mode":"live"}']) {
      const be = memoryBackend();
      be.files["bidora-live.json"] = bad;
      be.files["bidora-live.json.bak"] = good();
      const s = createStore(be);
      await s.load("live");
      expect(be.files["bidora-live.json.bak"], bad).toBe(good());
      // 복구 후 한 번 더 저장해도 백업은 정상 DB
      await s.save("live", emptyDb("live"));
      expect(JSON.parse(be.files["bidora-live.json.bak"]).mode, bad).toBe("live");
    }
  });
  it("NEW-03 같은 시각에 세 번 복구해도 손상본 이름이 겹치지 않고 모두 보존", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-14T05:14:28.000Z"));
    const be = memoryBackend();
    const s = createStore(be);
    for (const bad of ["{a", "{b", "{c"]) {
      be.files["bidora-live.json"] = bad;
      be.files["bidora-live.json.bak"] = good();
      await s.load("live");
    }
    const kept = Object.keys(be.files).filter((k) => k.startsWith("bidora-live-corrupt-")).map((k) => be.files[k]).sort();
    expect(kept).toEqual(["{a", "{b", "{c"]);
  });
  it("NEW-03b 이 버전보다 새로운 DB는 복구·덮어쓰기 하지 않고 멈춤", async () => {
    const be = memoryBackend();
    const newer = JSON.stringify({ ...emptyDb("live"), schema: 99 });
    be.files["bidora-live.json"] = newer;
    be.files["bidora-live.json.bak"] = good();
    await expect(createStore(be).load("live")).rejects.toBeInstanceOf(DbNewerError);
    expect(be.files["bidora-live.json"]).toBe(newer);
    expect(Object.keys(be.files).some((k) => k.includes("corrupt"))).toBe(false);
  });
  it("NEW-04 저장이 진행 중이면 '저장 대기 있음'으로 본다", async () => {
    let release!: () => void;
    const q = new SaveQueue<number>(() => new Promise<void>((ok) => { release = ok; }));
    q.schedule(1);
    const p = q.flush();
    await Promise.resolve();
    expect(q.hasPending()).toBe(true);
    release(); await p;
    expect(q.hasPending()).toBe(false);
  });
  it("NEW-05 flush 는 호출 시점까지의 변경이 모두 저장된 뒤에 끝난다(동시 호출 3건 이상)", async () => {
    const releases: (() => void)[] = []; const saved: number[] = []; const order: string[] = [];
    const q = new SaveQueue<number>((d) => new Promise<void>((ok) => { releases.push(() => { saved.push(d); ok(); }); }));
    q.schedule(1);
    const f1 = q.flush().then(() => order.push("first"));
    await Promise.resolve();
    q.schedule(2);
    const f2 = q.flush().then(() => order.push(`second saw ${saved.join()}`));
    const f3 = q.flush().then(() => order.push(`third saw ${saved.join()}`));
    for (let i = 0; i < 20 && releases.length; i++) { releases.shift()!(); await new Promise((r) => setTimeout(r, 0)); }
    await Promise.all([f1, f2, f3]);
    expect(saved).toEqual([1, 2]);
    expect(order.filter((o) => o.startsWith("second") || o.startsWith("third")).every((o) => o.endsWith("1,2"))).toBe(true);
  });
  it("NEW-05b 동시 flush 10건과 중간 변경: 마지막 값이 저장되고 모두 정상 완료", async () => {
    const saved: number[] = [];
    const q = new SaveQueue<number>(async (d) => { await new Promise((r) => setTimeout(r, 1)); saved.push(d); });
    const ps: Promise<void>[] = [];
    for (let i = 1; i <= 10; i++) { q.schedule(i); ps.push(q.flush()); }
    await Promise.all(ps);
    expect(saved[saved.length - 1]).toBe(10);
    expect(q.hasPending()).toBe(false);
  });
});

describe("금액 (Top 2)", () => {
  it("NEW-06 큰 금액·소수 수량에서도 원 단위 정확", () => {
    expect(lineAmount(1, 1_000_000_000_001)).toBe(1_000_000_000_001);
    expect(lineAmount(1, 999_999_999_999_999)).toBe(999_999_999_999_999);
    expect(lineAmount(1_000_000_000.499, 1)).toBe(1_000_000_000);
    expect(lineAmount(1.005, 100)).toBe(101);
    expect(lineAmount(2.5, 3333)).toBe(8333);
    expect(pct(999_999_999_999_999, 3.56)).toBe(35_599_999_999_999);
    expect(pct(1_000_000_000_001, 10)).toBe(100_000_000_000);
  });
  it("NEW-07 손익분기: 큰 금액에서도 정확, 손익분기에서 이익 ≥ 0, 1원 낮으면 음수 (10,000건 독립 검산)", () => {
    expect(breakEvenBid(1_000_000_000_001)).toBe(1_100_000_000_001);
    // 독립 기준: 공급가 = round(b×10/11) 를 BigInt 로 계산
    const sup = (b: bigint) => (b * 20n + 11n) / 22n;
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
    for (let i = 0; i < 10000; i++) {
      const own = i < 5000 ? 1 + (rnd() % 1_000_000) : Number((BigInt(rnd()) * BigInt(rnd()) * 47n) % 100_000_000_000_000n) + 1;
      const b = breakEvenBid(own);
      expect(sup(BigInt(b)) >= BigInt(own), `own ${own}`).toBe(true);
      expect(sup(BigInt(b - 1)) < BigInt(own), `own ${own}`).toBe(true);
      expect(supplyOf(b) - own >= 0).toBe(true);
      expect(supplyOf(b - 1) - own < 0).toBe(true);
    }
  });
  it("NEW-07b 공급가 변환은 money.supplyOf 한 곳에서만(화면·보고서·필터·프로젝트에 '/ 1.1' 직접 계산 금지)", () => {
    // Vite 가 src 아래 모든 .ts/.tsx 원문을 문자열로 읽어 준다
    const src = import.meta.glob("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(src).length).toBeGreaterThan(20);
    const bad = Object.entries(src).filter(([f]) => !f.endsWith("money.ts")).filter(([, t]) => /\/\s*1\.1\b|\*\s*1\.1\b/.test(t)).map(([f]) => f);
    expect(bad).toEqual([]);
  });
});

describe("참가 자격 (Top 3)", () => {
  it("NEW-08 현장설명 문장이 참석 의무·선택을 말하지 않으면 '충족'이 아니라 확인필요", () => {
    const n = notice("현장설명은 별첨을 참조하시기 바랍니다.");
    expect(chk(n, company(), "2026-12-01T09:00", "briefing").status).toBe("확인필요");
    // 명시적 선택은 충족, 명시적 미실시도 충족
    expect(chk(notice("현장설명: 참석은 필수사항이 아닙니다."), company(), "2026-12-01T09:00", "briefing").status).toBe("충족");
    expect(chk(notice("현장설명: 실시하지 않음"), company(), "2026-12-01T09:00", "briefing").status).toBe("충족");
    expect(chk(notice("현장설명: 2026-12-03 14:00, 시설관리실 (참석은 선택)"), company(), "2026-12-01T09:00", "briefing").status).toBe("충족");
    expect(chk(notice("현장설명: 2026-12-03 14:00 (참석하지 않아도 입찰 참가 가능)"), company(), "2026-12-01T09:00", "briefing").status).toBe("충족");
    expect(chk(notice("현장설명: 2026-12-03 14:00 (참석하지 않은 자는 입찰에 참가할 수 없음)"), company(), "2026-12-01T09:00", "briefing").requirement).toBe("참석 의무");
  });
  it("NEW-09 공종이 띄어 쓰여도 같은 공종으로 읽고, 공종을 못 읽으면 다른 공종 실적으로 충족하지 않음", () => {
    const n = notice("실적: 최근 5년 이내 단일 실내건축 공사 실적 1억원 이상");
    const road = company({ performance: [{ title: "도로포장공사", amount: 200_000_000, date: "2025-01-01", kind: "공사" }] });
    expect(chk(n, road, "2026-12-01", "performance").status).not.toBe("충족");
    const same = company({ performance: [{ title: "가상중 실내건축공사", amount: 200_000_000, date: "2025-01-01", kind: "공사" }] });
    expect(chk(n, same, "2026-12-01", "performance").status).toBe("충족");
  });
  it("NEW-10 공동수급 허용 + 중복 참여 불허는 '허용', 참조 안내는 미확인", () => {
    expect(extractRequirements("공동수급은 허용하되 중복 참여는 허용하지 않습니다.").req.jointVenture?.allowed).toBe(true);
    expect(extractRequirements("공동수급(공동이행방식)에 관한 사항은 첨부를 참조하십시오.").req.jointVenture).toBeUndefined();
  });
  it("NEW-11 보증금 '100분의 2.5' 는 2.5%", () => {
    expect(extractFacts("입찰보증금은 입찰금액의 100분의 2.5 이상", "").deposit?.value).toBe(2.5);
  });
  it("NEW-12 현장설명 참석 등록은 기업별 — 우리 회사 참석이 협력사 판정에 쓰이지 않음", () => {
    const n = notice("현장설명: 2026-12-10 10:00, 행정실 (참석하지 않은 자는 입찰에 참가할 수 없음)", { briefingAttendance: { 가람: true } });
    expect(chk(n, company(), "2026-12-11T09:00", "briefing").status).toBe("충족");
    expect(chk(n, company({ name: "협력(가상)" }), "2026-12-11T09:00", "briefing").status).toBe("확인필요");
  });
  it("BUG-12 잔여: 소싱 대상 '참가 가능' 선택도 마감 시각까지 비교", () => {
    const db = emptyDb("demo");
    db.company = company();
    db.notices = [notice("입찰서 제출 마감: 2026-12-22 10:00")];
    expect(sourcingTargets(db, { by: "eligible" }, "2026-12-22", "2026-12-22T11:00")).toHaveLength(0);
  });
});

describe("물품 (Top 4)", () => {
  const sup = (id: string): Supplier => ({ id, name: id, shippingFee: 0, freeShippingOver: null, source: "t" });
  it("NEW-13 같은 상품 두 품목(6+6)은 합산 12개로 최소주문 10을 맞추고 재고 15 안에서 구매", () => {
    const it1: GoodsItem = { id: "i1", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 6, unit: "개" };
    const it2: GoodsItem = { ...it1, id: "i2" };
    const o: Offer = { id: "o", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 10_000, vatIncluded: false, stock: 15, status: "판매중", leadDays: 1, moq: 10, docs: [], priceHistory: [] };
    const p = optimize([it1, it2], [o], [sup("s")], "total-min");
    expect(p.complete).toBe(true);
    expect(p.picks.reduce((a, x) => a + x.qty, 0)).toBe(12);
    expect(p.goodsCost).toBe(120_000);
  });
  it("NEW-13b 합산 수량으로 수량할인 구간 적용", () => {
    const it1: GoodsItem = { id: "i1", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 6, unit: "개" };
    const it2: GoodsItem = { ...it1, id: "i2" };
    const o: Offer = { id: "o", supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", unitPrice: 10_000, vatIncluded: false, stock: 99, status: "판매중", leadDays: 1, discounts: [{ minQty: 10, rate: 10 }], docs: [], priceHistory: [] };
    const p = optimize([it1, it2], [o], [sup("s")], "total-min");
    expect(p.goodsCost).toBe(108_000);
  });
  it("NEW-14 단일 업체 전략: 같은 공급처에 같은 상품 제안이 여러 개면 조합을 비교", () => {
    const it1: GoodsItem = { id: "i1", name: "a", maker: "A", model: "M", spec: "S", packUnit: "1개", qty: 1, unit: "개" };
    const base = { supplierId: "s", maker: "A", model: "M", spec: "S", packUnit: "1개", vatIncluded: false, stock: 9, status: "판매중" as const, leadDays: 1, docs: [], priceHistory: [] };
    const cheap: Offer = { ...base, id: "o-cheap", unitPrice: 900 };
    const dear: Offer = { ...base, id: "o-dear", unitPrice: 1000 };
    const p = optimize([it1], [dear, cheap], [sup("s")], "single");
    expect(p.picks[0].offerId).toBe("o-cheap");
  });
});

describe("연동·보안 (Top 5)", () => {
  const KEY = "ab+cd/ef==가";
  const q = { key: KEY, kind: "물품" as const, from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-07T00:00:00Z"), rows: 1 };
  const leaks = (s: string) => [KEY, encodeURIComponent(KEY), new URLSearchParams({ k: KEY }).toString().slice(2)].some((v) => s.includes(v));
  it("NEW-15 네트워크 예외 메시지에 요청 주소(키 포함)가 들어 있어도 결과·기록에 키가 남지 않음", async () => {
    const { fetchG2b } = await import("../src/adapters/g2b");
    const r = await fetchG2b(q, async (u) => { throw new Error(`요청 실패: ${String(u)}`); });
    expect(leaks(JSON.stringify(r))).toBe(false);
  });
  it("BUG-26 잔여: 서비스키는 DB 파일과 자동 백업(.bak)에 저장하지 않고 별도 파일에 둔다", async () => {
    const be = memoryBackend();
    const s = createStore(be);
    const d = await s.load("live");
    d.settings.g2bKey = KEY;
    await s.save("live", d);
    await s.save("live", d);
    expect(be.files["bidora-live.json"]).not.toContain("ab+cd");
    expect(be.files["bidora-live.json.bak"] ?? "").not.toContain("ab+cd");
    const again = await createStore(be).load("live");
    expect(again.settings.g2bKey).toBe(KEY);
  });
});

describe("구버전 데이터 이전", () => {
  it("v1.1 의 기업 구분 없는 참석 등록은 불러올 때 등록 회사 이름으로 옮긴다", async () => {
    const { migrate } = await import("../src/store/db");
    const d = emptyDb("live");
    d.company.name = "가람";
    d.notices = [{ ...notice("현장설명: 2026-12-10 10:00 (참석 의무)"), briefingAttended: true }];
    const m = migrate(JSON.parse(JSON.stringify(d)), "live");
    expect(m.notices[0].briefingAttendance).toEqual({ 가람: true });
    expect(m.notices[0].briefingAttended).toBeUndefined();
  });
});

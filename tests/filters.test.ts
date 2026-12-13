import { describe, it, expect } from "vitest";
import { extractFacts, deriveFacts, applyFilters, FILTER_DEFS, emptyFilter, recommend, type NoticeFilter } from "../src/core/filters";
import { extractRequirements } from "../src/core/extract";
import type { Company, Notice, BidResult } from "../src/core/types";

const TODAY = "2026-12-14";
const company: Company = {
  name: "테스트건설", region: "경상북도 구미시",
  licenses: [{ name: "실내건축공사업" }],
  performance: [{ title: "학교 화장실", amount: 150000000, date: "2025-08-20", kind: "공사" }],
  jvPartners: [],
};
const mk = (id: string, p: Partial<Notice> & { text: string }): Notice => ({
  id, source: "demo", kind: "공사", bidNo: `B-${id}`, title: `공고 ${id}`, org: "가상교육청", region: "경상북도 구미시",
  closeAt: "2026-12-22T10:00", budget: 100000000, req: extractRequirements(p.text).req, ...p,
});
const A = mk("A", {
  title: "초등학교 화장실 보수공사(재공고)", contractMethod: "제한경쟁(총액)",
  text: `1. 「건설산업기본법」에 의한 실내건축공사업을 등록한 업체
2. 본점 소재지가 경상북도에 있는 업체
3. 현장설명: 2026-12-17 10:00, 행정실 (참석하지 않은 자는 입찰에 참가할 수 없음)
4. 공동수급: 공동이행방식 허용
5. 낙찰자 결정방법: 적격심사
6. 입찰보증금: 입찰금액의 5% 이상
7. 공사기간: 착공일로부터 60일
8. 유찰로 인한 재공고`,
});
const B = mk("B", {
  kind: "물품", title: "A3 복합기 구매", region: "대구광역시 달서구", budget: 4800000, source: "g2b",
  text: `1. 세부품명번호: 4321150101 복합기
2. 직접생산확인증명서를 소지한 업체
3. 제조업체에 한함
4. KC인증 및 우수조달물품 인증 제품
5. 납품기한: 계약일로부터 30일, 설치 포함
6. 공동수급: 불허
7. 낙찰자 결정방법: 최저가`,
});
const C = mk("C", { kind: "용역", title: "안전점검 용역", budget: null, closeAt: "2026-12-10T10:00", text: "입찰서 제출 마감: 2026-12-10 10:00" });

const results: BidResult[] = [
  { bidNo: "x1", title: "", kind: "공사", org: "", openDate: "2026-10-01", basePrice: 1, estPrice: 1, winAmount: 1, bidders: 100, winner: "", source: "csv" },
  { bidNo: "x2", title: "", kind: "공사", org: "", openDate: "2026-11-01", basePrice: 1, estPrice: 1, winAmount: 1, bidders: 200, winner: "", source: "csv" },
];
const ctx = { company, today: TODAY, bidResults: results, projects: [], db: undefined };
const facts = [A, B, C].map((n) => deriveFacts(n, ctx));
const run = (f: Partial<NoticeFilter>) => applyFilters(facts, { ...emptyFilter(), ...f }).map((x) => x.notice.id);

describe("원문 사실 추출(근거 문장 포함)", () => {
  it("낙찰방식·보증금·납기·유찰·현장방문을 뽑는다", () => {
    const f = extractFacts(A.text, A.title);
    expect(f.awardMethod?.value).toBe("적격심사");
    expect(f.deposit?.value).toBe(5);
    expect(f.deliveryDays?.value).toBe(60);
    expect(f.rebid?.value).toBe(true);
    expect(f.awardMethod?.evidence).toContain("적격심사");
  });
  it("세부품명번호·직접생산·제조제한·인증·설치를 뽑는다", () => {
    const f = extractFacts(B.text, B.title);
    expect(f.detailCodes?.value).toEqual(["4321150101"]);
    expect(f.directProduction?.value).toBe(true);
    expect(f.makerLimit?.value).toBe(true);
    expect(f.certs?.value).toEqual(expect.arrayContaining(["KC인증", "우수조달"]));
    expect(f.install?.value).toBe(true);
    expect(f.deliveryDays?.value).toBe(30);
  });
  it("원문에 없으면 null(확인필요)이고 0이나 false로 채우지 않는다", () => {
    const f = extractFacts(C.text, C.title);
    expect(f.deposit).toBeNull();
    expect(f.directProduction).toBeNull();
    expect(f.awardMethod).toBeNull();
  });
});

describe("검색 필터 30종", () => {
  it("필터 정의가 30개이고 출처(공고값·원문·계산·연동)를 밝힌다", () => {
    expect(FILTER_DEFS).toHaveLength(30);
    expect(new Set(FILTER_DEFS.map((d) => d.key)).size).toBe(30);
    for (const d of FILTER_DEFS) expect(["공고값", "원문 추출", "계산", "사용자 입력"]).toContain(d.source);
  });
  it("명칭·번호, 기관, 분야, 플랫폼", () => {
    expect(run({ text: "화장실" })).toEqual(["A"]);
    expect(run({ text: "B-B" })).toEqual(["B"]);
    expect(run({ org: "교육청" })).toEqual(["A", "B", "C"]);
    expect(run({ kinds: ["물품"] })).toEqual(["B"]);
    expect(run({ platforms: ["나라장터"] })).toEqual(["B"]);
  });
  it("참가지역·수행지역은 구분된다", () => {
    expect(run({ joinRegions: ["경상북도"], unknown: "exclude" })).toEqual(["A"]);
    expect(run({ workRegions: ["대구광역시"] })).toEqual(["B"]);
  });
  it("면허: 보유 면허로 참가 가능한 공고만", () => {
    expect(run({ ownLicenseOnly: true, unknown: "exclude" })).toEqual(["A"]);
  });
  it("세부품명번호·금액·계약방식·낙찰방식", () => {
    expect(run({ detailCode: "43211501" })).toEqual(["B"]);
    expect(run({ amountMin: 10000000, unknown: "exclude" })).toEqual(["A"]);
    expect(run({ contractMethod: "제한" })).toEqual(["A"]);
    expect(run({ awardMethods: ["최저가"] })).toEqual(["B"]);
  });
  it("마감: 지난 공고 제외, N일 이내", () => {
    expect(run({ closeWithinDays: 10 })).toEqual(["A", "B"]);
  });
  it("납기·직접생산·제조제한·인증·공동수급", () => {
    expect(run({ deliveryMaxDays: 45, unknown: "exclude" })).toEqual(["B"]);
    expect(run({ directProduction: "required" })).toEqual(["B"]);
    expect(run({ directProduction: "notRequired", unknown: "exclude" })).toEqual([]);
    expect(run({ makerLimit: "none", unknown: "include" })).toEqual(["A", "C"]);
    expect(run({ cert: "KC" })).toEqual(["B"]);
    expect(run({ jointVenture: "allowed" })).toEqual(["A"]);
  });
  it("미확인 처리: include는 확인필요로 남기고 exclude는 제외한다", () => {
    const inc = applyFilters(facts, { ...emptyFilter(), depositMax: 10, unknown: "include" });
    expect(inc.map((x) => x.notice.id)).toEqual(["A", "B", "C"]);
    expect(inc.find((x) => x.notice.id === "C")!.unknownFilters).toContain("보증금");
    expect(run({ depositMax: 10, unknown: "exclude" })).toEqual(["A"]);
  });
  it("실적·현장방문·설치배송·유찰·자격", () => {
    expect(run({ performance: "met", unknown: "exclude" })).toEqual([]); // A는 실적 요구가 원문에 없음
    expect(run({ siteVisit: "required" })).toEqual(["A"]);
    expect(run({ installDelivery: "required" })).toEqual(["B"]);
    expect(run({ rebid: "only" })).toEqual(["A"]);
    expect(run({ verdicts: ["불충족"] })).toEqual(["C"]); // C: 마감 지남
    expect(run({ verdicts: ["확인필요"] })).toEqual(["A", "B"]); // A: 현장설명 참석, B: 지역·면허 원문 없음
  });
  it("예상경쟁수는 같은 분야 과거 개찰 평균이며 자료가 없으면 null", () => {
    const fa = facts.find((x) => x.notice.id === "A")!;
    expect(fa.competitors).toEqual({ value: 150, basis: "공사 과거 개찰 2건 평균 참가업체 수" });
    expect(facts.find((x) => x.notice.id === "B")!.competitors).toBeNull();
    expect(run({ competitorsMax: 120, unknown: "exclude" })).toEqual([]);
  });
  it("원가·이익·선투자금은 원가 검토가 없으면 null", () => {
    expect(facts[0].ownCost).toBeNull();
    expect(run({ costKnown: "known" })).toEqual([]);
    expect(run({ profitMin: 0, unknown: "exclude" })).toEqual([]);
  });
  it("포함어·제외어, 첨부본문 검색", () => {
    expect(run({ include: ["보수"], exclude: ["재공고"] })).toEqual([]);
    expect(run({ exclude: ["재공고"] })).toEqual(["B", "C"]);
    expect(run({ bodyText: "우수조달" })).toEqual(["B"]);
    expect(run({ bodyText: "복합기" })).toEqual(["B"]); // 본문에만 있는 단어
  });
  it("추천점수: 규칙 기반 내역을 함께 내고 낙찰 확률이라는 말을 쓰지 않는다", () => {
    const r = recommend(facts[0]);
    expect(r.score).toBe(r.parts.reduce((s, p) => s + p.points, 0));
    expect(r.parts.map((p) => p.label)).toEqual(["자격", "마감 여유", "원가·이익", "실적 규모"]);
    expect(JSON.stringify(r)).not.toMatch(/확률|승률/);
    expect(run({ scoreMin: 101 })).toEqual([]);
  });
});

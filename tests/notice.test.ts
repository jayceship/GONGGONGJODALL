import { describe, it, expect } from "vitest";
import { extractRequirements, parseKoreanAmount } from "../src/core/extract";
import { checkEligibility } from "../src/core/eligibility";
import { parseQuery, applyQuery } from "../src/core/nlp";
import type { Company, Notice } from "../src/core/types";

export const SAMPLE = `한빛초등학교 노후 화장실 및 교실 바닥 보수공사 입찰공고(가상)
1. 입찰참가자격
 가. 「건설산업기본법」에 의한 실내건축공사업을 등록한 업체
 나. 입찰공고일 전일부터 입찰일까지 법인등기부상 본점 소재지가 경상북도에 있는 업체
 다. 최근 5년 이내 단일 실내건축공사 실적 1억원 이상 보유 업체
2. 현장설명: 2026-12-17 10:00, 한빛초등학교 행정실 (참석하지 않은 자는 입찰에 참가할 수 없음)
3. 공동수급: 공동이행방식 허용 (구성원 3개사 이하, 지역업체 지분 40% 이상)
4. 입찰서 제출 마감: 2026-12-22 10:00
5. 추정가격: 230,000,000원 / 기초금액: 251,300,000원
6. 낙찰하한율: 87.745%`;

describe("원문 추출", () => {
  it("한국어 금액 표기를 원 단위로 바꾼다", () => {
    expect(parseKoreanAmount("1억원")).toBe(100000000);
    expect(parseKoreanAmount("1억 5천만원")).toBe(150000000);
    expect(parseKoreanAmount("5,000만원")).toBe(50000000);
    expect(parseKoreanAmount("230,000,000원")).toBe(230000000);
  });
  it("면허·지역·실적·현장설명·공동수급·기한을 근거 문장과 함께 추출한다", () => {
    const x = extractRequirements(SAMPLE);
    expect(x.req.licenses).toEqual(["실내건축공사업"]);
    expect(x.req.regionLimit).toBe("경상북도");
    expect(x.req.performance).toEqual({ desc: "최근 5년 이내 단일 실내건축공사 실적 1억원 이상", minAmount: 100000000, years: 5 });
    expect(x.req.briefing).toEqual({ mandatory: true, need: "required", at: "2026-12-17T10:00", place: "한빛초등학교 행정실" });
    expect(x.req.jointVenture).toEqual({ allowed: true, type: "공동이행", maxMembers: 3, regionShareMin: 40 });
    expect(x.closeAt).toBe("2026-12-22T10:00");
    expect(x.budget).toBe(230000000);
    expect(x.basePrice).toBe(251300000);
    expect(x.lowerRate).toBe(87.745);
    expect(x.req.evidence.licenses).toContain("실내건축공사업을 등록한 업체");
    expect(x.req.evidence.deadline).toContain("2026-12-22 10:00");
  });
  it("원문에 없는 항목은 undefined(확인필요)로 남긴다", () => {
    const x = extractRequirements("물품 구매 공고. 납품기한 30일.");
    expect(x.req.regionLimit).toBeUndefined();
    expect(x.req.licenses).toEqual([]);
  });
});

const company = (): Company => ({
  name: "가람종합건설(가상)", region: "경상북도 구미시",
  licenses: [{ name: "실내건축공사업", validUntil: "2028-12-31" }],
  performance: [{ title: "○○중 리모델링", amount: 120000000, date: "2024-05-01", kind: "공사", license: "실내건축공사업" }],
  jvPartners: [],
});
const notice = (): Notice => {
  const x = extractRequirements(SAMPLE);
  return { id: "n1", source: "demo", kind: "공사", bidNo: "D-1", title: "t", org: "o", closeAt: x.closeAt, req: x.req, text: SAMPLE };
};

describe("자격 판정", () => {
  it("6항목을 판정하고 근거를 붙인다", () => {
    const c = checkEligibility(notice(), company(), "2026-12-14");
    const by = Object.fromEntries(c.map((x) => [x.key, x.status]));
    // 지역: 원문에 "공고일 전일부터" 유지 조건 → 본점 등기일이 없으면 확인필요(v1.1)
    expect(by).toEqual({ licenses: "충족", region: "확인필요", performance: "충족", briefing: "확인필요", jointVenture: "충족", deadline: "충족" });
    const withSince = Object.fromEntries(checkEligibility({ ...notice(), noticeAt: "2026-12-01" }, { ...company(), regionSince: "2015-03-02" }, "2026-12-14").map((x) => [x.key, x.status]));
    expect(withSince.region).toBe("충족");
    expect(c.find((x) => x.key === "region")!.evidence).toContain("경상북도");
    expect(c.find((x) => x.key === "region")!.basis).toContain("경상북도 구미시");
  });
  it("면허가 없거나 지역이 다르면 불충족", () => {
    const co = company();
    co.licenses = [];
    co.region = "대구광역시 북구";
    const by = Object.fromEntries(checkEligibility(notice(), co, "2026-12-14").map((x) => [x.key, x.status]));
    expect(by.licenses).toBe("불충족");
    expect(by.region).toBe("불충족");
  });
  it("공동수급 허용이고 협력사가 면허를 보유하면 면허는 확인필요(공동수급 보완)", () => {
    const co = company();
    co.licenses = [];
    co.jvPartners = [{ name: "협력(가상)", region: "경상북도 포항시", licenses: ["실내건축공사업"] }];
    const c = checkEligibility(notice(), co, "2026-12-14").find((x) => x.key === "licenses")!;
    expect(c.status).toBe("확인필요");
    expect(c.basis).toContain("공동수급");
  });
  it("현장설명 일시가 지나면 참석 여부 미등록은 확인필요·미참석 등록은 불충족, 마감 지나면 불충족", () => {
    const by = Object.fromEntries(checkEligibility(notice(), company(), "2026-12-23").map((x) => [x.key, x.status]));
    expect(by.briefing).toBe("확인필요");
    expect(by.deadline).toBe("불충족");
    expect(checkEligibility({ ...notice(), briefingAttendance: { [company().name]: false } }, company(), "2026-12-23").find((x) => x.key === "briefing")!.status).toBe("불충족");
  });
  it("실적이 기준 미달이면 불충족, 실적 정보 없으면 확인필요", () => {
    const co = company();
    co.performance[0].amount = 50000000;
    expect(checkEligibility(notice(), co, "2026-12-14").find((x) => x.key === "performance")!.status).toBe("불충족");
    co.performance = [];
    expect(checkEligibility(notice(), co, "2026-12-14").find((x) => x.key === "performance")!.status).toBe("불충족");
    const n = notice();
    n.req.performance = undefined;
    expect(checkEligibility(n, company(), "2026-12-14").find((x) => x.key === "performance")!.status).toBe("확인필요");
  });
});

describe("자연어 검색", () => {
  it("분야·지역·금액·마감·키워드를 해석하고 설명을 붙인다", () => {
    const q = parseQuery("경북 공사 5억 이하 마감 7일 이내 화장실");
    expect(q.kinds).toEqual(["공사"]);
    expect(q.regions).toEqual(["경상북도"]);
    expect(q.maxAmount).toBe(500000000);
    expect(q.closeWithinDays).toBe(7);
    expect(q.keywords).toEqual(["화장실"]);
    expect(q.explain.length).toBe(5);
  });
  it("해석한 조건으로 공고를 거른다", () => {
    const n = notice();
    n.title = "한빛초 화장실 보수"; n.region = "경상북도 구미시"; n.budget = 230000000;
    const other = { ...n, id: "n2", kind: "물품" as const };
    expect(applyQuery([n, other], parseQuery("경북 공사 5억 이하 마감 10일 이내 화장실"), "2026-12-14").map((x) => x.id)).toEqual(["n1"]);
    expect(applyQuery([n], parseQuery("마감 3일 이내"), "2026-12-14")).toHaveLength(0);
  });
});

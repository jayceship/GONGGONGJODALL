import { describe, it, expect, vi } from "vitest";
import { parseCsv, toCsv, noticesFromCsv, bidResultsFromCsv } from "../src/core/csv";
import { bidStats } from "../src/core/analysis";
import { validateConstruction } from "../src/core/validate";
import { setStage } from "../src/core/pipeline";
import { renderReport } from "../src/core/report";
import { projectHash, reviewState } from "../src/core/review";
import { History } from "../src/store/history";
import { createStore, memoryBackend } from "../src/store/persist";
import { buildG2bUrl, parseG2bResponse, fetchG2b } from "../src/adapters/g2b";
import { Scheduler } from "../src/adapters/scheduler";
import { calcConstruction, defaultConstructionRates } from "../src/core/construction";
import { newPipeline } from "../src/core/pipeline";
import type { ConstructionEstimate, Project } from "../src/core/types";

describe("CSV", () => {
  it("BOM·따옴표·쉼표·줄바꿈을 처리한다", () => {
    const rows = parseCsv('﻿이름,금액\r\n"A, 주식회사","1,000"\n"줄\n바꿈",2\n');
    expect(rows).toEqual([["이름", "금액"], ["A, 주식회사", "1,000"], ["줄\n바꿈", "2"]]);
  });
  it("내보내기→가져오기 왕복이 보존된다", () => {
    const data = [["a", "b"], ['x"y', "1,2"], ["=SUM(1)", ""]];
    const text = toCsv(data);
    expect(text.startsWith("﻿")).toBe(true);
    const back = parseCsv(text);
    expect(back[1]).toEqual(['x"y', "1,2"]);
    expect(back[2][0]).toBe("'=SUM(1)"); // 수식 주입 방지
  });
  it("나라장터 형식 공고 CSV를 공고로 바꾸고 누락 열을 보고한다", () => {
    const csv = "공고번호,공고명,공고기관,업무구분,입찰마감일시,추정가격,지역\nR26-1,교실 보수,가상교육청,공사,2026-12-30 10:00,\"120,000,000\",경상북도\n,이름없음,,,,,";
    const r = noticesFromCsv(parseCsv(csv));
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toMatchObject({ bidNo: "R26-1", kind: "공사", budget: 120000000, closeAt: "2026-12-30T10:00", source: "csv" });
    expect(r.errors).toEqual(["3행: 공고번호 또는 공고명 없음"]);
    expect(r.missingColumns).toContain("원문");
  });
  it("개찰결과 CSV를 읽는다", () => {
    const r = bidResultsFromCsv(parseCsv("공고번호,공고명,업무구분,개찰일,기초금액,예정가격,낙찰금액,참가업체수,낙찰업체\nA,x,공사,2026-01-01,100,99,88,5,갑"));
    expect(r.rows[0]).toMatchObject({ bidNo: "A", estPrice: 99, winAmount: 88, bidders: 5 });
  });
});

describe("과거 개찰 분석", () => {
  it("데이터가 없으면 수치를 만들지 않는다(null)", () => {
    expect(bidStats([])).toBeNull();
    expect(bidStats([{ bidNo: "a", title: "", kind: "공사", org: "", openDate: "2026-01-01", basePrice: null, estPrice: null, winAmount: 1, bidders: null, winner: "", source: "csv" }])).toBeNull();
  });
  it("예정가격 대비 낙찰률 통계를 낸다", () => {
    const mk = (est: number, win: number, b: number) => ({ bidNo: String(win), title: "", kind: "공사" as const, org: "", openDate: "2026-01-01", basePrice: est, estPrice: est, winAmount: win, bidders: b, winner: "", source: "csv" });
    const s = bidStats([mk(1000, 880, 10), mk(1000, 900, 20), mk(1000, 870, 30)])!;
    expect(s.n).toBe(3);
    expect(s.meanRate).toBeCloseTo((0.88 + 0.9 + 0.87) / 3, 6);
    expect(s.medianRate).toBeCloseTo(0.88, 6);
    expect(s.minRate).toBeCloseTo(0.87, 6);
    expect(s.meanBidders).toBe(20);
  });
});

const est = (): ConstructionEstimate => ({
  lines: [
    { id: "a", name: "타일", spec: "", unit: "m2", qty: 10, material: 1000, labor: 2000, expense: 0 },
    { id: "b", name: "타일", spec: "", unit: "m2", qty: 0, material: 1000, labor: null, expense: 0 },
  ],
  rates: defaultConstructionRates().map((r) => (r.key === "overhead" ? { ...r, rate: 8 } : r)),
  bidAmount: 1000,
});

describe("누락·불일치 검사", () => {
  it("미확인 단가, 수량 0, 중복 품명, 요율 상한, 손실 투찰을 찾는다", () => {
    const e = est();
    const issues = validateConstruction(e, calcConstruction(e), null);
    const msgs = issues.map((i) => i.msg).join("|");
    expect(msgs).toContain("미확인");
    expect(msgs).toContain("수량 0");
    expect(msgs).toContain("중복 품명");
    expect(msgs).toContain("일반관리비");
    e.lines[1].labor = 0; e.lines[1].qty = 1;
    const i2 = validateConstruction(e, calcConstruction(e), null).map((i) => i.msg).join("|");
    expect(i2).toContain("손익분기");
  });
  it("공고 금액·낙찰하한 참고선과 비교한다", () => {
    const e = est();
    e.lines = [{ id: "a", name: "A", spec: "", unit: "식", qty: 1, material: 1000000, labor: 0, expense: 0 }];
    e.rates = defaultConstructionRates();
    e.bidAmount = 1500000;
    const issues = validateConstruction(e, calcConstruction(e), { budget: 10000000, basePrice: 2000000, lowerRate: 87.745 });
    const msgs = issues.map((i) => i.msg).join("|");
    expect(msgs).toContain("낙찰하한 참고선");
    expect(msgs).toContain("추정가격");
  });
});

describe("진행 단계·검토", () => {
  it("앞 단계 완료 전에는 다음 단계를 완료할 수 없다", () => {
    const p = newPipeline();
    expect(() => setStage(p, "계약", { status: "완료" })).toThrow("먼저 완료");
    const p2 = setStage(setStage(p, "견적", { status: "완료" }), "입찰", { status: "완료", amount: 100 });
    expect(setStage(p2, "계약", { status: "완료" }).find((s) => s.stage === "계약")!.status).toBe("완료");
  });
  it("검토 후 입력이 바뀌면 재검토 필요", () => {
    const proj: Project = { id: "p", noticeId: null, kind: "공사", title: "t", construction: est(), reviewed: null, pipeline: newPipeline(), createdAt: "", updatedAt: "" };
    expect(reviewState(proj)).toBe("미검토");
    proj.reviewed = { at: "x", hash: projectHash(proj), by: "나" };
    expect(reviewState(proj)).toBe("검토완료");
    proj.construction!.bidAmount = 2000;
    expect(reviewState(proj)).toBe("재검토 필요");
  });
  it("보고서는 HTML을 이스케이프하고 핵심 수치를 담는다", () => {
    const e = est();
    e.lines = [{ id: "a", name: "<script>", spec: "", unit: "식", qty: 1, material: 1000, labor: 0, expense: 0 }];
    const html = renderReport({ title: "보고서 <b>", kind: "공사", mode: "demo", construction: e, result: calcConstruction(e), checks: [], issues: [], notice: null, company: null, generatedAt: "2026-12-14 10:00" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("시연 모드");
    expect(html).toContain("부가세");
  });
});

describe("Undo/Redo", () => {
  it("스냅샷을 되돌리고 다시 적용한다", () => {
    const h = new History<{ v: number }>(3);
    h.push({ v: 1 }); h.push({ v: 2 });
    expect(h.undo({ v: 3 })).toEqual({ v: 2 });
    expect(h.redo({ v: 2 })).toEqual({ v: 3 });
    h.push({ v: 4 }); h.push({ v: 5 }); h.push({ v: 6 }); h.push({ v: 7 });
    expect(h.size).toBe(3);
  });
});

describe("저장소", () => {
  it("시연과 실데이터를 다른 파일에 저장하고 재시작 후 유지한다", async () => {
    const be = memoryBackend();
    const s = createStore(be);
    const demo = await s.load("demo");
    const live = await s.load("live");
    expect(demo.notices.length).toBeGreaterThan(0);
    expect(live.notices.length).toBe(0);
    live.company.name = "실회사";
    live.projects.push({ id: "x", noticeId: null, kind: "물품", title: "독립", reviewed: null, pipeline: newPipeline(), createdAt: "", updatedAt: "" });
    await s.save("live", live);
    expect(Object.keys(be.files).filter((f) => !f.endsWith(".bak")).sort()).toEqual(["bidora-demo.json", "bidora-live.json"]);
    const again = await createStore(be).load("live");
    expect(again.company.name).toBe("실회사");
    expect(again.projects[0].title).toBe("독립");
  });
  it("시연 초기화는 시연 DB만 시드로 되돌린다", async () => {
    const be = memoryBackend();
    const s = createStore(be);
    const demo = await s.load("demo");
    demo.notices = [];
    await s.save("demo", demo);
    const live = await s.load("live"); live.company.name = "유지"; await s.save("live", live);
    const reset = await s.resetDemo();
    expect(reset.notices.length).toBeGreaterThan(0);
    expect((await s.load("live")).company.name).toBe("유지");
  });
  it("본 파일이 손상되면 백업에서 복구하고, 둘 다 손상되면 오류(시드로 덮어쓰지 않음)", async () => {
    const be = memoryBackend();
    const s = createStore(be);
    const live = await s.load("live"); live.company.name = "백업본"; await s.save("live", live);
    live.company.name = "최신"; await s.save("live", live); // 이전 본 → .bak
    be.files["bidora-live.json"] = "{깨짐";
    expect((await s.load("live")).company.name).toBe("백업본");
    be.files["bidora-live.json.bak"] = "{깨짐";
    be.files["bidora-live.json"] = "{깨짐";
    await expect(s.load("live")).rejects.toThrow("손상");
  });
});

describe("나라장터 어댑터", () => {
  it("공식 API URL을 분야별로 만든다", () => {
    const u = buildG2bUrl({ key: "K+/=", kind: "공사", from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-02T00:00:00Z"), page: 1 });
    expect(u).toContain("https://apis.data.go.kr/1230000/ad/BidPublicInfoService/getBidPblancListInfoCnstwk?");
    expect(u).toContain("serviceKey=K%2B%2F%3D");
    expect(u).toContain("inqryBgnDt=202612010900");
    expect(u).toContain("type=json");
  });
  it("인증 오류 XML을 상태로 구분한다", () => {
    const r = parseG2bResponse("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>");
    expect(r).toMatchObject({ ok: false, kind: "auth", code: "30" });
  });
  it("정상 JSON을 공고로 변환한다(가짜 fetch)", async () => {
    const body = { response: { header: { resultCode: "00", resultMsg: "NORMAL SERVICE." }, body: { totalCount: 1, items: [{ bidNtceNo: "R26BK0001", bidNtceOrd: "000", bidNtceNm: "OO학교 보수", ntceInsttNm: "가상청", dminsttNm: "가상학교", bidClseDt: "2026-12-20 10:00:00", presmptPrce: "100000000", bidNtceDtlUrl: "https://example.invalid" }] } } };
    const fake = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) }));
    const r = await fetchG2b({ key: "k", kind: "공사", from: new Date(), to: new Date() }, fake as never);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.notices[0]).toMatchObject({ id: "g2b:R26BK0001-000", kind: "공사", title: "OO학교 보수", budget: 100000000, closeAt: "2026-12-20T10:00", source: "g2b" });
    }
  });
  it("키가 없으면 호출하지 않고 상태를 돌려준다", async () => {
    const fake = vi.fn();
    const r = await fetchG2b({ key: "", kind: "물품", from: new Date(), to: new Date() }, fake as never);
    expect(r).toMatchObject({ ok: false, kind: "nokey" });
    expect(fake).not.toHaveBeenCalled();
  });
});

describe("수집 주기", () => {
  it("설정한 간격으로 실행하고 중지한다", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => {});
    const s = new Scheduler(run);
    s.start(10);
    await vi.advanceTimersByTimeAsync(10 * 60000 * 3 + 10);
    expect(run).toHaveBeenCalledTimes(3);
    s.stop();
    await vi.advanceTimersByTimeAsync(10 * 60000 * 3);
    expect(run).toHaveBeenCalledTimes(3);
    expect(() => s.start(1)).toThrow("최소");
    vi.useRealTimers();
  });
});

import { noticeConsistency } from "../src/core/validate";
describe("공고 목록값·원문 대조", () => {
  it("불일치와 누락을 구분한다", () => {
    const issues = noticeConsistency({ closeAt: "2026-12-22T10:00", budget: 200000000, basePrice: null, lowerRate: null, text: "" }, { closeAt: "2026-12-22T10:00", budget: 230000000, basePrice: 251300000, lowerRate: null });
    expect(issues.map((i) => `${i.target}:${i.level}`)).toEqual(["추정가격:경고", "기초금액:참고", "낙찰하한율:참고"]);
  });
});

import { offersFromCsv } from "../src/core/csv";
describe("공급처 가격표 CSV", () => {
  it("단가 빈 칸은 미확인, 재고 0은 품절, 새 공급처는 생성", () => {
    const r = offersFromCsv(parseCsv("공급처,제조사,모델,규격,포장단위,단가,부가세포함,재고,납기,배송비\n갑상사,가온,GX-1,A4,1대,,N,3,5,3000\n갑상사,가온,GX-2,A4,1대,\"10,000\",Y,0,5,3000\n,가온,X,,,1,,,,"), []);
    expect(r.suppliers).toHaveLength(1);
    expect(r.offers[0]).toMatchObject({ unitPrice: null, status: "확인필요", vatIncluded: false });
    expect(r.offers[1]).toMatchObject({ unitPrice: 10000, status: "품절", vatIncluded: true });
    expect(r.errors).toEqual(["4행: 공급처 또는 모델 없음"]);
  });
});

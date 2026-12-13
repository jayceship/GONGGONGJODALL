/**
 * 공고 검색 필터 30종.
 * 값마다 출처를 구분한다: 공고값(API·CSV 필드) / 원문 추출(근거 문장 보관) / 계산(회사·원가·개찰 자료) / 사용자 입력.
 * 원문이나 자료에 없는 값은 null(확인필요)이며 0이나 false로 채우지 않는다.
 */
import { supplyOf } from "./money";
import { canonicalRegion } from "./extract";
import { checkEligibility, overall, type Check } from "./eligibility";
import { projectSummary } from "./projects";
import type { BidResult, Company, Db, Kind, Notice, Project, Verdict } from "./types";

export type Fact<T> = { value: T; evidence: string } | null;

export interface TextFacts {
  awardMethod: Fact<string>;
  deposit: Fact<number>; // 입찰보증금 %, 면제=0
  deliveryDays: Fact<number>;
  rebid: Fact<boolean>;
  detailCodes: Fact<string[]>;
  directProduction: Fact<boolean>;
  makerLimit: Fact<boolean>;
  certs: Fact<string[]>;
  install: Fact<boolean>;
  siteVisit: Fact<boolean>;
}

const lineOf = (text: string, re: RegExp) => text.split(/\r?\n/).map((l) => l.trim()).find((l) => re.test(l)) ?? "";
const AWARD = ["적격심사", "제한적최저가", "최저가", "협상", "종합심사", "2단계", "희망수량"];
const CERTS: [string, RegExp][] = [["KC인증", /KC\s?인증/i], ["우수조달", /우수조달/], ["성능인증", /성능인증/], ["GS인증", /GS\s?인증/i], ["환경표지", /환경표지|녹색인증/], ["ISO", /ISO\s?\d{4,5}/i]];

/** 원문에서 필터용 사실을 뽑는다. 값마다 근거 문장을 남긴다. */
export function extractFacts(text: string, title = ""): TextFacts {
  const all = `${title}\n${text}`;
  const f = <T>(re: RegExp, fn: (m: RegExpMatchArray, line: string) => T | undefined): Fact<T> => {
    const line = lineOf(all, re);
    if (!line) return null;
    const m = line.match(re)!;
    const v = fn(m, line);
    return v === undefined ? null : { value: v, evidence: line };
  };
  const award = f(/낙찰자?\s*결정\s*방법|낙찰\s*방식/, (_m, line) => {
    const rest = line.replace(/^.*?(낙찰자?\s*결정\s*방법|낙찰\s*방식)\s*[:：]?\s*/, "");
    return AWARD.find((a) => rest.replace(/\s/g, "").includes(a)) ?? (rest.trim() || undefined);
  });
  const deposit = f(/입찰\s*보증금/, (_m, line) => {
    // "면제 대상자를 제외하고 5%" 처럼 조건부 면제는 면제로 보지 않는다
    const rates = [...line.matchAll(/(\d+(?:\.\d+)?)\s*%|100\s*분의\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1] ?? m[2]));
    if (/면제/.test(line) && !rates.length && !/(제외|외에는|아닌)/.test(line)) return 0;
    // 서로 다른 비율이 둘 이상이면 어느 것이 적용되는지 단정하지 않는다(확인필요)
    if (new Set(rates).size > 1) return undefined;
    return rates.length ? rates[0] : undefined;
  });
  const delivery = f(/(착공일|착수일|계약일|납품일)\s*(로|으로)?부터\s*\d+\s*일|납품\s*기한[^\n]*?\d+\s*일|공사\s*기간[^\n]*?\d+\s*일/, (_m, line) => {
    const p = line.match(/(\d+)\s*일/);
    return p ? Number(p[1]) : undefined;
  });
  const rebidLine = lineOf(all, /재공고|유찰/);
  const codes = [...all.matchAll(/세부\s*품명\s*(?:번호)?\s*[:：]?\s*(\d{8,10})/g)].map((m) => m[1]);
  const direct = f(/직접\s*생산/, (_m, line) => !/(불요|면제|해당\s?없음|제외|않아도|아니하여도|필요\s?없|요구하지\s?않)/.test(line));
  const maker = f(/제조\s*(업체|사|업자)\s*(에|로|으로)?\s*(한함|한정|제한)/, () => true);
  const certs = CERTS.filter(([, re]) => re.test(all)).map(([n]) => n);
  const certLine = certs.length ? lineOf(all, CERTS.find(([n]) => n === certs[0])![1]) : "";
  const install = f(/설치|배송|납품\s*장소/, () => true);
  const site = f(/현장\s*(설명|방문|확인)/, (_m, line) => (/현장\s*(설명|방문|확인)[^,，(（]*?(없음|미실시|생략)/.test(line) && !/\d{4}-\d{2}-\d{2}/.test(line) ? false : /(참석|필수|의무|참가할 수 없)/.test(line) || /현장\s*(방문|확인)/.test(line) ? true : undefined));
  return {
    awardMethod: award,
    deposit,
    deliveryDays: delivery,
    rebid: { value: !!rebidLine, evidence: rebidLine || "제목·원문에 재공고·유찰 표기 없음" },
    detailCodes: codes.length ? { value: codes, evidence: lineOf(all, /세부\s*품명/) } : null,
    directProduction: direct,
    makerLimit: maker,
    certs: certs.length ? { value: certs, evidence: certLine } : null,
    install,
    siteVisit: site,
  };
}

export const PLATFORM_OF: Record<string, string> = { g2b: "나라장터", csv: "CSV 가져오기", demo: "시연", manual: "수동 입력", text: "원문 붙여넣기", d2b: "국방전자조달" };

export interface FactsCtx { company: Company; today: string; /** 있으면 마감 시각까지 비교 */ now?: string; bidResults: BidResult[]; projects: Project[]; db?: Db }

export interface NoticeFacts extends TextFacts {
  notice: Notice;
  platform: string;
  joinRegion: string | null | undefined; // null=제한 없음, undefined=확인필요
  workRegion: string | null;
  checks: Check[];
  verdict: Verdict;
  amount: number | null;
  closeDays: number | null;
  jv: "allowed" | "forbidden" | null;
  perfStatus: Verdict;
  competitors: { value: number; basis: string } | null;
  ownCost: number | null;
  profit: number | null;
  profitRate: number | null;
  upfront: number | null; // 선투자금 = 실행원가(대금 수령 전 지출)
}

export function deriveFacts(n: Notice, ctx: FactsCtx): NoticeFacts {
  const checks = checkEligibility(n, ctx.company, ctx.now ?? ctx.today);
  const tf = extractFacts(n.text, n.title);
  const past = ctx.bidResults.filter((b) => b.kind === n.kind && b.bidders !== null);
  const proj = ctx.projects.find((p) => p.noticeId === n.id);
  const sum = proj && ctx.db ? projectSummary(proj, ctx.db) : null;
  const jv = n.req.jointVenture ? (n.req.jointVenture.allowed ? "allowed" : "forbidden") : null;
  return {
    ...tf,
    notice: n,
    platform: PLATFORM_OF[n.source] ?? n.source,
    joinRegion: n.req.regionLimit,
    workRegion: canonicalRegion(n.region ?? "") ?? null,
    checks,
    verdict: overall(checks),
    amount: n.budget ?? n.basePrice ?? null,
    closeDays: n.closeAt ? Math.round((Date.parse(n.closeAt.slice(0, 10)) - Date.parse(ctx.today)) / 86400000) : null,
    jv,
    perfStatus: checks.find((c) => c.key === "performance")?.status ?? "확인필요",
    competitors: past.length ? { value: Math.round((past.reduce((s, b) => s + (b.bidders ?? 0), 0) / past.length) * 10) / 10, basis: `${n.kind} 과거 개찰 ${past.length}건 평균 참가업체 수` } : null,
    ownCost: sum?.ownCost ?? null,
    profit: sum?.profit ?? null,
    profitRate: sum && sum.profit !== null && sum.bid ? Math.round((sum.profit / supplyOf(sum.bid)) * 10000) / 100 : null,
    upfront: sum?.ownCost ?? null,
  };
}

export type Tri = "any" | "required" | "notRequired";
export interface NoticeFilter {
  unknown: "include" | "exclude"; // 확인필요 값 처리
  text: string; // 1 명칭·번호
  platforms: string[]; // 2
  org: string; // 3
  joinRegions: string[]; // 4 참가지역(입찰참가 지역제한)
  workRegions: string[]; // 5 수행지역(현장·납품지)
  kinds: Kind[]; // 6
  ownLicenseOnly: boolean; // 7 면허
  detailCode: string; // 8 세부품명번호(앞자리 일치)
  amountMin: number | null; amountMax: number | null; // 9
  contractMethod: string; // 10
  awardMethods: string[]; // 11
  closeWithinDays: number | null; // 12 (지난 공고 제외)
  deliveryMaxDays: number | null; // 13
  performance: "any" | "met" | "notMet"; // 14
  directProduction: Tri; // 15
  makerLimit: "any" | "limited" | "none"; // 16
  cert: string; // 17
  jointVenture: "any" | "allowed" | "forbidden"; // 18
  competitorsMax: number | null; // 19
  rebid: "any" | "only" | "exclude"; // 20
  costKnown: "any" | "known" | "unknown"; // 21
  profitMin: number | null; profitRateMin: number | null; // 22
  upfrontMax: number | null; // 23
  siteVisit: Tri; // 24
  installDelivery: Tri; // 25
  verdicts: Verdict[]; // 26
  depositMax: number | null; // 27
  include: string[]; exclude: string[]; // 28
  scoreMin: number | null; // 29
  bodyText: string; // 30 첨부·본문
}

export const emptyFilter = (): NoticeFilter => ({
  unknown: "exclude", text: "", platforms: [], org: "", joinRegions: [], workRegions: [], kinds: [], ownLicenseOnly: false, detailCode: "",
  amountMin: null, amountMax: null, contractMethod: "", awardMethods: [], closeWithinDays: null, deliveryMaxDays: null, performance: "any",
  directProduction: "any", makerLimit: "any", cert: "", jointVenture: "any", competitorsMax: null, rebid: "any", costKnown: "any",
  profitMin: null, profitRateMin: null, upfrontMax: null, siteVisit: "any", installDelivery: "any", verdicts: [], depositMax: null,
  include: [], exclude: [], scoreMin: null, bodyText: "",
});

export type FilterSource = "공고값" | "원문 추출" | "계산" | "사용자 입력";
export const FILTER_DEFS: { key: string; label: string; source: FilterSource; note: string }[] = [
  { key: "text", label: "명칭·번호", source: "공고값", note: "공고명·공고번호" },
  { key: "platforms", label: "플랫폼", source: "공고값", note: "수집 경로. 미연동 플랫폼은 CSV·수동으로만 들어옴" },
  { key: "org", label: "기관", source: "공고값", note: "공고기관·수요기관" },
  { key: "joinRegions", label: "참가지역", source: "원문 추출", note: "입찰참가 본점 소재지 제한" },
  { key: "workRegions", label: "수행지역", source: "공고값", note: "현장·납품 지역" },
  { key: "kinds", label: "분야", source: "공고값", note: "공사·용역·물품" },
  { key: "ownLicenseOnly", label: "면허", source: "계산", note: "회사 보유 면허로 판정" },
  { key: "detailCode", label: "세부품명번호", source: "원문 추출", note: "앞자리 일치. API 품목 필드는 미연동" },
  { key: "amount", label: "금액", source: "공고값", note: "추정가격(없으면 기초금액)" },
  { key: "contractMethod", label: "계약방식", source: "공고값", note: "일반·제한·지명·수의 등" },
  { key: "awardMethods", label: "낙찰방식", source: "원문 추출", note: "적격심사·최저가·협상 등" },
  { key: "closeWithinDays", label: "마감", source: "공고값", note: "N일 이내, 지난 공고 제외" },
  { key: "deliveryMaxDays", label: "납기", source: "원문 추출", note: "착공·착수·계약일로부터 일수" },
  { key: "performance", label: "실적", source: "계산", note: "회사 실적과 요구 실적 비교" },
  { key: "directProduction", label: "직접생산", source: "원문 추출", note: "직접생산확인 요구 여부" },
  { key: "makerLimit", label: "제조제한", source: "원문 추출", note: "제조업체 한정 여부" },
  { key: "cert", label: "인증", source: "원문 추출", note: "KC·우수조달·성능·GS·환경표지·ISO" },
  { key: "jointVenture", label: "공동수급", source: "원문 추출", note: "허용·불허" },
  { key: "competitorsMax", label: "예상경쟁수", source: "계산", note: "같은 분야 과거 개찰 평균 참가업체 수(예측 아님)" },
  { key: "rebid", label: "유찰", source: "원문 추출", note: "재공고·유찰 표기" },
  { key: "costKnown", label: "원가", source: "계산", note: "원가 검토 산출 여부" },
  { key: "profit", label: "이익률·이익", source: "계산", note: "투찰액 기준 예상 이익(사용자 입력 원가 기준)" },
  { key: "upfrontMax", label: "선투자금", source: "계산", note: "실행원가 = 대금 수령 전 지출 추정" },
  { key: "siteVisit", label: "현장방문", source: "원문 추출", note: "현장설명 참석 의무·현장 확인" },
  { key: "installDelivery", label: "설치배송", source: "원문 추출", note: "설치·배송·납품장소 조건" },
  { key: "verdicts", label: "자격", source: "계산", note: "6항목 종합 판정" },
  { key: "depositMax", label: "보증금", source: "원문 추출", note: "입찰보증금 %(면제=0)" },
  { key: "words", label: "포함·제외어", source: "사용자 입력", note: "공고명·원문 전체" },
  { key: "scoreMin", label: "추천점수", source: "계산", note: "규칙 점수 내역 공개. 낙찰 가능성과 무관" },
  { key: "bodyText", label: "첨부본문", source: "원문 추출", note: "붙여넣기·첨부 텍스트 안에서만 검색" },
];

export interface ScorePart { label: string; points: number; max: number; reason: string }
/** 추천점수: 공개된 규칙의 합(100점). 낙찰 가능성이나 수익 예측이 아니다. */
export function recommend(f: NoticeFacts, company?: Company): { score: number; parts: ScorePart[] } {
  const parts: ScorePart[] = [];
  parts.push({ label: "자격", max: 40, points: f.verdict === "충족" ? 40 : f.verdict === "확인필요" ? 20 : 0, reason: `종합 ${f.verdict}` });
  const d = f.closeDays;
  parts.push({ label: "마감 여유", max: 20, points: d === null ? 0 : d >= 5 ? 20 : d >= 2 ? 10 : 0, reason: d === null ? "마감 미확인" : d < 0 ? "마감 지남" : `D-${d}` });
  parts.push({ label: "원가·이익", max: 20, points: f.profit === null ? 0 : f.profit > 0 ? 20 : 5, reason: f.profit === null ? "원가 검토 전" : `예상 이익 ${f.profit.toLocaleString("ko-KR")}원` });
  const perf = company ? Math.max(0, ...company.performance.filter((p) => p.kind === f.notice.kind).map((p) => p.amount)) : null;
  const scale = f.amount !== null && perf !== null && perf > 0 ? perf >= f.amount * 0.5 : null;
  parts.push({ label: "실적 규모", max: 20, points: scale ? 20 : 0, reason: scale === null ? "금액 또는 같은 분야 실적 없음" : scale ? "같은 분야 최대 실적 ≥ 금액의 50%" : "같은 분야 최대 실적 < 금액의 50%" });
  return { score: parts.reduce((s, p) => s + p.points, 0), parts };
}

export interface Filtered { notice: Notice; facts: NoticeFacts; unknownFilters: string[]; score: number }

const has = (hay: string, needle: string) => hay.toLowerCase().includes(needle.trim().toLowerCase());

export function applyFilters(all: NoticeFacts[], f: NoticeFilter, company?: Company): Filtered[] {
  const out: Filtered[] = [];
  for (const x of all) {
    const n = x.notice;
    const unk: string[] = [];
    // 값이 미확인일 때: include 면 확인필요로 남기고, exclude 면 제외
    const gate = (label: string, value: unknown, pass: () => boolean): boolean => {
      if (value === null || value === undefined) { unk.push(label); return f.unknown === "include"; }
      return pass();
    };
    const tri = (t: Tri, label: string, fact: Fact<boolean>) => t === "any" || gate(label, fact, () => fact!.value === (t === "required"));
    const sc = recommend(x, company).score;
    const body = `${n.title}\n${n.text}`;
    const ok =
      (!f.text.trim() || has(`${n.title} ${n.bidNo}`, f.text)) &&
      (!f.platforms.length || f.platforms.includes(x.platform)) &&
      (!f.org.trim() || has(`${n.org} ${n.demandOrg ?? ""}`, f.org)) &&
      (!f.joinRegions.length || x.joinRegion === null /* 지역 제한 없음 = 어디서나 참가 가능 */ || gate("참가지역", x.joinRegion, () => f.joinRegions.includes(x.joinRegion!))) &&
      (!f.workRegions.length || gate("수행지역", x.workRegion, () => f.workRegions.includes(x.workRegion!))) &&
      (!f.kinds.length || f.kinds.includes(n.kind)) &&
      (!f.ownLicenseOnly || gate("면허", n.req.licenses.length ? true : null, () => x.checks.find((c) => c.key === "licenses")!.status !== "불충족")) &&
      (!f.detailCode.trim() || gate("세부품명번호", x.detailCodes, () => x.detailCodes!.value.some((c) => c.startsWith(f.detailCode.trim())))) &&
      (f.amountMin === null || gate("금액", x.amount, () => x.amount! >= f.amountMin!)) &&
      (f.amountMax === null || gate("금액", x.amount, () => x.amount! <= f.amountMax!)) &&
      (!f.contractMethod.trim() || has(n.contractMethod ?? "", f.contractMethod)) &&
      (!f.awardMethods.length || gate("낙찰방식", x.awardMethod, () => f.awardMethods.includes(x.awardMethod!.value))) &&
      (f.closeWithinDays === null || gate("마감", x.closeDays, () => x.closeDays! >= 0 && x.closeDays! <= f.closeWithinDays!)) &&
      (f.deliveryMaxDays === null || gate("납기", x.deliveryDays, () => x.deliveryDays!.value <= f.deliveryMaxDays!)) &&
      (f.performance === "any" || gate("실적", x.perfStatus === "확인필요" ? null : x.perfStatus, () => (x.perfStatus === "충족") === (f.performance === "met"))) &&
      tri(f.directProduction, "직접생산", x.directProduction) &&
      (f.makerLimit === "any" || gate("제조제한", f.makerLimit === "none" ? x.makerLimit ?? undefined : x.makerLimit, () => x.makerLimit!.value === (f.makerLimit === "limited"))) &&
      (!f.cert.trim() || gate("인증", x.certs, () => x.certs!.value.some((c) => has(c, f.cert)))) &&
      (f.jointVenture === "any" || gate("공동수급", x.jv, () => x.jv === f.jointVenture)) &&
      (f.competitorsMax === null || gate("예상경쟁수", x.competitors, () => x.competitors!.value <= f.competitorsMax!)) &&
      (f.rebid === "any" || (f.rebid === "only") === !!x.rebid?.value) &&
      (f.costKnown === "any" || (f.costKnown === "known") === (x.ownCost !== null)) &&
      (f.profitMin === null || gate("이익", x.profit, () => x.profit! >= f.profitMin!)) &&
      (f.profitRateMin === null || gate("이익률", x.profitRate, () => x.profitRate! >= f.profitRateMin!)) &&
      (f.upfrontMax === null || gate("선투자금", x.upfront, () => x.upfront! <= f.upfrontMax!)) &&
      tri(f.siteVisit, "현장방문", x.siteVisit) &&
      tri(f.installDelivery, "설치배송", x.install) &&
      (!f.verdicts.length || f.verdicts.includes(x.verdict)) &&
      (f.depositMax === null || gate("보증금", x.deposit, () => x.deposit!.value <= f.depositMax!)) &&
      f.include.every((w) => !w.trim() || has(body, w)) &&
      !f.exclude.some((w) => w.trim() && has(body, w)) &&
      (f.scoreMin === null || sc >= f.scoreMin) &&
      (!f.bodyText.trim() || has(n.text, f.bodyText));
    if (ok) out.push({ notice: n, facts: x, unknownFilters: [...new Set(unk)], score: sc });
  }
  return out;
}

/** 사용 중인 필터 개수(요약 표시용) */
export function activeFilterCount(f: NoticeFilter): number {
  const e = emptyFilter();
  return (Object.keys(e) as (keyof NoticeFilter)[]).filter((k) => k !== "unknown" && JSON.stringify(f[k]) !== JSON.stringify(e[k])).length;
}

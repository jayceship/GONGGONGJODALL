import { defaultConstructionRates } from "../core/construction";
import { extractRequirements } from "../core/extract";
import { newPipeline, setStage } from "../core/pipeline";
import type { BidResult, Company, Db, GoodsItem, Kind, Notice, Offer, Project, Supplier } from "../core/types";
import { emptyDb } from "./db";

/** 시연 데이터는 모두 가상이다. 날짜는 초기화 시점 기준 상대값으로 만들어 언제 시연해도 마감 전 상태가 된다. */
const pad = (n: number) => String(n).padStart(2, "0");
function rel(base: Date, days: number, hh = 10, mm = 0) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hh, mm);
  return { iso: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hh)}:${pad(mm)}`, text: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(hh)}:${pad(mm)}`, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
}

function mkNotice(p: { id: string; kind: Kind; bidNo: string; title: string; org: string; demandOrg?: string; region: string; text: string; noticeAt: string; items?: GoodsItem[]; contractMethod?: string }): Notice {
  const x = extractRequirements(p.text);
  return {
    id: p.id, source: "demo", kind: p.kind, bidNo: p.bidNo, title: p.title, org: p.org, demandOrg: p.demandOrg, region: p.region,
    noticeAt: p.noticeAt, closeAt: x.closeAt, openAt: x.closeAt ? x.closeAt.slice(0, 11) + "11:00" : null,
    budget: x.budget, basePrice: x.basePrice, lowerRate: x.lowerRate, contractMethod: p.contractMethod ?? "제한경쟁(총액)",
    req: x.req, text: p.text, items: p.items, fetchedAt: p.noticeAt,
  };
}

export function demoCompany(): Company {
  return {
    name: "가람종합건설(가상)",
    bizNo: "000-00-00000",
    region: "경상북도 구미시",
    regionSince: "2015-03-02", // 가상 본점 등기일(지역 유지기간 판정용)
    licenses: [
      { name: "실내건축공사업", regNo: "가상-실내-0001", validUntil: "2028-12-31" },
      { name: "기계설비공사업", regNo: "가상-기계-0002", validUntil: "2027-06-30" },
      { name: "건설기술용역업", regNo: "가상-용역-0003", validUntil: "2028-03-31" },
    ],
    performance: [
      { title: "가상중학교 화장실 개선공사", amount: 142000000, date: "2025-08-20", kind: "공사", license: "실내건축공사업" },
      { title: "가상읍 행정복지센터 내부 리모델링", amount: 96000000, date: "2024-11-05", kind: "공사", license: "실내건축공사업" },
      { title: "가상초 급식실 바닥 보수", amount: 58000000, date: "2023-04-12", kind: "공사", license: "실내건축공사업" },
      { title: "가상시 공공청사 정기 안전점검", amount: 61000000, date: "2025-03-30", kind: "용역", license: "건설기술용역업" },
      { title: "가상교육청 사무기기 납품", amount: 18400000, date: "2025-09-10", kind: "물품" },
    ],
    jvPartners: [
      { name: "한결전기(가상)", region: "경상북도 포항시", licenses: ["전기공사업"] },
      { name: "대명방수(가상)", region: "대구광역시 달서구", licenses: ["실내건축공사업", "지붕판금·건축물조립공사업"] },
    ],
  };
}

function constructionProject(now: Date, noticeId: string): Project {
  const L = (id: string, name: string, spec: string, unit: string, qty: number, material: number, labor: number, expense: number) => ({ id, name, spec, unit, qty, material, labor, expense });
  const t = now.toISOString();
  return {
    id: "P-C1", noticeId, kind: "공사", title: "한빛초등학교 노후 화장실 및 교실 바닥 보수공사",
    construction: {
      lines: [
        L("c01", "기존 바닥재 철거", "데코타일", "m2", 840, 0, 6800, 300),
        L("c02", "화장실 벽·바닥 타일 철거", "", "m2", 520, 0, 14500, 900),
        L("c03", "폐기물 처리", "혼합건설폐기물", "ton", 76, 0, 0, 128000),
        L("c04", "바닥 방수", "우레탄 도막 2mm", "m2", 240, 18400, 16200, 600),
        L("c05", "바닥 타일", "300×300 자기질", "m2", 240, 24500, 31800, 1100),
        L("c06", "벽 타일", "300×600 도기질", "m2", 280, 21300, 29600, 1000),
        L("c07", "양변기 교체", "절수형", "EA", 36, 285000, 92000, 4000),
        L("c08", "소변기 교체", "센서형", "EA", 16, 342000, 88000, 4000),
        L("c09", "세면대 교체", "일체형", "EA", 20, 168000, 74000, 3000),
        L("c10", "화장실 칸막이", "큐비클 HPL", "칸", 36, 480000, 118000, 6000),
        L("c11", "교실 바닥재", "데코타일 3T", "m2", 840, 15800, 9600, 400),
        L("c12", "걸레받이", "PVC 100mm", "m", 760, 2400, 2100, 0),
        L("c13", "벽체 도장", "수성 2회", "m2", 1800, 1350, 4200, 120),
        L("c14", "가설 및 보양", "", "식", 1, 2400000, 4800000, 1600000),
      ],
      rates: defaultConstructionRates(),
      bidAmount: 222800000,
    },
    reviewed: null,
    pipeline: setStage(newPipeline(), "견적", { status: "진행", date: rel(now, 0).date, note: "물량내역 작성 중" }),
    createdAt: t, updatedAt: t,
  };
}

function serviceProject(now: Date, noticeId: string): Project {
  const t = now.toISOString();
  return {
    id: "P-S1", noticeId, kind: "용역", title: "관내 학교 시설물 정기 안전점검 용역",
    service: {
      months: 3,
      staff: [
        { id: "s1", role: "책임기술자", grade: "특급", headcount: 1, hours: 96, rate: 58000 },
        { id: "s2", role: "점검기술자", grade: "고급", headcount: 1, hours: 128, rate: 45000 },
        { id: "s3", role: "점검기술자", grade: "중급", headcount: 2, hours: 128, rate: 36000 },
        { id: "s4", role: "보조기술자", grade: "초급", headcount: 2, hours: 96, rate: 28000 },
      ],
      expenses: [
        { id: "e1", name: "여비(현장 출장)", qty: 24, unitPrice: 55000 },
        { id: "e2", name: "측정장비 사용료", qty: 1, unitPrice: 1800000 },
        { id: "e3", name: "보고서 인쇄·제본", qty: 10, unitPrice: 45000 },
        { id: "e4", name: "차량 운행비", qty: 3, unitPrice: 600000 },
      ],
      overheadRate: 110,
      techFeeRate: 20,
      deliverables: [
        { id: "d1", name: "착수계·수행계획서", due: "착수 후 7일", status: "예정" },
        { id: "d2", name: "학교별 점검 체크리스트", due: "착수 후 30일", status: "예정" },
        { id: "d3", name: "중간보고서", due: "착수 후 45일", status: "예정" },
        { id: "d4", name: "시설물 상태평가표", due: "착수 후 80일", status: "예정" },
        { id: "d5", name: "최종보고서", due: "착수 후 90일", status: "예정" },
      ],
      bidAmount: null,
    },
    reviewed: null, pipeline: newPipeline(), createdAt: t, updatedAt: t,
  };
}

export function demoGoods(): { items: GoodsItem[]; suppliers: Supplier[]; offers: Offer[] } {
  const items: GoodsItem[] = [
    { id: "g1", name: "A3 컬러 복합기", maker: "가온전자", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", qty: 2, unit: "대", needInstall: true, requiredDocs: ["KC인증"], deliveryDays: 14 },
    { id: "g2", name: "복합기 토너(검정)", maker: "가온전자", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", qty: 10, unit: "개", deliveryDays: 14 },
    { id: "g3", name: "복합기 드럼", maker: "가온전자", model: "GD-500", spec: "100000매", packUnit: "1개", qty: 4, unit: "개", deliveryDays: 14 },
  ];
  const suppliers: Supplier[] = [
    { id: "s1", name: "알파상사(가상)", shippingFee: 30000, freeShippingOver: 3000000, source: "시연", checkedAt: "2026-12-10" },
    { id: "s2", name: "베타유통(가상)", shippingFee: 150000, freeShippingOver: null, source: "시연", checkedAt: "2026-12-11" },
    { id: "s3", name: "감마무역(가상)", shippingFee: 0, freeShippingOver: null, source: "시연", checkedAt: "2026-12-09" },
    { id: "s4", name: "델타오피스(가상)", shippingFee: null, freeShippingOver: null, source: "시연", checkedAt: "2026-12-12" },
  ];
  const base = { maker: "가온전자", vatIncluded: false, status: "판매중" as const, docs: [] as string[], priceHistory: [] as { date: string; price: number }[] };
  const offers: Offer[] = [
    { ...base, id: "o1", supplierId: "s1", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", unitPrice: 1500000, stock: 5, leadDays: 7, installFee: 50000, docs: ["KC인증"],
      priceHistory: [{ date: "2026-09-01", price: 1580000 }, { date: "2026-11-01", price: 1520000 }, { date: "2026-12-10", price: 1500000 }] },
    { ...base, id: "o2", supplierId: "s2", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", unitPrice: 1540000, vatIncluded: true, stock: 3, leadDays: 10, installFee: 80000, docs: ["KC인증"] },
    { ...base, id: "o3", supplierId: "s3", model: "GX-500S", spec: "A3 컬러 45ppm", packUnit: "1대", unitPrice: 1000000, stock: 9, leadDays: 5, installFee: 0, docs: ["KC인증"] },
    { ...base, id: "o4", supplierId: "s3", model: "GX-500", spec: "A3 컬러 45ppm", packUnit: "1대", unitPrice: 1200000, status: "품절", stock: 0, leadDays: 5, installFee: 0, docs: ["KC인증"] },
    { ...base, id: "o5", supplierId: "s1", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: 90000, stock: 100, leadDays: 3, discounts: [{ minQty: 10, rate: 5 }],
      priceHistory: [{ date: "2026-10-01", price: 100000 }, { date: "2026-12-01", price: 90000 }] },
    { ...base, id: "o6", supplierId: "s2", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: null, stock: 40, leadDays: 4 },
    { ...base, id: "o7", supplierId: "s3", model: "GT-500K", spec: "검정 20000매", packUnit: "1개", unitPrice: 80000, imported: true, dutyRate: 8, customsFee: 20000, moq: 12, stock: 50, leadDays: 12 },
    { ...base, id: "o8", supplierId: "s2", model: "GT-500K", spec: "검정 20000매", packUnit: "2개입", unitPrice: 150000, stock: 30, leadDays: 4 },
    { ...base, id: "o9", supplierId: "s1", model: "GD-500", spec: "100000매", packUnit: "1개", unitPrice: 210000, stock: 6, leadDays: 3 },
    { ...base, id: "o10", supplierId: "s2", model: "GD-500", spec: "100000매", packUnit: "1개", unitPrice: 198000, stock: 2, leadDays: 4 },
    { ...base, id: "o11", supplierId: "s4", model: "GD-500", spec: "100000매", packUnit: "1개", unitPrice: 185000, stock: 20, leadDays: 6 },
    { ...base, id: "o12", supplierId: "s3", model: "GD-500", spec: "100000매", packUnit: "1개", unitPrice: 205000, stock: 15, leadDays: 9,
      priceHistory: [{ date: "2026-10-15", price: 225000 }, { date: "2026-12-05", price: 205000 }] },
  ];
  return { items, suppliers, offers };
}

/** 결정적 의사난수(시연 개찰 데이터 재현용) */
function prng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); }

function demoBidResults(now: Date): BidResult[] {
  const r = prng(20261214);
  const kinds: Kind[] = ["공사", "공사", "공사", "용역", "물품"];
  const out: BidResult[] = [];
  for (let i = 0; i < 48; i++) {
    const kind = kinds[i % kinds.length];
    const base = Math.round((50 + r() * 450) * 1e6 / 1000) * 1000;
    const est = Math.round(base * (0.98 + r() * 0.04));
    const rate = kind === "공사" ? 0.8775 + r() * 0.03 : kind === "용역" ? 0.88 + r() * 0.04 : 0.9 + r() * 0.06;
    out.push({
      bidNo: `DEMO-R${String(i + 1).padStart(3, "0")}`, title: `가상 ${kind} 개찰 사례 ${i + 1}`, kind, org: "가상교육지원청",
      openDate: rel(now, -(i * 7 + 3)).date, basePrice: base, estPrice: est, winAmount: Math.round(est * rate),
      bidders: Math.round(kind === "공사" ? 80 + r() * 300 : 5 + r() * 40), winner: `가상업체${(i % 9) + 1}`, source: "시연(가상)",
    });
  }
  return out;
}

export function demoDb(now = new Date()): Db {
  const db = emptyDb("demo");
  db.company = demoCompany();
  const d = (n: number, h = 10, m = 0) => rel(now, n, h, m);
  const g = demoGoods();

  const mainText = `한빛초등학교 노후 화장실 및 교실 바닥 보수공사 입찰공고(가상)
1. 입찰참가자격
 가. 「건설산업기본법」에 의한 실내건축공사업을 등록한 업체
 나. 입찰공고일 전일부터 입찰일까지 법인등기부상 본점 소재지가 경상북도에 있는 업체
 다. 최근 5년 이내 단일 실내건축공사 실적 1억원 이상 보유 업체
2. 현장설명: ${d(3).text}, 한빛초등학교 행정실 (참석하지 않은 자는 입찰에 참가할 수 없음)
3. 공동수급: 공동이행방식 허용 (구성원 3개사 이하, 지역업체 지분 40% 이상)
4. 입찰서 제출 마감: ${d(8).text}
5. 추정가격: 230,000,000원 / 기초금액: 251,300,000원
6. 낙찰하한율: 87.745%
7. 공사기간: 착공일로부터 60일(겨울방학 기간 시공)
8. 기타: 물량내역서는 첨부파일 참조. 석면 해체 작업은 본 공사에 포함하지 않음.`;

  const notices: Notice[] = [
    mkNotice({ id: "N-C1", kind: "공사", bidNo: "DEMO-2026-C001", title: "한빛초등학교 노후 화장실 및 교실 바닥 보수공사", org: "가상교육지원청", demandOrg: "한빛초등학교(가상)", region: "경상북도 구미시", text: mainText, noticeAt: d(-2).iso }),
    mkNotice({ id: "N-C2", kind: "공사", bidNo: "DEMO-2026-C002", title: "새솔중학교 외벽 도장 및 옥상 방수공사", org: "가상광역교육청", region: "대구광역시 수성구", noticeAt: d(-1).iso, text: `새솔중학교 외벽 도장 및 옥상 방수공사(가상)
1. 실내건축공사업 또는 도장·습식·방수·석공사업을 등록한 업체
2. 법인등기부상 본점 소재지가 대구광역시에 있는 업체
3. 현장설명: 실시하지 않음
4. 공동수급: 불허
5. 입찰서 제출 마감: ${d(6).text}
6. 추정가격: 148,000,000원 / 기초금액: 161,700,000원
7. 낙찰하한율: 87.745%` }),
    mkNotice({ id: "N-C3", kind: "공사", bidNo: "DEMO-2026-C003", title: "가람고등학교 교실 조명 및 전기설비 개선공사", org: "가상교육지원청", region: "경상북도 김천시", noticeAt: d(-3).iso, text: `가람고등학교 교실 조명 및 전기설비 개선공사(가상)
1. 「전기공사업법」에 의한 전기공사업을 등록한 업체
2. 본점 소재지가 경상북도에 있는 업체
3. 최근 3년 이내 단일 전기공사 실적 5천만원 이상 보유 업체
4. 현장설명: ${d(2, 14).text}, 가람고등학교 시설관리실 (참석은 선택)
5. 공동수급: 분담이행방식 허용 (구성원 2개사 이하)
6. 입찰서 제출 마감: ${d(9).text}
7. 추정가격: 86,000,000원 / 기초금액: 94,600,000원
8. 낙찰하한율: 87.745%` }),
    mkNotice({ id: "N-C4", kind: "공사", bidNo: "DEMO-2026-C004", title: "가상마을회관 지붕 및 처마 보수공사", org: "가상군청", region: "경상북도 성주군", noticeAt: d(-1).iso, text: `가상마을회관 지붕 및 처마 보수공사(가상)
1. 실내건축공사업을 등록한 업체
2. 본점 소재지가 경상북도에 있는 업체
3. 현장설명: 없음
4. 공동수급: 공동이행방식 허용
5. 입찰서 제출 마감: ${d(5).text}
6. 추정가격: 42,000,000원` }),
    mkNotice({ id: "N-C5", kind: "공사", bidNo: "DEMO-2026-C005", title: "가상체육관 바닥 교체공사", org: "가상시청", region: "경상북도 구미시", noticeAt: d(-20).iso, text: `가상체육관 바닥 교체공사(가상)
1. 실내건축공사업을 등록한 업체
2. 본점 소재지가 경상북도에 있는 업체
3. 입찰서 제출 마감: ${d(-4).text}
4. 추정가격: 310,000,000원` }),
    mkNotice({ id: "N-S1", kind: "용역", bidNo: "DEMO-2026-S001", title: "관내 학교 시설물 정기 안전점검 용역", org: "가상교육지원청", region: "경상북도 구미시", noticeAt: d(-2).iso, contractMethod: "협상에 의한 계약", text: `관내 학교 시설물 정기 안전점검 용역(가상)
1. 「건설기술 진흥법」에 의한 건설기술용역업을 등록한 업체
2. 본점 소재지가 경상북도에 있는 업체
3. 최근 3년 이내 단일 안전점검 용역 실적 5천만원 이상 보유 업체
4. 공동수급: 불허
5. 입찰서 제출 마감: ${d(10).text}
6. 추정가격: 72,000,000원
7. 과업기간: 착수일로부터 90일. 산출물: 착수계, 점검 체크리스트, 중간보고서, 상태평가표, 최종보고서` }),
    mkNotice({ id: "N-S2", kind: "용역", bidNo: "DEMO-2026-S002", title: "가상교육청 청사 시설관리 인력 용역", org: "가상광역교육청", region: "경상남도 창원시", noticeAt: d(-1).iso, text: `가상교육청 청사 시설관리 인력 용역(가상)
1. 본점 소재지가 경상남도에 있는 업체
2. 입찰서 제출 마감: ${d(7).text}
3. 추정가격: 210,000,000원` }),
    mkNotice({ id: "N-G1", kind: "물품", bidNo: "DEMO-2026-G001", title: "교무실 A3 컬러 복합기 및 소모품 구매", org: "가상교육지원청", region: "경상북도 구미시", noticeAt: d(-1).iso, contractMethod: "일반경쟁(총액)", items: g.items, text: `교무실 A3 컬러 복합기 및 소모품 구매(가상)
1. 지역 제한 없음(전국)
2. 규격: 가온전자 GX-500(A3 컬러 45ppm) 2대, 토너 GT-500K 10개, 드럼 GD-500 4개 — 동등 이상 제품 불인정
3. 납품기한: 계약일로부터 14일, 설치 포함, KC인증서 제출
4. 입찰서 제출 마감: ${d(6).text}
5. 추정가격: 4,800,000원` }),
    mkNotice({ id: "N-G2", kind: "물품", bidNo: "DEMO-2026-G002", title: "특별실 전자칠판 구매", org: "가상교육지원청", region: "경상북도 구미시", noticeAt: d(-1).iso, contractMethod: "일반경쟁(총액)",
      items: [{ id: "h1", name: "전자칠판", maker: "누리디스플레이", model: "NB-86P", spec: "86인치 4K", packUnit: "1대", qty: 3, unit: "대", needInstall: true, requiredDocs: ["KC인증", "직접생산확인"], deliveryDays: 21 }],
      text: `특별실 전자칠판 구매(가상)
1. 지역 제한 없음
2. 규격: 누리디스플레이 NB-86P 86인치 4K 3대(설치 포함)
3. 입찰서 제출 마감: ${d(11).text}
4. 추정가격: 15,000,000원` }),
  ];
  db.notices = notices;
  db.suppliers = g.suppliers;
  db.offers = [
    ...g.offers,
    { id: "o20", supplierId: "s3", maker: "누리디스플레이", model: "NB-86", spec: "86인치 4K", packUnit: "1대", unitPrice: 3900000, vatIncluded: false, stock: 10, status: "판매중", leadDays: 10, installFee: 150000, docs: ["KC인증"], priceHistory: [] },
    { id: "o21", supplierId: "s1", maker: "누리디스플레이", model: "NB-86P", spec: "86인치 4K", packUnit: "1대", unitPrice: null, vatIncluded: false, stock: null, status: "확인필요", leadDays: null, installFee: null, docs: ["KC인증"], priceHistory: [] },
  ];
  const now2 = now.toISOString();
  db.projects = [
    constructionProject(now, "N-C1"),
    serviceProject(now, "N-S1"),
    { id: "P-G1", noticeId: "N-G1", kind: "물품", title: "교무실 A3 컬러 복합기 및 소모품 구매", goods: { items: g.items, strategy: "total-min", asOf: null, bidAmount: 5200000 }, reviewed: null, pipeline: newPipeline(), createdAt: now2, updatedAt: now2 },
    { id: "P-I1", noticeId: null, kind: "물품", title: "사무실 토너 정기 구매(독립 소싱)", goods: { items: [{ ...g.items[1], id: "i1", qty: 24 }], strategy: "item-min", asOf: null, bidAmount: null }, reviewed: null, pipeline: newPipeline(), createdAt: now2, updatedAt: now2 },
  ];
  db.bidResults = demoBidResults(now);
  db.searches = [
    { id: "SS1", name: "경북 공사 5억 이하", query: "경북 공사 5억 이하", alert: true, autoSource: false, lastSeen: ["N-C1", "N-C3", "N-C4", "N-C5"] },
    { id: "SS2", name: "복합기 물품", query: "물품 복합기", alert: true, autoSource: true, lastSeen: [] },
  ];
  db.notices[0].starred = true;
  const g2 = db.notices.find((n) => n.id === "N-G2"); if (g2) g2.starred = true;
  db.notices[0].memo = "현장설명 참석 필수. 겨울방학 공기 확인.";
  return db;
}

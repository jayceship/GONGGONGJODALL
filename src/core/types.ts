/** BIDORA 도메인 타입. 금액은 원 단위 정수, 모르는 값은 null(0으로 대체 금지). */

export type Kind = "물품" | "용역" | "공사";
export const KINDS: Kind[] = ["공사", "용역", "물품"];
export type Verdict = "충족" | "불충족" | "확인필요";
export type Mode = "demo" | "live";

export type BriefingNeed = "required" | "optional" | "not-held" | "unknown";

export interface Requirements {
  licenses: string[];
  licenseAny?: boolean; // true = 나열된 면허 중 하나만 있으면 됨("또는")
  regionLimit: string | null | undefined; // null=제한 없음(원문 확인), undefined=원문에서 못 찾음
  performance?: { desc: string; minAmount: number | null; years: number | null } | null;
  /** need: 원문이 말한 참석 조건. unknown = 현장설명 문장은 있으나 의무·선택·미실시를 말하지 않음(판독 불가) */
  briefing?: { mandatory: boolean; need?: BriefingNeed; at: string | null; place: string | null } | null;
  jointVenture?: { allowed: boolean; type: string | null; maxMembers: number | null; regionShareMin: number | null } | null;
  /** 항목 키 → 원문 근거 문장 */
  evidence: Record<string, string>;
}

export interface Notice {
  id: string;
  source: string; // demo | g2b | csv | manual | text
  kind: Kind;
  bidNo: string;
  title: string;
  org: string;
  demandOrg?: string;
  region?: string;
  noticeAt?: string | null;
  closeAt?: string | null;
  openAt?: string | null;
  budget?: number | null; // 추정가격(공급가액)
  basePrice?: number | null; // 기초금액
  lowerRate?: number | null; // 낙찰하한율(%)
  contractMethod?: string;
  url?: string;
  req: Requirements;
  text: string; // 공고 원문(붙여넣기/첨부 텍스트)
  items?: GoodsItem[];
  starred?: boolean;
  /** 현장설명 참석 여부(사용자 등록). undefined=미등록 */
  /** @deprecated v1.1 — 기업 구분 없는 참석 등록. 불러올 때 briefingAttendance 로 옮긴다 */
  briefingAttended?: boolean;
  /** 현장설명 참석 등록(기업별). 키 = 기업 이름(attendanceKey) */
  briefingAttendance?: Record<string, boolean>;
  memo?: string;
  fetchedAt?: string;
}

export interface Company {
  name: string;
  bizNo?: string;
  region: string; // 예: 경상북도 구미시
  /** 현 본점 소재지 등기일(YYYY-MM-DD). 지역 유지기간 조건 판정용, 없으면 확인필요 */
  regionSince?: string | null;
  licenses: { name: string; regNo?: string; validUntil?: string | null }[];
  performance: { title: string; amount: number; date: string; kind: Kind; license?: string }[];
  jvPartners: { name: string; region: string; licenses: string[] }[];
}

/* ---------- 공사 ---------- */
export interface CostLine {
  id: string;
  name: string;
  spec: string;
  unit: string;
  qty: number | null;
  material: number | null;
  labor: number | null;
  expense: number | null;
  note?: string;
}
export type RateKey =
  | "indirectLabor" | "accident" | "employment" | "health" | "longterm"
  | "pension" | "safety" | "other" | "overhead" | "profit";
export interface RateItem { key: RateKey; label: string; rate: number; basisLabel: string; source: string }
export interface ConstructionEstimate { lines: CostLine[]; rates: RateItem[]; bidAmount: number | null }

/* ---------- 용역 ---------- */
export interface StaffLine { id: string; role: string; grade: string; headcount: number | null; hours: number | null; rate: number | null }
export interface ExpenseLine { id: string; name: string; qty: number | null; unitPrice: number | null; note?: string }
export interface Deliverable { id: string; name: string; due: string; status: "예정" | "작성중" | "제출" | "승인" }
export interface ServiceEstimate {
  months: number | null;
  staff: StaffLine[];
  expenses: ExpenseLine[];
  overheadRate: number; // 제경비(직접인건비 대비 %)
  techFeeRate: number; // 기술료((인건비+제경비) 대비 %)
  deliverables: Deliverable[];
  bidAmount: number | null;
}

/* ---------- 물품 ---------- */
export interface GoodsItem {
  id: string;
  name: string;
  maker: string;
  model: string;
  spec: string;
  packUnit: string;
  qty: number;
  unit: string;
  needInstall?: boolean;
  requiredDocs?: string[];
  deliveryDays?: number | null; // 계약 후 납품 기한(일)
}
export interface Supplier {
  id: string;
  name: string;
  shippingFee: number | null; // 주문 1건당 배송비
  freeShippingOver: number | null; // 이 금액(공급가) 이상 무료배송
  contact?: string;
  checkedAt?: string;
  source: string; // 수동 | CSV | 시연
}
export interface Offer {
  id: string;
  supplierId: string;
  maker: string;
  model: string;
  spec: string;
  packUnit: string;
  unitPrice: number | null;
  vatIncluded: boolean;
  stock: number | null;
  status: "판매중" | "품절" | "확인필요";
  moq?: number | null;
  packMultiple?: number | null;
  leadDays: number | null;
  discounts?: { minQty: number; rate: number }[];
  installFee?: number | null; // 단위당
  docs: string[];
  imported?: boolean;
  dutyRate?: number | null; // 관세율 %
  customsFee?: number | null; // 통관 수수료(건)
  priceHistory: { date: string; price: number }[];
  checkedAt?: string;
  url?: string;
}
export type Strategy = "item-min" | "total-min" | "fewest-suppliers" | "single";
export const STRATEGY_LABEL: Record<Strategy, string> = {
  "item-min": "개별 최저",
  "total-min": "총비용 최소",
  "fewest-suppliers": "구매처 최소",
  single: "단일 업체",
};
export interface GoodsSourcing { items: GoodsItem[]; strategy: Strategy; asOf: string | null; selectedPlan?: string | null; bidAmount: number | null }

/* ---------- 프로젝트·진행 ---------- */
export const STAGES = ["견적", "입찰", "계약", "납품", "검수", "청구", "정산"] as const;
export type Stage = (typeof STAGES)[number];
export interface StageRecord { stage: Stage; status: "대기" | "진행" | "완료"; date: string | null; amount: number | null; note: string }

export interface Project {
  id: string;
  noticeId: string | null; // null = 독립 소싱
  kind: Kind;
  title: string;
  construction?: ConstructionEstimate;
  service?: ServiceEstimate;
  goods?: GoodsSourcing;
  reviewed: { at: string; hash: string; by: string } | null;
  pipeline: StageRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface QuoteRequest {
  id: string;
  projectId: string;
  supplierId: string;
  body: string;
  status: "초안" | "승인" | "취소";
  approvedAt: string | null;
  createdAt: string;
}

export interface SavedSearch { id: string; name: string; query: string; alert: boolean; autoSource: boolean; lastSeen: string[]; /** 상세 필터(30종) — 있으면 자연어 조건과 함께 적용 */ filter?: Partial<import("./filters").NoticeFilter> }
export interface AlertItem { id: string; at: string; searchId: string; noticeId: string; text: string; read: boolean }

export interface BidResult {
  bidNo: string;
  title: string;
  kind: Kind;
  org: string;
  openDate: string;
  basePrice: number | null;
  estPrice: number | null; // 예정가격
  winAmount: number | null;
  bidders: number | null;
  winner: string;
  source: string;
}

export interface TablePrefs { widths: Record<string, number>; pinned: string[]; sort: { key: string; dir: 1 | -1 } | null; view: "table" | "split" | "card"; hidden?: string[] }

export interface Settings {
  g2bKey: string; // 사용자가 직접 입력(앱 밖에서 읽지 않음)
  pollMinutes: number;
  pollEnabled: boolean;
  pollKinds: Kind[];
  lastPollAt: string | null;
  lastPollResult: string | null;
}

export interface AdapterLog { at: string; adapter: string; ok: boolean; message: string }

export interface Db {
  schema: 1;
  mode: Mode;
  createdAt: string;
  company: Company;
  notices: Notice[];
  projects: Project[];
  suppliers: Supplier[];
  offers: Offer[];
  quotes: QuoteRequest[];
  searches: SavedSearch[];
  alerts: AlertItem[];
  bidResults: BidResult[];
  settings: Settings;
  ui: Record<string, TablePrefs>;
  adapterLog: AdapterLog[];
  users: import("./users").User[];
  currentUser: string;
  changeLog: import("./users").ChangeEntry[];
}

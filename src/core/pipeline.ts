import { STAGES, type Stage, type StageRecord } from "./types";

export const STAGE_HELP: Record<Stage, string> = {
  견적: "원가 산출과 공급처 견적 확보",
  입찰: "전자입찰 투찰 완료(투찰은 나라장터에서 직접)",
  계약: "낙찰 후 계약 체결, 계약금액 기록",
  납품: "물품 납품·용역 수행·공사 시공",
  검수: "발주기관 검수 완료",
  청구: "대금 청구서 제출",
  정산: "대금 수령 및 원가 정산",
};

export const newPipeline = (): StageRecord[] => STAGES.map((stage) => ({ stage, status: "대기", date: null, amount: null, note: "" }));

/** 단계 갱신. 완료 처리 시 앞 단계가 모두 완료여야 한다. 불변 갱신. */
export function setStage(p: StageRecord[], stage: Stage, patch: Partial<Omit<StageRecord, "stage">>): StageRecord[] {
  const i = STAGES.indexOf(stage);
  if (patch.status === "완료") {
    const prev = p.slice(0, i).find((s) => s.status !== "완료");
    if (prev) throw new Error(`앞 단계 '${prev.stage}'을(를) 먼저 완료해야 합니다`);
  }
  return p.map((s) => (s.stage === stage ? { ...s, ...patch } : s));
}

export function currentStage(p: StageRecord[]): Stage | "종료" {
  const s = p.find((x) => x.status !== "완료");
  return s ? s.stage : "종료";
}

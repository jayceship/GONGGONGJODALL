import type { Project } from "./types";

/** 검토 대상 입력의 지문(FNV-1a). 저장 순서가 같으면 같은 값. */
export function projectHash(p: Project): string {
  const s = JSON.stringify({ c: p.construction, s: p.service, g: p.goods });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

export type ReviewState = "미검토" | "검토완료" | "재검토 필요";
export function reviewState(p: Project): ReviewState {
  if (!p.reviewed) return "미검토";
  return p.reviewed.hash === projectHash(p) ? "검토완료" : "재검토 필요";
}

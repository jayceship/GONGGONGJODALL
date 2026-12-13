/** 수집원·공급처 어댑터 목록과 실제 확인 상태. 상태는 과장 없이 구분한다. */
export type AdapterStatus = "실호출 확인" | "구현·키 필요" | "CSV 가져오기" | "수동 입력" | "미구현";

export interface AdapterInfo {
  id: string;
  name: string;
  target: "공고" | "개찰" | "공급처";
  scope: "공공" | "공기업" | "국방" | "민간" | "공급처";
  method: string;
  status: AdapterStatus;
  reason: string;
}

export const ADAPTERS: AdapterInfo[] = [
  { id: "g2b-cnstwk", name: "나라장터 입찰공고(공사)", target: "공고", scope: "공공", method: "공공데이터포털 공식 API", status: "구현·키 필요", reason: "서비스키 입력 시 호출. 경로 존재 확인(2026-11-11), 응답 필드는 실호출 성공 시 '실호출 확인'으로 갱신" },
  { id: "g2b-servc", name: "나라장터 입찰공고(용역)", target: "공고", scope: "공공", method: "공공데이터포털 공식 API", status: "구현·키 필요", reason: "위와 같음" },
  { id: "g2b-thng", name: "나라장터 입찰공고(물품)", target: "공고", scope: "공공", method: "공공데이터포털 공식 API", status: "구현·키 필요", reason: "위와 같음" },
  { id: "g2b-csv", name: "나라장터 검색결과 CSV", target: "공고", scope: "공공", method: "파일 가져오기", status: "CSV 가져오기", reason: "키 없이 사용 가능. 공고번호·공고명 열 필수" },
  { id: "g2b-result-csv", name: "나라장터 개찰결과 CSV", target: "개찰", scope: "공공", method: "파일 가져오기", status: "CSV 가져오기", reason: "예정가격·낙찰금액 열이 있어야 통계 계산" },
  { id: "d2b", name: "국방전자조달시스템", target: "공고", scope: "국방", method: "CSV(공고 CSV 형식)", status: "CSV 가져오기", reason: "공개 API 미확인 — 공고 CSV 양식으로 변환해 가져오기" },
  { id: "kepco", name: "한국전력 전자조달", target: "공고", scope: "공기업", method: "-", status: "미구현", reason: "기관 자체 시스템, 공개 API 확인 안 됨. 로그인 화면 자동화는 하지 않음" },
  { id: "lh", name: "LH 전자조달", target: "공고", scope: "공기업", method: "-", status: "미구현", reason: "공개 API 확인 안 됨" },
  { id: "s2b", name: "학교장터(S2B)", target: "공고", scope: "공공", method: "-", status: "미구현", reason: "로그인 필요 서비스, 자동 수집 대상 아님" },
  { id: "private-bid", name: "민간 입찰정보 서비스", target: "공고", scope: "민간", method: "-", status: "미구현", reason: "유료 API — 사용 금지 범위" },
  { id: "sup-manual", name: "공급처 견적 직접 입력", target: "공급처", scope: "공급처", method: "화면 입력", status: "수동 입력", reason: "확인일·가격이력 함께 저장" },
  { id: "sup-csv", name: "공급처 가격표 CSV", target: "공급처", scope: "공급처", method: "파일 가져오기", status: "CSV 가져오기", reason: "공급처·제조사·모델·규격·포장단위·단가 열" },
  { id: "naver-shop", name: "네이버 쇼핑 검색 API", target: "공급처", scope: "공급처", method: "-", status: "미구현", reason: "이번 범위 제외. 검색 결과는 판매 조건(재고·납기)이 없어 확정 원가로 쓰지 않음" },
];

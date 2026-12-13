# BIDORA 검수표

판정: PASS / FAIL / 부분. "근거"에는 테스트 이름, 스크린샷 경로, 수동 확인 절차를 적는다. 최종 결과는 마감 시 갱신한다.

| ID | 검수 항목 | 방법 | 판정 | 근거 |
|----|-----------|------|------|------|
| A01 | 첫 실행 시 시연 모드, 상단 배지 상시 표시 | 새 프로필 실행 화면 | PASS | shots.mjs가 localStorage를 비운 뒤 첫 화면에서 "시연 모드 · 가상 데이터" 배지 확인(docs/screens/*-01-notices.png). 배지는 모든 화면의 상단 바에 있음 |
| A02 | 시연/실데이터 DB 파일 분리(서로 다른 파일명) | store 테스트 + 설정 화면 경로 | PASS | tests/data.test.ts "시연과 실데이터를 다른 파일에 저장…"; 설정 화면에 bidora-demo.json / bidora-live.json 표시(*-15-settings.png) |
| A03 | 시연 초기화 후 시드 상태 복원, 실데이터 무영향 | store 테스트 | PASS | tests/data.test.ts "시연 초기화는 시연 DB만 시드로 되돌린다" |
| A04 | 재시작 후 견적~정산 단계 데이터 유지 | store 왕복 테스트 + exe 재실행 | PASS | `tests/data.test.ts` 저장 왕복·.bak 복구 테스트. exe를 종료했다가 다시 실행하면 같은 DB 파일을 읽는다(공고 9, 프로젝트 4, 관심 2). exe UI에서 직접 편집한 뒤 재시작해 보는 검사는 하지 않았다 |
| A05 | Undo/Redo 동작, 변경 후 "재검토 필요" | history 테스트 + UI | PASS | tests/data.test.ts "Undo/Redo", "검토 후 입력이 바뀌면 재검토 필요"; 상단 되돌리기/다시 적용 버튼, Ctrl+Z/Y |
| A06 | 공사: 원문 대조 6항목(면허·지역·실적·현장설명·공동수급·기한) 근거 표시 | eligibility 테스트 + UI | PASS | tests/notice.test.ts "6항목을 판정하고 근거를 붙인다"; *-02-notice-evidence.png(원문 강조 대조) |
| A07 | 공사: 수량×단가 수정 시 재료·노무·경비 합계 갱신 | construction 검산 테스트 | PASS | tests/construction.test.ts "단가를 바꾸면 합계가 다시 계산된다"; docs/VERIFICATION.md §1 |
| A08 | 공사: 간접비·부가세 분리, 요율 편집 | construction 검산 테스트 | PASS | tests/construction.test.ts 간접비·공급가/부가세 분리; 요율 표 편집(원가 화면 하단) |
| A09 | 공사: 투찰액 변경 시 이익·손익분기 즉시 변경 | UI + 테스트 | PASS | tests/construction.test.ts "투찰액을 바꾸면 이익이 즉시 바뀐다"; *-04-construction-bid-changed.png(215,000,000 입력 → +7,112,378). 입력값이 이어 붙던 버그 수정 후 재확인 |
| A10 | 공사: 검토 보고서 출력 | report 테스트 + UI | PASS | tests/data.test.ts "보고서는 HTML을 이스케이프…"; *-05-report.png, 인쇄·PDF / HTML 저장 |
| A11 | 용역: 인원×시간×단가, 제경비·기술료·경비·VAT 검산 | service 검산 테스트 | PASS | tests/service.test.ts; docs/VERIFICATION.md §2 |
| A12 | 용역: 과업 산출물 목록 편집·저장 | UI | PASS | 용역 원가 화면 "과업 산출물" 표(추가·상태 선택·삭제, 자동 저장) *-08-service-cost.png |
| A13 | 물품: 4속성 완전일치만 매칭, 불일치 사유 | goods 테스트 | PASS | tests/goods.test.ts "제조사·모델·규격·포장단위가 모두 같아야만…" |
| A14 | 물품: 미확인 원가 0원 처리 금지, 산출 불가 표시 | goods 테스트 | PASS | tests/goods.test.ts "원가 미확인은 0원이 아니라 제외+사유"; tests/seed.test.ts 전자칠판 산출 불가 |
| A15 | 물품: 품절 시 동일상품 타 공급처 선택 | goods 테스트 | PASS | tests/goods.test.ts "품절이면 같은 상품의 다른 공급처로 대체한다" |
| A16 | 물품: 납기·재고·MOQ·수량할인·배송·설치·증빙·세금·통관 반영 | goods 검산 테스트 | PASS | tests/goods.test.ts 할인·MOQ·관세·통관·설치·납기·재고·증빙·배송; docs/VERIFICATION.md §3 |
| A17 | 물품: 4전략 결과 상이 시나리오 검증 | goods 테스트 | PASS | tests/goods.test.ts 개별 최저(o2+o5) ≠ 총비용 최소(o1+o5) ≠ 단일 업체 |
| A18 | 물품: 전체 결과 + 상위3 근거 | goods 테스트 + UI | PASS | tests/goods.test.ts "상위 3안을 근거와 함께…"; *-09/10 goods 화면(전체 결과·제외 사유) |
| A19 | 물품: 기준일 가격이력 재계산 | goods 테스트 | PASS | tests/goods.test.ts "기준일 가격이력으로 재계산한다"; 화면 "가격 기준일" |
| A20 | 견적 요청 미리보기·건별 승인, 외부 발송 없음 | UI + 코드 검색(fetch 대상) | PASS | QuoteDialog: 초안 미리보기 → 건별 승인 시 클립보드 복사만. 코드 검색 결과 네트워크 호출은 platform.httpFetch → fetchG2b(apis.data.go.kr)뿐 |
| A21 | 독립 소싱 생성·계산 | UI | PASS | 원가 검토 "독립 소싱 만들기"; 시드 P-I1(*-07-projects.png) |
| A22 | 표: 열 조정·고정·정렬 저장, 필터, 보기 전환, 비교, 관심·메모, CSV 내보내기 | table 테스트 + UI | PASS | tests/table.test.ts(정렬·필터·고정 오프셋·CSV); 열 크기 조정·고정·정렬은 db.ui에 저장; 표/분할/카드 보기(*-18, *-19); 비교·관심·메모 |
| A23 | 키보드 탐색 | UI | PASS | ↑/↓ 행 이동, Enter 열기, Space 비교 체크, Alt+1~8 메뉴, / 검색, Esc 대화상자 닫기(도움말 *-16-help.png) |
| A24 | 용어 도움말·다음 행동 | UI | PASS | Term 툴팁(점선 밑줄 용어), 각 화면 "다음 행동" 띠 |
| A25 | 1366×768 / 1920×1080 레이아웃 깨짐 없음 | 스크린샷 | PASS | 38장 재촬영 후 검토. 겹침·잘림(연동 화면 표 겹침, 열 머리글 잘림, 공사 표 너비)을 수정함. 남은 점: 1366에서 공고 표 마지막 열은 가로 스크롤 뒤에 있음(docs/UI-REVIEW.md 2번) |
| A26 | 자유검색 + 자격 근거 페이지 | UI | PASS | *-17-search.png(자연어 해석 칩) + 자격 근거 페이지 충족/불충족/확인필요 |
| A27 | 나라장터 API 어댑터(키 없을 때 명확한 상태), CSV 가져오기 | adapter/csv 테스트 | PASS | tests/data.test.ts 나라장터 어댑터(URL·인증 오류·변환·키 없으면 호출 안 함), CSV 가져오기. 실제 키로 실호출은 하지 않음(키 없음) |
| A28 | 어댑터 상태 구분 표 | UI | PASS | *-14-integrations.png 어댑터 상태(구현·키 필요 / CSV 가져오기 / 미구현+사유 / 수동 입력) |
| A29 | 수집 주기 설정·실행 중 동작 | scheduler 테스트 | PASS | tests/data.test.ts "설정한 간격으로 실행하고 중지한다"(최소 5분) |
| A30 | 자연어 검색·첨부 분석 근거 표시 | nlp 테스트 | PASS | tests/notice.test.ts 자연어 검색·원문 추출(근거 문장); 공고 원문 붙여넣기·첨부(.txt) 분석 대화상자. PDF·HWP 첨부는 미지원(README 미구현 항목) |
| A31 | 저장 검색 알림·자동 소싱 | 테스트 + UI | PASS | tests/searches.test.ts; 연동 화면 저장 검색(알림·자동 소싱) |
| A32 | 과거 개찰 분석: 데이터 없으면 수치 미표시 | analysis 테스트 | PASS | tests/data.test.ts "데이터가 없으면 수치를 만들지 않는다(null)" |
| A33 | 허구 수익·낙찰확률 문구 없음 | 코드 검색 | PASS | grep "낙찰 확률|승률|예상 수익|확률" 0건. 보고서 꼬리말에 예측이 아니라는 안내 |
| A34 | 이모지·빈 버튼·장식 차트 없음 | 코드 검색 + UI 감사 | PASS | 이모지 정규식 검사 0건; 장식 차트 없음(개찰 분포 막대만, 데이터 기반); 버튼은 모두 동작 연결. gsd-ui-review 18/24(docs/UI-REVIEW.md) |
| A35 | 테스트 전부 통과, 타입체크 통과 | vitest/tsc 출력 | PASS | 112/112, tsc 오류 0 |
| A36 | NSIS 설치 파일 + 실행본 생성, 실행 확인 | 빌드 로그 + 실행 스크린샷 | PASS(부분) | 로컬 빌드 로그 EXIT 0, `release/` 두 파일. 실행 시 창 제목 확인, DB 생성. 실행 화면 스크린샷 대신 프로세스·파일로 확인했다. 설치 파일은 실제로 설치하지 않았다 |

## 2차 추가 기준 (B01–B09)

| ID | 판정 | 근거 |
|---|---|---|
| B01 | PASS | docs/PROGRESS.md (스킬 로드 표, claude-mem 실패 기록, 진행 상태) |
| B02 | PASS | src/core/filters.ts, tests/filters.test.ts, docs/screens/*-20-filter-panel.png |
| B03 | PASS | src/core/remedy.ts, tests/remedy.test.ts, docs/screens/*-21-notice-remedy.png |
| B04 | PASS | tests/users.test.ts, scripts/multiwindow-check.mjs 출력, docs/screens/*-24-users-changelog.png |
| B05 | PASS | tests/sourcing.test.ts '소싱 실행 대상 선택', docs/screens/*-22-sourcing-run.png |
| B06 | PASS | tests/sourcing.test.ts '공급처 파일 가져오기·재고 동기화', docs/screens/*-23-stock-sync-preview.png |
| B07 | PASS | tests/sourcing.test.ts '품절이어도 대체 모델 절대 금지' |
| B08 | PASS | tests/sourcing.test.ts, docs/VERIFICATION.md §3-1 (공급가 920,000 / 부가세 92,000 / 총액 1,012,000) |
| B09 | PASS | 필터 출처 태그와 미연동 문구, 소싱 파일 대화상자 문구, README '구현하지 않은 것' |

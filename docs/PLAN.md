# BIDORA Implementation Plan

> writing-plans 적용. 실행 방식은 사용자 지시("계획에서 멈추지 말고 구현까지")에 따라 Native(이 세션에서 직접 구현)로 확정.

**Goal:** 물품·용역·공사 공공조달 검토부터 정산까지 로컬에서 처리하는 Windows 데스크톱 앱.

**Architecture:** Tauri 2 셸 + React UI. `src/core`는 DOM·저장 의존이 없는 순수 계산/판정 모듈이며 vitest로 검산. `src/store`는 모드별 DB 문서를 로드/저장(브라우저: localStorage, 데스크톱: Rust `db_read`/`db_write`). `src/adapters`는 수집원별 어댑터(공통 인터페이스 → 추후 서버 이전).

**Tech Stack:** Tauri 2.12, React 18, TypeScript 5, Vite, vitest, tauri-plugin-http.

**Spec:** docs/REQUIREMENTS.md, 검수: docs/ACCEPTANCE.md

## Global Constraints
- 금액: 원 단위 정수. 미확인 = `null`, 0으로 대체 금지. 행 금액 `Math.round(qty*unit)`, 요율 금액 `Math.floor(base*rate)`.
- 외부 호출 대상은 `apis.data.go.kr`만. 견적 요청 "발송" 기능 없음.
- 문구에 낙찰확률·예상 수익률 예측 금지. 이익은 사용자가 입력한 투찰액 − 산출 원가로만 계산.
- 이모지 금지, 동작 없는 버튼 금지.
- DB 파일명: `bidora-demo.json`, `bidora-live.json`.

## Review Focus
1. 수량·단가에 빈 값/음수/문자 입력 → 빈 값은 미확인(null), 음수는 거부, 합계는 "미확인 n건".
2. 투찰액 미입력 → 이익 칸 "투찰액 입력 필요", 0원 이익 표시 금지.
3. 물품 공급처 전부 품절/불일치 → 품목 "공급처 없음", 계획 "산출 불가", 최저가 0원 금지.
4. 손상된 DB 파일 → .bak 복구 시도, 실패 시 오류 표시 후 시드로 시작하지 않음(실데이터 보호).
5. 동일 입력 재실행 → 동일 결과(정렬 안정성, 동점 시 공급처 id 순).

## File Structure
```
bidora/
  package.json, vite.config.ts, tsconfig.json, index.html
  src/core/money.ts          금액 반올림·포맷
  src/core/types.ts          도메인 타입
  src/core/construction.ts   공사 원가계산
  src/core/service.ts        용역 원가계산
  src/core/goods.ts          물품 매칭·최적화
  src/core/eligibility.ts    자격 판정
  src/core/nlp.ts            자연어 질의·원문 추출
  src/core/csv.ts            CSV 파싱/생성, 공고 CSV 매핑
  src/core/analysis.ts       과거 개찰 통계
  src/core/pipeline.ts       진행 단계
  src/core/report.ts         검토 보고서 HTML
  src/core/validate.ts       누락·불일치 검사
  src/store/db.ts            DB 문서 스키마·시드·마이그레이션
  src/store/seed.ts          시연 데이터
  src/store/persist.ts       저장소 백엔드
  src/store/history.ts       Undo/Redo
  src/adapters/*.ts          나라장터 API, CSV, 레지스트리, 스케줄러
  src/ui/**                  화면
  src-tauri/                 Rust 셸
  tests/*.test.ts
```

## Tasks
### Task 1: money + construction
- Produces: `calcConstruction(est: ConstructionEstimate): ConstructionResult` — `{direct:{material,labor,expense}, indirect: {key,label,base,rate,amount}[], supply, vat, total, unknownLines, bid?: {amount, profit, profitRate, breakEven}}`
- Test `construction.test.ts`: 손계산 고정값 검산, 미확인 행 → total null, 투찰액 변경 → profit 갱신.
### Task 2: service
- `calcService(est: ServiceEstimate): ServiceResult` — 직접인건비, 제경비, 기술료, 직접경비, 공급가, VAT.
- Test: 손계산 검산.
### Task 3: goods
- `matchOffers(item, offers) → {matched, rejected:{offer,reasons[]}[]}`; `landedCost(item, offer, asOf)`; `optimize(items, offers, strategy, opts) → Plan`; `allPlans(...)`, `top3`.
- Test: 4속성 불일치 거부, 미확인 제외, 품절 대체 공급처, MOQ/수량할인/배송 무료기준/설치/관세/VAT, 4전략 상이 결과, 가격이력 기준일.
### Task 4: eligibility
- `checkEligibility(notice, company) → Check[]` (`{key, label, status:'충족'|'불충족'|'확인필요', evidence, source}`).
### Task 5: nlp/csv/analysis/validate/report/pipeline
- `parseQuery(q) → Filters + explanations`, `extractFromText(text) → Extracted[] (값+근거문장)`, `parseCsv`, `toCsv`, `noticesFromCsv`, `bidStats(results) → null | stats`, `validateEstimate`, `renderReport`.
### Task 6: store
- `loadDb(mode)`, `saveDb(mode, db)`, `resetDemo()`, `History.push/undo/redo`.
### Task 7: adapters
- `g2bAdapter.fetch({key, kind, from, to})`, `registry`, `Scheduler(intervalMin, run)`.
### Task 8: UI (frontend-design / design-taste-frontend)
### Task 9: Tauri shell, NSIS build
### Task 10: QA (gsd-ui-review, verification-before-completion), README, SKILLS.md

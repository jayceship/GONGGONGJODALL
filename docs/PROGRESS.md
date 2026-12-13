# 진행 상태·스킬 로드 기록

claude-mem 훅에서 실패 표시가 나와 외부 메모리를 신뢰할 수 없다. 그래서 진행 상태와 스킬 로드 결과를 이 파일에 직접 기록한다. 이 파일이 기준 기록이다. 시각은 KST.

## 스킬 로드 결과

| 스킬 | 로드 방법 | 결과 | 적용 위치 |
|---|---|---|---|
| shaping-product-strategy | `~/.claude/skills/shaping-product-strategy/SKILL.md` 읽음 | 성공 | docs/STRATEGY.md |
| writing-plans | SKILL.md 읽음 | 성공 | docs/PLAN.md |
| feasibility-study | SKILL.md 읽음 | 성공 | docs/STRATEGY.md 실현성 표 |
| frontend-design | SKILL.md 읽음 | 성공 | src/ui/styles.css 토큰 |
| design-taste-frontend | SKILL.md 읽음 | 성공(카피 규칙만 해당) | 문구·아이콘 |
| impeccable | SKILL.md 읽음, PRODUCT.md init | 성공. 편집 훅은 매번 실행되었고 지적은 0건 | PRODUCT.md |
| test-driven-development | SKILL.md 읽음 | 성공 | tests/ |
| systematic-debugging | SKILL.md 읽음 | 성공 | SKILLS.md 원인 수정 표 |
| frontend-design-deslop | SKILL.md + references/slop-checklist.md 읽음 | 성공 | SKILLS.md 체크리스트 결과 |
| gsd-ui-review | SKILL.md + gsd-core/workflows/ui-review.md 읽음, gsd-ui-auditor 실행 | 성공 18/24 | docs/UI-REVIEW.md |
| verification-before-completion | SKILL.md 읽음 | 성공 | 최종 검증 절 |
| find-skills | SKILL.md 읽음, `npx skills find tauri` 실행 | 검색 성공. 설치는 하지 않음(외부 코드 실행 금지) | SKILLS.md |
| claude-mem | 세션 훅 | **실패 표시.** 대신 이 문서에 기록한다 | — |

## 진행 상태

| 단계 | 상태 | 증거 |
|---|---|---|
| 요구사항·수용 기준 | 완료 | docs/REQUIREMENTS.md, docs/ACCEPTANCE.md |
| 전략·실현성·계획 | 완료 | docs/STRATEGY.md, docs/PLAN.md |
| 계산·저장 엔진 | 완료 | tests 112/112 |
| UI 1차 + 시각 QA | 완료 | docs/screens 38장, docs/UI-REVIEW.md |
| Tauri 셸 | 1차 빌드 성공(설치 파일 4.43 MiB), exe 실행 시 DB 파일 생성 확인 | src-tauri/, build.log |
| 추가 검수 기준(2차) | 구현·테스트 완료, 최종 빌드 대기 | 아래 절 |

## 2차 추가 검수 기준 (사용자 요청)

| ID | 기준 | 상태 |
|---|---|---|
| B01 | 스킬 로드·진행 상태를 프로젝트 문서에 기록 | 완료(이 파일) |
| B02 | 검색 필터 30종 | 완료 — `src/core/filters.ts`(30종, 출처 표시), 상세 필터 패널, tests/filters.test.ts 16건 |
| B03 | 미충족 자격 보완 안내 | 완료 — `src/core/remedy.ts`, 공고 분할 패널·자격 근거 화면 '보완 안내', tests/remedy.test.ts |
| B04 | 사용자별 열·단축키·다중창·비교·변경이력 | 완료 — 사용자별 표 설정·단축키(설정 > 사용자·단축키), 새 창(Ctrl+Shift+N), 창 간 저장 동기화, 비교(기존), 변경이력(설정 > 변경이력), tests/users.test.ts, scripts/multiwindow-check.mjs |
| B05 | 소싱 실행 시점 대상 선택(수동/관심/참가가능/저장조건) | 완료 — 소싱 > '소싱 실행' 대상: 직접 선택/관심/참가 가능/저장 조건, tests/sourcing.test.ts |
| B06 | 공급처 가격표·카탈로그 가져오기, 재고 동기화 | 완료 — 가격표·카탈로그·재고 동기화 파일 가져오기(미리보기 후 적용), docs/samples/*.csv |
| B07 | 품절이어도 대체 모델 절대 금지 | 완료 — tests/sourcing.test.ts '품절이어도 대체 모델 절대 금지' |
| B08 | 100개 × 8,900원 + 배송 30,000원 = 920,000원 검산 | 완료 — 920,000원 검산 테스트 + docs/VERIFICATION.md §3-1 |
| B09 | 미연동 데이터·기능은 화면과 문서에 구분 표시 | 완료 — 필터 출처 태그, 미연동 플랫폼 안내, 공급처 실시간 연동 미구현 문구, README 미구현 목록 |

## 2차 작업 중 원인 수정

| 증상 | 원인 | 수정 |
|---|---|---|
| "참석하지 않은 자는 입찰에 참가할 수 없음"을 현장방문 없음으로 판정 | "없음" 단어가 문장 안의 다른 위치에서 매칭됨(1차의 extract.ts와 같은 함정) | 현장설명 구절 안에서만 없음·미실시·생략을 찾고, 일시가 있으면 제외 |
| 테스트 기대값 오류(물품 공고 B를 불충족으로 가정) | 지역·면허 문장이 없으므로 정직한 판정은 확인필요 | 테스트 기대값을 실제 규칙에 맞춤(엔진 변경 없음) |
| 확인필요 항목이 '조건부 가능'으로 표시 | 보완 가능성과 정보 부족을 같은 등급으로 처리 | '원문·정보 확인 먼저' 등급 추가 |

## TDD 기록(2차)

- filters, users, sourcing/catalog: 테스트를 먼저 작성했다. users는 모듈이 없는 상태로 실행해 실패(red)를 확인했다. filters와 sourcing은 실패 실행 없이 바로 구현했다.
- remedy: 구현 후 테스트를 작성했다(사후 테스트).

## v1.1.0 — 외부 검토 반영 (2026-12-14)

외부 검토(`review-package/gpt-review-v1.0.0.md`, 판매 보류 48/100)의 확인 버그 28건과 제안-05를 처리했다. 처리표는 `docs/REVIEW-TRIAGE.md`에 있다.

### TDD 기록(v1.1)

- 재현 테스트 27건(`tests/review-v110.test.ts`)을 먼저 쓰고 실행했다. **27건 모두 실패(red)를 확인했다.** R04, R23, R26은 API가 없어 실패했다. 그중 R04는 값 자체도 틀렸다(ceil(10001×1.1)=11002, 정답 11001).
- 그다음 Top 5 순서로 고쳤다. 영역별로 해당 테스트만 돌려 통과(green)를 확인했다.
- 수정 중에 추가 재현 테스트 4건을 같은 방식(실패 확인 후 수정)으로 넣었다: R27 키 마스킹, R-API 부분 수집, R28 CSV, R-API2 기간 분할. R27과 R-API는 처음부터 통과했다. 마스킹 변경이 앞서 들어갔기 때문이며, 회귀 방지용으로 남겼다.
- 기존 테스트 4건의 기대값을 바꿨다. 이유는 처리표 §7에 있다.

### v1.1 작업 중 원인 수정

| 증상 | 원인 | 수정 |
|---|---|---|
| 1366 화면 04에 투찰액 222800000215000000, 이익 +202조 | NumInput이 포커스 때 표시값을 원시값으로 바꿨다. 이 때문에 선택이 풀리거나 바뀐 값 뒤에 입력이 붙었다(v1.0에서 고쳤다고 기록했지만 재현 스크립트가 클릭 입력을 검사하지 않았다). | 포커스 때 값을 바꾸지 않고 전체 선택만 한다. `shots.mjs`가 클릭→키보드 입력을 두 번 하고, 값이 정확히 215,000,000인지 단언한다. |
| R20 테스트 입력이 지역 줄 정규식에 걸리지 않음 | 테스트 문장 형식 문제(엔진 문제 아님) | 입력 문장을 "입찰참가 지역제한: 제한 없음(전국)"으로 바꾸고 `regionLimit === null`을 단언한다. |
| parseAmount가 소수를 거부하자 수량·요율 칸이 막힘 | 금액과 수량·요율이 같은 입력 함수를 쓴다 | `integer` 옵션을 추가했다. 투찰액 칸만 정수 전용이다. |
| 5190 포트 vite 재시작 실패 | 이전 세션 서버가 같은 포트에서 동작 중(HMR로 최신 코드 제공) | 기존 서버를 그대로 사용 |

### 검증(v1.1)

- `npx tsc --noEmit` 오류 0
- `npx vitest run` 143/143 통과(14파일)
- `cargo test --release` 3/3 통과(`db_names`, `export_names`, `corrupt_main_is_not_backed_up`)
- `node scripts/shots.mjs` 콘솔 오류 없음, 투찰액 입력 단언 통과. 1366-04 화면 손검산: 215,000,000/1.1 = 195,454,545, −188,342,167 = +7,112,378(화면과 일치)

## v1.2.0 — 재검토 반영 (2026-12-14)

재검토(`review-package/v1.1.0/gpt-review-v1.1.0.md`, 유료 판매 보류·제한 베타 조건부, 64/100)의 신규 지적 NEW-01~15와 BUG-12·BUG-26 잔여분을 처리했다. 처리표는 `docs/REVIEW-TRIAGE-v1.2.md`에 있다.

### TDD 기록(v1.2)

- 재현 테스트 22건(`tests/review-v120.test.ts`)을 먼저 쓰고 실행했다. **20건 실패(red)를 확인했다.** NEW-05b와 NEW-14는 처음부터 통과했다(NEW-14는 입력이 우연히 맞았을 뿐이라 코드도 고쳤다).
- Top 5 순서(DB 복구·저장 → 금액 → 자격 → 물품 → 서비스키)로 고치며 영역별 테스트 통과를 확인했다.
- 구버전 참석 등록 이전 테스트 1건을 추가했다. NEW-08에 "참석은 선택" 등 3개 단언을 추가했다(데모 공고 N-C3가 판독 불가로 나와 발견).

### v1.2 작업 중 원인 수정

| 증상 | 원인 | 수정 |
|---|---|---|
| NEW-01 테스트가 복구 후에도 실패 | 테스트가 비교용 DB를 매번 새로 만들어 `createdAt`이 2ms 달랐다 | 비교 문자열을 한 번만 만든다(엔진 문제 아님) |
| 데모 N-C3 "참석은 선택"이 '참석 조건 미기재' | 선택 표현 정규식이 "참석 선택"만 허용 | "참석은/는/여부는 선택·자율·임의", "참석하지 않아도"를 추가 |
| `tsc`가 테스트의 `node:fs`를 모름 | `@types/node` 미설치 | 소스 검사 테스트를 Vite `import.meta.glob(?raw)`로 바꿨다(새 패키지 설치 없음) |

### 검증(v1.2)

- `npx tsc --noEmit` 오류 0
- `npx vitest run` 166/166 통과(15파일)
- `cargo test --release` 4/4 통과(`db_names`, `export_names`, `recovery_sequence_on_real_files`, `rejects_non_json_and_keeps_unique_quarantine_names`)
- `node scripts/shots.mjs` 콘솔 오류 없음, 투찰액 입력 단언 통과
- `npx tauri build` EXIT 0 → `release/BIDORA_1.2.0_x64-setup.exe`, `release/BIDORA.exe`, `SHA256SUMS.txt` 갱신
- 실행본 손상 복구 실측 통과(README '빌드·실행 결과' 참고). 사용자 데모 DB는 검사 전 백업 후 그대로 되돌렸다

# 스킬 적용 기록

각 단계마다 `~/.claude/skills/*/SKILL.md`를 실제로 읽고 적용했다. 아래 표는 스킬마다 적용 이유, 결과 파일, 관련 테스트와 검증, 한계를 적는다. 부분적으로만 적용했거나 적용하지 않은 부분도 숨기지 않고 적었다.

| 스킬 | 왜 | 결과 파일 | 테스트·검증 | 한계 / 미적용 사유 |
|---|---|---|---|---|
| shaping-product-strategy | 상용 범위가 넓어서 먼저 문제·제약·우선순위를 고정해야 했다 | `docs/STRATEGY.md`, `docs/REQUIREMENTS.md`, `docs/ACCEPTANCE.md` | 수용 기준 A01–A36 판정(`docs/ACCEPTANCE.md`) | 사용자 인터뷰는 종료 지시에 따라 생략하고 브리프에서 추론했다 |
| feasibility-study | 나라장터 API, 플랫폼별 연동, 데스크톱 빌드가 실제로 가능한지 판단 | `docs/STRATEGY.md` 실현성 표(복잡도 18.5/45) | 어댑터마다 실제 상태 표시(`src/adapters/registry.ts`) | 로그인이 필요한 사이트나 유료 API는 "미구현"으로 남기고 사유를 적었다 |
| writing-plans | 단계별 실행 순서와 완료 조건 | `docs/PLAN.md` | 계획 단계별 결과물 대조 | 실행 방식은 Native(서브에이전트 분할 없음) |
| test-driven-development | 금액 계산과 저장은 틀리면 바로 손실로 이어진다 | `src/core/*`, `src/store/*`, `tests/*.test.ts` | `npm test` 112/112 | **예외 3건.** `src/core/searches.ts`는 실패하는 테스트를 먼저 보지 않고 작성했다(나중에 `tests/searches.test.ts` 추가). `tests/money.test.ts`도 이미 있던 코드에 대해 사후에 추가했다. 2차의 `tests/remedy.test.ts`도 사후 테스트다. 2차의 filters, users, sourcing/catalog는 테스트를 먼저 썼다 |
| frontend-design | 고밀도 전문가용 데스크톱 화면 체계 | `src/ui/styles.css`(네이비 #0e1f3d·코발트 #1f4fd8 토큰, 13px 기본, 28px 행), `src/ui/*` | 1366×768·1920×1080 스크린샷 38장(`docs/screens/`) | — |
| design-taste-frontend | 문구·시각적 상투 표현 제거 | 이모지 없음, 별·핀 아이콘 SVG화, 장식 차트 없음 | 이모지·확률 표현 grep 0건 | 이 스킬은 웹사이트(히어로·사진) 중심이라 **카피 상투어 규칙만** 적용했다. 히어로·사진·셰이더는 해당 없음 |
| frontend-design-deslop | 기본 AI UI 느낌을 없애고 마감 점검 | 슬롭 체크리스트 대조 결과 아래 | 렌더 화면 기준 점검 | 주 글꼴이 체크리스트가 경계하는 시스템 글꼴(맑은 고딕)이다. 오프라인 설치본에서 한국어 가독성과 용량을 위해 의도적으로 선택했다 |
| impeccable | 디자인 컨텍스트 고정과 편집할 때마다 점검 | `PRODUCT.md`, 편집마다 디자인 훅 실행(지적 0건) | 훅 출력 | polish·audit 하위 명령은 따로 실행하지 않았다. 감사는 gsd-ui-review와 deslop 체크리스트로 대신했다 |
| systematic-debugging | 증상이 아니라 원인을 찾기 위해 | 아래 "원인 수정" 목록 | 수정 후 스크린샷과 테스트 재실행 | — |
| gsd-ui-review | 별도 감사자의 독립 시각 감사 | `docs/UI-REVIEW.md`(18/24) | 상위 5건 중 4건 수정 후 재촬영 | 2번 항목(1366 화면에서 공고 표 마지막 열이 가로 스크롤 뒤로 숨음)은 열 고정·숨김 기능으로 사용자가 조정할 수 있어 기본값은 유지했다 |
| verification-before-completion | 완료를 주장하기 전에 증거 확보 | `README.md`의 빌드·실행 결과 | 타입검사, 테스트, 빌드 로그, exe 실행 화면 | — |
| find-skills | 빠진 영역(Windows·Tauri 패키징) 확인 | 검색 `npx skills find tauri` | 결과 5건 확인 | **설치하지 않음.** 신뢰할 수 없는 출처의 코드를 내려받아 실행하는 것은 금지 규칙에 해당한다. Tauri 공식 설정 문서 구조와 기존 저장소 설정을 따랐다 |

## systematic-debugging: 원인 수정

| 증상 | 근본 원인 | 수정 |
|---|---|---|
| 투찰액을 고치면 "222800000215000000"이 되고 이익이 +202조로 표시됨 | `NumInput` onFocus에서 setText 직후 다시 렌더링되면서 선택 영역이 사라져, 입력이 기존 값 뒤에 붙음 | 포커스 시 DOM 값을 먼저 바꾸고 다음 프레임에 select (`src/ui/components.tsx`) |
| 표의 금액 열이 왼쪽 정렬됨 | `.dt td {text-align:left}`(나중 선언)가 같은 명시도의 `td.num`을 덮음 | `.dt td.num` 규칙 추가 (`styles.css`) |
| 연동 화면에서 어댑터 표 위에 다음 구역이 겹침 | DataTable 루트의 `flex:1; min-height:0` 때문에 한 화면에 표가 여러 개면 높이가 0까지 줄어듦 | maxHeight가 지정된 표는 줄어들지 않게 함 (`DataTable.tsx`) |
| "참석하지 않은 자 … 없음"을 현장설명 없음으로 판정 | 정규식이 문장 경계를 넘어 매칭 | 쉼표·괄호에서 끊고 일시가 있으면 제외 (`src/core/extract.ts`) |
| 좁은 열 머리글이 "관", "분"처럼 잘림 | 투명한 "고정" 텍스트 버튼이 공간을 차지 | 공간을 차지하지 않는 겹침 핀 아이콘으로 교체 |

## frontend-design-deslop: 슬롭 체크리스트 결과

- **색:** 보라·인디고 그라데이션 없음. 그라데이션 글자 없음. 크림색 배경 없음. 주색 네이비 하나에 강조 코발트 하나.
- **구조:** 카드 남용 없음(표가 기본이고 카드는 선택 보기). 중첩 카드 없음. 큰 숫자 3개짜리 지표 배치 없음.
- **세부:** 측면 강조 테두리는 발견해서 제거했다. 테두리와 그림자를 함께 쓰지 않는다. 반경은 3–4px.
- **표:** 텍스트는 왼쪽, 숫자는 오른쪽 정렬. 숫자는 고정폭(tabular-nums).
- **상태:** 빈 화면(Empty), 미확인(노란 표시), 오류(입력 테두리와 title), 비활성 버튼 상태를 갖췄다.
- **움직임:** 장식용 애니메이션 없음.
- **접근성:** 아이콘 버튼마다 aria-label이 있다. 키보드로 이동, 열기, 비교 체크가 가능하다. 판정은 색과 글자(충족/불충족/확인필요)를 함께 쓴다.
- **남은 사항:** 포커스 표시는 체크리스트가 권하는 box-shadow가 아니라 outline을 쓴다. 동작에는 문제가 없다.

# BIDORA — UI Review

**Audited:** 2026-12-14
**Baseline:** abstract 6-pillar standards + design brief (PRODUCT.md: navy/cobalt on white, right-aligned numbers, restrained type, no card overuse/emoji/decorative charts/dead buttons, table default + split/card, 1366x768 and 1920x1080)
**Screenshots:** existing captures used (docs/screens/1366-*.png, 1920-*.png); I viewed 8 of the 38. No new captures.
**Interaction captures:** off. All interaction findings come from reading the code.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Labels are clear and in Korean, and "다음 행동" is everywhere. Some raw enum values ("demo"), a footer label that promises 3 values and shows 1, and developer-level wording (CORS) leak through |
| 2. Visuals | 3/4 | Dense, calm and table-first as the brief asks. The breadcrumbs made of ghost buttons look broken, and at 1366 columns and cells get clipped |
| 3. Color | 3/4 | Cobalt is kept to selection and primary actions. Warning-yellow fills whole blank columns (pipeline amounts), and the right-hand panel colors every row with a verdict dot, so the warning signal loses meaning |
| 4. Typography | 3/4 | 2 weights, which is good. But 8 font sizes (11/12/12.5/13/14/15/16/17px), and h1 at 17px is barely bigger than the 15px strip values |
| 5. Spacing | 3/4 | Tokens are consistent (8/10/12/16). But 97 inline `style={{}}` uses carry ad-hoc margins (3/6/8/10/120) and grid overrides |
| 6. Experience Design | 3/4 | Keyboard shortcuts, undo, empty states and blank = 미확인 handling are strong. Delete has no confirmation, the split panel uses a fixed calc height, and the notices table scrolls sideways at 1366 |

**Overall: 18/24**

---

## Top 5 Priority Fixes (by user impact)

1. **WARNING — The goods plan footer label says "공급가 / 부가세 / 총액" but shows only the supply price** (`pages/Goods.tsx:140`; at 1366 the label is also cut to "공급가 / 부가..." in `1366-09-goods-sourcing.png`). A distributor may read 4,775,000 as the total including VAT. That is a pricing error on the number they bid with. Fix: render three cells (supply, VAT, total), or rename the row "공급가 합계". Give the label column `white-space: normal` or a minimum width.
2. **WARNING — At 1366 the notices table scrolls sideways and the last column is cut off** (`1366-01-notices.png`: the column header "출…" and its "시…" values are clipped at the right edge). The brief's minimum resolution then loses data with no sign that more columns exist. Fix: below 1400px, hide or narrow low-value columns such as 공고번호 and 출처 by default, so the column widths add up to 1366 - 156 - 32 or less. Or add a right-edge fade or shadow when `scrollWidth > clientWidth`.
3. **WARNING — The breadcrumbs are ghost buttons, so the spacing and alignment look broken** (`pages/Projects.tsx:85`, `pages/NoticeDetail.tsx:49`; it shows as "원가 검토   / 공사 /   공고 자격 근거" in `1366-03`, `1366-06` and `1366-09`). The button padding creates uneven gaps, and the label "공고 자격 근거" in the last position reads like the current page, not a link. Fix: add a `.crumbs` component with link-styled buttons (no padding, cobalt-ink, underline on hover), `aria-current` on the last item, and a fixed 6px gap around the separators. Label the jump "자격 근거 보기" so it reads as an action.
4. **WARNING — Deleting a row has no confirmation and no "undone" toast** (`Construction.tsx:52`, `Goods.tsx:47`, `Service.tsx:42/59/74`, `Settings.tsx:55/64`, `Integrations.tsx:59`). The global 되돌리기 exists, but a beginner may not notice that a priced line vanished. In the Goods, Service, Settings and Integrations delete buttons, every row has the same "삭제" accessible name (Construction already has `aria-label`). Fix: after a delete, show a toast "N행 삭제됨 — 되돌리기 (Ctrl+Z)" with an undo action. Add `aria-label={\`${name} 삭제\`}` everywhere. Needs human judgment: an undo toast or a confirm dialog.
5. **WARNING — The warning color is overused** (`1366-06-project-pipeline.png`: all 7 "금액" cells are filled warn-yellow through `.dt td.edit input.blank`, `styles.css:143`, even for future stages where "no amount yet" is normal). When everything is flagged, real 미확인 values in the cost tables stop standing out. Fix: apply `.blank` only where a missing value blocks a calculation (cost lines, bid price). Give pipeline stages in "대기" state a plain placeholder "-".

### Further recommendations
6. `pages/NoticeDetail.tsx:86` prints the raw source enum ("출처 demo" in `1920-02`). Map it to Korean labels ("시연(가상)", "나라장터 API", "CSV").
7. `pages/Integrations.tsx` (`1366-14`): the line "보안 정책(CORS)으로 호출이 막힐 수 있습니다" is developer language for novice distributors. Rewrite it as "미리보기 화면에서는 수집이 안 될 수 있습니다. 설치한 프로그램에서는 정상 동작합니다." Also, the CSV required-columns text wraps into a dense paragraph. Use a short list instead.
8. Typography (`styles.css`): reduce to 11/12/13/15/17. Drop 12.5px (`.source`, `.pre`, `.toast`) and 14px (`h2`, `.strip input`), or make h2 15px so that h1 > h2 > body is clearly stepped. h1 17px vs `.strip .val` 15px bold leaves the page title weak against the KPI strip in `1366-03`.
9. `1366-13-analysis.png`: in the summary table, numbers are right-aligned, but "데이터 출처: 시연(가상)" sits mid-column. Make it right-aligned or put it in the caption. The distribution bars are informative, not decorative (OK by the brief), but each bar needs a value axis or an accessible text alternative (`role="img"` + summary).
10. Split panel and table height use `max-height: calc(100vh - 210px)` (`styles.css:154-155`). This magic number breaks when the "다음 행동" note wraps to two lines at 1366. Use the flex `min-height: 0` chain instead.
11. Inline styles: 97 uses of `style={{}}` (e.g. `Goods.tsx:87` cell padding, `Goods.tsx:181` and `Help.tsx:38` grid overrides, one `marginTop: 120`). Move them into utility classes so the spacing scale stays enforceable.
12. Rail at 1366: the brand subtitle "공공조달 검토·원가·사후관리" wraps to 2 lines (`1366-*`), and Alt+N hints are hidden below 1400px (`styles.css:222`), so laptop users never learn the shortcuts. Shorten the subtitle and show the shortcut in the button `title`.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)
- Strong: the "다음 행동" note is on every main screen (`components.tsx:73`). Its text is specific, e.g. "관심 공고 1건. 자격이 확인필요인 공고는 열어서 원문 근거를…". Unknown values say 미확인 or 산출 불가 instead of 0. The 개찰 분석 header explicitly says "낙찰 가능성이나 수익을 예측하지 않습니다" (brief compliant). No emoji found.
- Defects: the Goods.tsx:140 footer mismatch (fix 1), the raw "demo" (fix 6), developer wording (fix 7), and the ambiguous breadcrumb label "공고 자격 근거" (fix 3). The status "미검토" next to "검토 완료 표시" (`1366-03`) is fine but has no explanation of what marking it done changes. Needs human judgment.

### Pillar 2: Visuals (3/4)
- Strong: the hierarchy is clear. Navy rail, white work surface, and one primary button per screen ("원가 검토 열기"). Tables are the default, and cards appear only in card view. The evidence screen puts the source text beside the judgment, with highlights (`1920-02`), which is excellent.
- Defects: breadcrumb rendering (fix 3). Clipping at 1366: the notices column (fix 2), the Goods footer label, the strategy table "배송비 미확…", and the Integrations columns "공공데이터포털 공식 A…" and the 사유 text. Truncated cells need a `title` tooltip. Check that DataTable sets `title` on overflowing cells. `1920-02` leaves a large empty area under the source panel. Acceptable, but the source panel could stay sticky.

### Pillar 3: Color (3/4)
- Strong: tokens are centralized (`styles.css:2-23`). Cobalt is used for primary buttons, pressed segments, selected rows, the active tab and the nav badge. That is within the 10% accent share. Positive and negative money values use ok and bad colors (`+14,203,288` / `-47,727`).
- Defects: warn-tint overload (fix 5). Hardcoded colors outside the tokens: `#c9d7fb`, `#c3ccda`, `#9aa6b9`, `#f0d58a`, `#b7dcc6`, `#efc2bd`, `#cbd8f8`, `#aebbd2`, `#e9eef6`, `#f6f8fc`, `#fbfcfe`, `#fff1bf`, `#ffd966`, `#c88a00`. Promote them to tokens. In the split panel (`1366-18`), the brown "확인필요" and green "충족" dots in 6 consecutive rows dilute the one row that matters. Consider leaving 충족 uncolored (muted) and coloring only 확인필요 and 불충족. Needs human judgment.

### Pillar 4: Typography (3/4)
- Sizes in use: 11 (rail, strip labels), 12 (`.small`, th), 12.5 (source, pre, toast), 13 (body), 14 (h2, strip input), 15 (strip value), 16 (brand), 17 (h1). That is 8 sizes, against a guideline of about 4-5. Weights: 400 and 700 only. Good.
- Numbers: tabular-nums in a Segoe UI stack (`styles.css:44`), right-aligned everywhere checked (`1366-03`, `1366-13`). Brief met. See fix 8.

### Pillar 5: Spacing (3/4)
- The base scale is consistent: page padding 12/16, gaps 8/10/12, row 28px, which is dense and suits the professional audience. In `1366-09`, the gap between the "품목" table and the "구매 전략" toolbar is tighter than the section gaps elsewhere.
- 97 inline style objects with off-scale values (3, 6, 120) (fix 11).

### Pillar 6: Experience Design (3/4)
- Strong: Alt+1..8 navigation, "/" focuses search, global undo/redo with a save-time indicator, `:focus-visible` rings, term tooltips that also open on focus (`components.tsx:16`), empty states with titles (`Empty`), disabled states (비교, 다시 적용), and `prefers-reduced-motion` is respected.
- Defects: deletes have no feedback (fix 4). The calc-based heights (fix 10). The tooltip `Term` is only `aria-label` on a span with tabIndex. Screen readers may announce the definition but not the visible word properly. Prefer `aria-describedby`. `NumInput` errors are shown only through `title` (`components.tsx:49`), which is invisible to keyboard users. Render the error text inline or in a toast.

---

## Files Audited
- src/ui/styles.css, src/ui/components.tsx
- src/ui/pages/Goods.tsx, Projects.tsx, NoticeDetail.tsx, Notices.tsx, Construction.tsx, Service.tsx, Settings.tsx, Integrations.tsx, Help.tsx (grep-level)
- Screens: 1366-01, 1366-03, 1366-06, 1366-09, 1366-13, 1366-14, 1366-18, 1920-02
- PRODUCT.md

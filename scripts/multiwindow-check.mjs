import { chromium } from "playwright-core";
// 다중창·창 간 동기화·변경이력 확인(개발 서버 5190 필요): node scripts/multiwindow-check.mjs
const b = await chromium.launch({ channel: "msedge" });
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
const p = await ctx.newPage();
await p.goto("http://localhost:5190/"); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.locator(".dt tbody tr", { hasText: "새솔중학교" }).first().click(); await p.keyboard.press("Enter");
const [w2] = await Promise.all([ctx.waitForEvent("page"), p.locator("button", { hasText: "새 창" }).click()]);
await w2.waitForLoadState(); await w2.waitForTimeout(800);
console.log("새 창 주소:", new URL(w2.url()).hash, "| 제목:", await w2.locator("h1").first().innerText());
// 창 간 동기화: 창2에서 메모 → 창1 반영
await w2.locator("text=공고 목록").first().click();
await w2.locator(".dt tbody tr", { hasText: "가람고등학교" }).first().click();
await w2.locator(".seg button", { hasText: "분할" }).first().click();
await w2.locator("textarea").first().fill("창2에서 쓴 메모");
await w2.waitForTimeout(1200);
await p.locator("text=공고 목록").first().click();
await p.locator(".seg button", { hasText: "분할" }).first().click();
await p.locator(".dt tbody tr", { hasText: "가람고등학교" }).first().click();
await p.waitForTimeout(500);
console.log("창1 메모:", await p.locator("textarea").first().inputValue());
// 단축키: 사용자별 변경 후 동작
await p.locator(".rail button", { hasText: "설정" }).click();
console.log("변경이력 첫 줄:", (await p.locator("text=공고 수정").first().innerText().catch(() => "없음")));
await b.close();

import { describe, it, expect } from "vitest";
import { remedies } from "../src/core/remedy";
import { checkEligibility } from "../src/core/eligibility";
import { extractRequirements } from "../src/core/extract";
import type { Company, Notice } from "../src/core/types";

const TODAY = "2026-12-14";
const co = (p: Partial<Company> = {}): Company => ({ name: "회사", region: "경상북도 구미시", licenses: [{ name: "실내건축공사업" }], performance: [], jvPartners: [], ...p });
const notice = (text: string, closeAt = "2026-12-22T10:00"): Notice => ({ id: "n", source: "demo", kind: "공사", bidNo: "1", title: "t", org: "o", closeAt, req: extractRequirements(text).req, text });
const run = (n: Notice, c: Company) => remedies(n, c, checkEligibility(n, c, TODAY), TODAY);

describe("미충족 자격 보완 안내", () => {
  it("면허 미보유 + 공동수급 허용: 보유 협력사를 지목한다", () => {
    const n = notice("가. 「전기공사업법」에 의한 전기공사업을 등록한 업체\n공동수급: 공동이행방식 허용 (구성원 3개사 이하)");
    const r = run(n, co({ jvPartners: [{ name: "한결전기", region: "경상북도 포항시", licenses: ["전기공사업"] }] }));
    const lic = r.find((x) => x.key === "licenses")!;
    expect(lic.feasibility).toBe("조건부");
    expect(lic.actions.join(" ")).toContain("한결전기");
  });
  it("면허 미보유 + 공동수급 불허: 불가", () => {
    const n = notice("가. 「전기공사업법」에 의한 전기공사업을 등록한 업체\n공동수급: 불허");
    expect(run(n, co()).find((x) => x.key === "licenses")!.feasibility).toBe("불가");
  });
  it("지역 제한 불충족: 지역업체 지분 조건을 안내하거나 불가", () => {
    const allowed = notice("본점 소재지가 대구광역시에 있는 업체\n공동수급: 공동이행방식 허용 (지역업체 지분 40% 이상)");
    const ra = run(allowed, co()).find((x) => x.key === "region");
    expect(ra?.actions[0]).toContain("40%");
    const denied = notice("본점 소재지가 대구광역시에 있는 업체\n공동수급: 불허");
    expect(run(denied, co()).find((x) => x.key === "region")!.feasibility).toBe("불가");
  });
  it("마감 지남은 불가, 충족 항목은 안내하지 않는다", () => {
    const r = run(notice("가. 「건설산업기본법」에 의한 실내건축공사업을 등록한 업체", "2026-12-01T10:00"), co());
    expect(r.find((x) => x.key === "deadline")!.feasibility).toBe("불가");
    expect(r.find((x) => x.key === "licenses")).toBeUndefined();
  });
});

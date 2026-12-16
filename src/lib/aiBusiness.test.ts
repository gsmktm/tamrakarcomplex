import { describe, expect, it } from "vitest";
import { AI_BUSINESS_ROLES, buildBusinessPrompt, canReview, estimateNetContribution, getRole, qualifyPublicLead, validateDraft } from "./aiBusiness";

describe("AI Business Center", () => {
  it("registers eight distinct marketplace specialists", () => {
    expect(AI_BUSINESS_ROLES).toHaveLength(8);
    expect(new Set(AI_BUSINESS_ROLES.map((role) => role.id)).size).toBe(8);
    for (const role of AI_BUSINESS_ROLES) {
      expect(getRole(role.id)).toEqual(role);
      const prompt = buildBusinessPrompt(role.id, "Redacted source evidence", "New leads: 3");
      expect(prompt).toContain(role.output);
      expect(prompt).toContain("New leads: 3");
      expect(prompt).toContain("Never send, publish");
    }
  });

  it("does not fabricate aggregate data or accept blank evidence/drafts", () => {
    expect(buildBusinessPrompt("revenue", "brief", "")).toContain("Not supplied; do not infer.");
    expect(() => buildBusinessPrompt("customers", " ", "")).toThrow();
    expect(() => validateDraft("brief", " ")).toThrow();
    expect(() => validateDraft("x".repeat(16001), "draft")).toThrow();
    expect(() => validateDraft("brief", "x".repeat(32001))).toThrow();
    expect(() => getRole("unknown")).toThrow();
  });

  it("calculates net contribution and allows loss scenarios", () => {
    expect(estimateNetContribution({ quantity: 100, conversionPercent: 20, marginNpr: 500, costNpr: 2000 })).toBe(8000);
    expect(estimateNetContribution({ quantity: 10, conversionPercent: 0, marginNpr: 100, costNpr: 200 })).toBe(-200);
    expect(() => estimateNetContribution({ quantity: 1, conversionPercent: 101, marginNpr: 0, costNpr: 0 })).toThrow();
    expect(() => estimateNetContribution({ quantity: 1.5, conversionPercent: 50, marginNpr: 100, costNpr: 0 })).toThrow();
    expect(() => estimateNetContribution({ quantity: 1, conversionPercent: NaN, marginNpr: 100, costNpr: 0 })).toThrow();
  });

  const now = new Date("2026-12-16T00:00:00Z");
  const lead = { url: "https://example.test/public-discussion", date: "2026-12-10", painPoint: "NEED A REPAIR", explicitIntent: true, serviceFit: true, urgency: false };
  it("qualifies recent, explicit service demand without claiming verification", () => {
    expect(qualifyPublicLead(lead, now)).toMatchObject({ score: 85, qualified: true, verification: "Requires human source verification" });
    expect(qualifyPublicLead({ ...lead, explicitIntent: false }, now).qualified).toBe(false);
    expect(qualifyPublicLead({ ...lead, serviceFit: false }, now).qualified).toBe(false);
  });
  it("rejects old, future, invalid dates and missing evidence", () => {
    for (const date of ["2026-11-16", "2026-12-17", "2026-11-31", "invalid"]) expect(() => qualifyPublicLead({ ...lead, date }, now)).toThrow();
    expect(() => qualifyPublicLead({ ...lead, painPoint: " " }, now)).toThrow();
    expect(() => qualifyPublicLead({ ...lead, url: "javascript:alert(1)" }, now)).toThrow();
    expect(qualifyPublicLead({ ...lead, date: "2026-11-17" }, now).qualified).toBe(true);
  });

  it("only permits decisions for pending drafts", () => {
    expect(canReview("draft")).toBe(true);
    expect(canReview("approved")).toBe(false);
    expect(canReview("rejected")).toBe(false);
  });
});

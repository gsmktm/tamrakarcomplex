import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXCHANGE_VALUE_DISCLOSURE,
  getExchangeValueDisclosure,
  getRepairSupportLabel,
} from "./modelHubDisclosures";

describe("ModelHub merchant disclosures", () => {
  it("uses neutral copy when no exchange note is configured", () => {
    expect(getExchangeValueDisclosure()).toBe(DEFAULT_EXCHANGE_VALUE_DISCLOSURE);
    expect(getExchangeValueDisclosure(null)).toBe(DEFAULT_EXCHANGE_VALUE_DISCLOSURE);
  });

  it("uses neutral copy for a whitespace-only exchange note", () => {
    expect(getExchangeValueDisclosure("   ")).toBe(DEFAULT_EXCHANGE_VALUE_DISCLOSURE);
  });

  it("preserves a non-empty configured exchange note unchanged", () => {
    const merchantNote = "Final offer is subject to store confirmation. ";
    expect(getExchangeValueDisclosure(merchantNote)).toBe(merchantNote);
  });

  it("does not label repair support verified without an explicit true flag", () => {
    expect(getRepairSupportLabel()).toBe("Check Store");
    expect(getRepairSupportLabel(null)).toBe("Check Store");
    expect(getRepairSupportLabel(false)).toBe("Check Store");
  });

  it("allows verified status only when an explicit true flag is supplied", () => {
    expect(getRepairSupportLabel(true)).toBe("Verified");
  });
});

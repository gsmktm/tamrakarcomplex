import { describe, expect, it } from "vitest";
import { getCartLinePriceLabel, getCartLineTotal, parseProductPrice } from "./productPrice";

describe("product price integrity", () => {
  it("uses a valid numeric NPR price as authoritative", () => {
    expect(parseProductPrice(12500, "Rs. 9,999")).toBe(12500);
    expect(parseProductPrice(12.5, null)).toBe(12.5);
  });

  it("parses NPR and rupee strings with Nepali or western digit grouping", () => {
    expect(parseProductPrice(null, "NPR 1,23,456")).toBe(123456);
    expect(parseProductPrice(null, "Rs. 1,234,567")).toBe(1234567);
    expect(parseProductPrice(null, "रु. 1,23,456/-")).toBe(123456);
    expect(parseProductPrice(undefined, "Rs 12,345.50")).toBe(12345.5);
  });

  it("fails closed for missing, zero, negative, non-finite and malformed prices", () => {
    const invalid: Array<[number | null | undefined, string | null | undefined]> = [
      [null, null], [undefined, ""], [null, "unavailable"], [0, "Rs. 1000"],
      [-100, "Rs. 1000"], [Number.NaN, "Rs. 1000"], [Number.POSITIVE_INFINITY, "Rs. 1000"],
      [null, "-100"], [null, "Rs. -100"], [null, "Rs. 0"], [null, "Rs. 1,2,3"],
      [null, "$100"], [null, "USD 100"], [null, "₹100"], [null, "INR 100"],
    ];
    for (const [value, text] of invalid) expect(parseProductPrice(value, text)).toBeNull();
  });

  it("does not replace an explicitly invalid numeric price with a display string", () => {
    expect(parseProductPrice(0, "Rs. 50,000")).toBeNull();
    expect(parseProductPrice(-1, "Rs. 50,000")).toBeNull();
  });

  it("fails closed for invalid cart line totals", () => {
    expect(getCartLineTotal(12500, "Rs. 12,500", 2)).toBe(25000);
    expect(getCartLineTotal(null, "unavailable", 1)).toBeNull();
    expect(getCartLineTotal(1000, "Rs. 1000", -1)).toBeNull();
    expect(getCartLineTotal(1000, "Rs. 1000", 1.5)).toBeNull();
  });

  it("uses the strict NPR parser for checkout line labels", () => {
    expect(getCartLinePriceLabel(12500, "Rs. 12,500", 2)).toBe("NPR 25,000");
    expect(getCartLinePriceLabel(null, "unavailable", 1)).toBe("Price unavailable");
    expect(getCartLinePriceLabel(12500, "Rs. 12,500", 1.5)).toBe("Price unavailable");
  });
});
import { describe, expect, it } from "vitest";
import { buildUsedDeviceConditionDetails, parseInventoryPriceInput, parseInventoryStockInput, parseNewInventoryStockInput } from "./inventoryInputValidation";

describe("merchant inventory numeric input validation", () => {
  it("accepts positive NPR prices with at most two decimal places", () => {
    expect(parseInventoryPriceInput("12500")).toBe(12500);
    expect(parseInventoryPriceInput("12500.5")).toBe(12500.5);
    expect(parseInventoryPriceInput("12500.50")).toBe(12500.5);
    expect(parseInventoryPriceInput("0001.25")).toBe(1.25);
  });

  it.each(["", " ", "0", "0.00", "-1", "-0.01", "1.234", "1e3", "Rs. 100", "100,000", "100000000.00"])(
    "rejects invalid or out-of-range NPR price %s",
    (value) => {
      expect(parseInventoryPriceInput(value)).toBeNull();
    },
  );

  it("accepts whole-number stock quantities, including zero", () => {
    expect(parseInventoryStockInput("0")).toBe(0);
    expect(parseInventoryStockInput("12")).toBe(12);
    expect(parseInventoryStockInput("2147483647")).toBe(2147483647);
  });

  it.each(["", " ", "-1", "1.5", "1e2", "NaN", "2147483648"])(
    "rejects invalid stock quantity %s",
    (value) => {
      expect(parseInventoryStockInput(value)).toBeNull();
    },
  );
});

describe("new merchant listing stock confirmation", () => {
  it.each(["new", "open_box", "refurbished", "used"])(
    "requires an explicit quantity for %s listings and preserves the entered value",
    (condition) => {
      expect(parseNewInventoryStockInput(condition, "")).toBeNull();
      expect(parseNewInventoryStockInput(condition, "0")).toBe(0);
      expect(parseNewInventoryStockInput(condition, "3")).toBe(3);
    },
  );

  it("rejects an unsupported condition instead of inferring stock", () => {
    expect(parseNewInventoryStockInput("unknown", "1")).toBeNull();
  });
});


describe("used-device condition details", () => {
  it.each(["0", "95", "100"])("accepts explicitly entered battery health %s", (value) => {
    expect(buildUsedDeviceConditionDetails(value, "").details).toBe(`Battery: ${value}%`);
  });

  it.each(["-1", "101", "95.5", "1e2", "NaN", "battery"])(
    "rejects invalid battery health %s",
    (value) => {
      expect(buildUsedDeviceConditionDetails(value, "Verified cosmetic notes").valid).toBe(false);
    },
  );

  it("omits an unprovided battery claim instead of storing an empty percentage", () => {
    expect(buildUsedDeviceConditionDetails("", "")).toEqual({ valid: true, details: undefined });
  });

  it("preserves merchant notes when battery health is not supplied", () => {
    expect(buildUsedDeviceConditionDetails("", "Screen has light scratches")).toEqual({
      valid: true,
      details: "Screen has light scratches",
    });
  });
});

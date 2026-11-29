/**
 * Strict client-side parsing for merchant inventory form inputs.
 * Database constraints and server-side authorization remain authoritative.
 */
const MAX_STORE_PRODUCT_PRICE_MINOR_UNITS = 9_999_999_999; // DECIMAL(10,2)
const MAX_POSTGRES_INTEGER = 2_147_483_647;

export function parseInventoryPriceInput(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;

  const [whole, fraction = ""] = value.split(".");
  const minorUnits = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (
    !Number.isSafeInteger(minorUnits) ||
    minorUnits <= 0 ||
    minorUnits > MAX_STORE_PRODUCT_PRICE_MINOR_UNITS
  ) {
    return null;
  }

  return minorUnits / 100;
}

export function parseInventoryStockInput(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return null;

  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity > MAX_POSTGRES_INTEGER) {
    return null;
  }

  return quantity;
}

const SUPPORTED_INVENTORY_CONDITIONS = ["new", "open_box", "refurbished", "used"] as const;

/**
 * New merchant listings require an explicitly entered stock quantity for
 * every condition. Condition must never imply or manufacture available stock.
 */
export function parseNewInventoryStockInput(condition: string, raw: string): number | null {
  if (!(SUPPORTED_INVENTORY_CONDITIONS as readonly string[]).includes(condition)) {
    return null;
  }

  return parseInventoryStockInput(raw);
}


/**
 * Builds used-device condition details without creating an empty battery claim.
 * Battery health is optional; when supplied it must be a whole percentage
 * explicitly entered by the merchant, between 0 and 100.
 */
export function buildUsedDeviceConditionDetails(
  rawBatteryHealth: string,
  description: string,
): { valid: boolean; details?: string } {
  const raw = rawBatteryHealth.trim();
  let batteryHealth: number | null = null;

  if (raw !== "") {
    if (!/^\d+$/.test(raw)) return { valid: false };
    batteryHealth = Number(raw);
    if (!Number.isSafeInteger(batteryHealth) || batteryHealth < 0 || batteryHealth > 100) {
      return { valid: false };
    }
  }

  const details = [
    batteryHealth === null ? undefined : `Battery: ${batteryHealth}%`,
    description.trim() || undefined,
  ].filter((value): value is string => Boolean(value));

  return { valid: true, details: details.length > 0 ? details.join(", ") : undefined };
}

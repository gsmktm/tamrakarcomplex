/**
 * Strict product-price parsing for customer-facing cart calculations.
 * A present numeric value is authoritative; invalid values never fall back
 * to a display string or become a zero-price order line.
 */
const NPR_AMOUNT_PATTERN = /^(?:(?:NPR|Rs\.?|रु\.?|रू\.?)\s*)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.(\d{1,2}))?(?:\s*\/-)?$/i;

export function parseProductPrice(
  priceValue: number | null | undefined,
  priceStr: string | null | undefined,
): number | null {
  if (priceValue !== null && priceValue !== undefined) {
    return typeof priceValue === "number" && Number.isFinite(priceValue) && priceValue > 0
      ? priceValue
      : null;
  }

  const candidate = priceStr?.trim();
  if (!candidate) return null;

  const match = candidate.match(NPR_AMOUNT_PATTERN);
  if (!match) return null;

  const parsed = Number(`${match[1].replace(/,/g, "")}${match[2] ? `.${match[2]}` : ""}`);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Returns null rather than a zero/negative quote when a cart line is invalid. */
export function getCartLineTotal(
  priceValue: number | null | undefined,
  priceStr: string | null | undefined,
  quantity: number,
): number | null {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return null;
  const unitPrice = parseProductPrice(priceValue, priceStr);
  if (unitPrice === null) return null;
  const lineTotal = unitPrice * quantity;
  return Number.isFinite(lineTotal) && lineTotal > 0 ? lineTotal : null;
}

/** Formats the checkout order-summary line with the same strict NPR rules as the cart. */
export function getCartLinePriceLabel(
  priceValue: number | null | undefined,
  priceStr: string | null | undefined,
  quantity: number,
): string {
  const lineTotal = getCartLineTotal(priceValue, priceStr, quantity);
  return lineTotal === null ? "Price unavailable" : `NPR ${lineTotal.toLocaleString("en-NP")}`;
}

export const DEFAULT_EXCHANGE_VALUE_DISCLOSURE =
  "Indicative estimate only; confirm the final offer with the store.";

export function getExchangeValueDisclosure(adminNote?: string | null): string {
  if (typeof adminNote === "string" && adminNote.trim().length > 0) {
    return adminNote;
  }

  return DEFAULT_EXCHANGE_VALUE_DISCLOSURE;
}

/**
 * The ModelHub query currently does not retrieve a trusted repair-verification
 * field. Do not imply verification until that data contract is implemented.
 */
export function getRepairSupportLabel(isVerified?: boolean | null): string {
  return isVerified === true ? "Verified" : "Check Store";
}

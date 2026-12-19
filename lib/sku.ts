const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateSku(sellerSlug: string): string {
  const prefix = sellerSlug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
  if (prefix.length < 3) {
    throw new RangeError("Seller slug must contain at least three letters");
  }

  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const suffix = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
  return `${prefix}-${suffix}`;
}

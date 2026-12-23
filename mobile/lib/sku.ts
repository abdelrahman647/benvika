const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type RandomBytesFn = (length: number) => Uint8Array;

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    return globalThis.crypto.getRandomValues(bytes);
  }
  throw new Error("Secure random generator (crypto.getRandomValues) is unavailable.");
}

export function generateSku(
  sellerSlug: string,
  randomBytes: RandomBytesFn = defaultRandomBytes
): string {
  const prefix = sellerSlug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
  if (prefix.length < 3) {
    throw new RangeError("Seller slug must contain at least three letters");
  }

  const bytes = randomBytes(6);
  const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `${prefix}-${suffix}`;
}

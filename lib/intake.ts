import { generateSku } from "./sku";
import { supabase } from "./supabase";
import type { Seller } from "./types";

export async function cutOut(photo: File, signal: AbortSignal): Promise<File[]> {
  const body = new FormData();
  body.append("file", photo);
  body.append("mode", "pieces");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to process this photo.");
  const response = await fetch("/api/remove-bg", {
    method: "POST", body, headers: { Authorization: "Bearer " + session.access_token }, signal,
  });
  if (!response.ok) {
    const info = await response.json().catch(() => null);
    throw new Error(info?.error || "Could not process this photo.");
  }
  const pieces = (await response.formData()).getAll("piece")
    .filter((piece): piece is File => piece instanceof File && piece.type === "image/jpeg" && piece.size > 0);
  if (!pieces.length) throw new Error("No pieces detected. Try a clearer photo.");
  return pieces;
}

export async function submitItem(input: {
  seller: Seller;
  name: string;
  color: string;
  size: string;
  price: number;
  photo: File;
}): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { seller, photo: image, name, color, size, price } = input;
  const bucket = supabase.storage.from("item-images");
  let sku = generateSku(seller.slug);

  for (let attempt = 0; attempt <= 3; attempt++) {
    if (attempt) sku = generateSku(seller.slug);
    const path = sku + ".jpg";
    const { error: upload } = await bucket.upload(path, image, {
      contentType: image.type, upsert: false,
    });
    if (upload) {
      if ("statusCode" in upload && String(upload.statusCode) === "409") continue;
      throw new Error("Photo upload failed: " + upload.message);
    }
    const { data } = bucket.getPublicUrl(path);
    const { error } = await supabase.from("items").insert({
      sku, seller_id: seller.id, name, color, size, price, image_url: data.publicUrl,
    });
    if (!error) return sku;
    if (error.code === "23505") continue;
    throw new Error("Photo uploaded but item could not be saved: " + error.message);
  }
  throw new Error("Item could not be saved after three SKU retries.");
}

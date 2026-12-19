import { generateSku } from "./sku";
import { supabase } from "./supabase";
import type { Seller } from "./types";

async function preparePhoto(photo: File): Promise<Blob> {
  const body = new FormData();
  body.append("file", photo);
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return photo;
    const response = await fetch("/api/remove-bg", {
      method: "POST", body, headers: { Authorization: "Bearer " + session.access_token }, signal: AbortSignal.timeout(25000),
    });
    if (response.ok) {
      const image = await response.blob();
      if (image.size && image.type === "image/jpeg") return image;
    }
  } catch {
    // Background removal is optional.
  }
  return photo;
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
  const { seller, photo, name, color, size, price } = input;
  const bucket = supabase.storage.from("item-images");
  let sku = generateSku(seller.slug);
  const image = await preparePhoto(photo);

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

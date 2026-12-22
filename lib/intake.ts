import { generateSku } from "./sku";
import { supabase } from "./supabase";
import type { Seller } from "./types";


export async function submitItem(input: {
  seller: Seller;
  shop?: string | null;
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
    const path = (input.shop ? input.shop + "/" : "") + sku + ".jpg";
    const { error: upload } = await bucket.upload(path, image, {
      contentType: image.type, upsert: false,
    });
    if (upload) {
      if ("statusCode" in upload && String(upload.statusCode) === "409") continue;
      throw new Error("Photo upload failed.");
    }
    const { data } = bucket.getPublicUrl(path);
    const { error } = await supabase.from("items").insert({
      sku, seller_id: seller.id, name, color, size, price, image_url: data.publicUrl,
    });
    if (!error) return sku;
    if (error.code === "23505") continue;
    throw new Error("Photo uploaded but item could not be saved.");
  }
  throw new Error("Item could not be saved after three SKU retries.");
}

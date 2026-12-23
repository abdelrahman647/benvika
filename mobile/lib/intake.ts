import * as Crypto from "expo-crypto";
import { generateSku } from "./sku";
import { supabase } from "./supabase";
import type { Seller } from "./types";

export type PhotoAsset = {
  uri: string;
  mimeType?: string | null;
};

async function readPhotoBytes(photo: PhotoAsset): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const response = await fetch(photo.uri);
  if (!response.ok) {
    throw new Error("Could not read the selected photo.");
  }
  const blob = await response.blob();
  const contentType = photo.mimeType || blob.type || "image/jpeg";
  const bytes = await blob.arrayBuffer();
  return { bytes, contentType };
}

export async function submitItem(input: {
  seller: Seller;
  name: string;
  color: string;
  size: string;
  price: number;
  photo: PhotoAsset;
}): Promise<string> {
  if (!supabase) {
    throw new Error("Supabase is not configured. Check .env settings.");
  }

  const { seller, photo, name, color, size, price } = input;
  const bucket = supabase.storage.from("item-images");
  const { bytes, contentType } = await readPhotoBytes(photo);
  let sku = generateSku(seller.slug, Crypto.getRandomBytes);

  for (let attempt = 0; attempt <= 3; attempt++) {
    if (attempt > 0) {
      sku = generateSku(seller.slug, Crypto.getRandomBytes);
    }

    const path = `${sku}.jpg`;
    const { error: uploadError } = await bucket.upload(path, bytes, {
      contentType,
      upsert: false,
    });

    if (uploadError) {
      if ("statusCode" in uploadError && String(uploadError.statusCode) === "409") {
        continue;
      }
      throw new Error(`Photo upload failed: ${uploadError.message}`);
    }

    const { data } = bucket.getPublicUrl(path);
    const { error: insertError } = await supabase.from("items").insert({
      sku,
      seller_id: seller.id,
      name,
      color,
      size,
      price,
      image_url: data.publicUrl,
    });

    if (!insertError) {
      return sku;
    }

    if (insertError.code === "23505") {
      continue;
    }

    throw new Error(`Photo uploaded but item could not be saved: ${insertError.message}`);
  }

  throw new Error("Item could not be saved after three SKU retries.");
}

import { useText } from "../mobile/language";
import Image from "next/image";
import { useEffect, useState } from "react";

// Resize before sending to storage and discard camera EXIF data.
export async function cameraJpeg(file: File, collection = false) {
  if (!file.type.startsWith("image/") || file.size > 24 * 1024 * 1024) {
    throw new Error("Choose a photo smaller than 24 MB.");
  }
  const image = new window.Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, collection ? Math.sqrt(5000000 / (image.naturalWidth * image.naturalHeight)) : 1, (collection ? 3600 : 1800) / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot prepare this photo.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", collection ? 0.96 : 0.9));
    if (!blob) throw new Error("Could not resize this photo.");
    return new File([blob], "item.jpg", { type: blob.type });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Preview({ photo, small = false }: { photo: File; small?: boolean }) {
  const t = useText();
  const [url, setUrl] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(photo);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [photo]);
  return url ? <Image unoptimized src={url} width={360} height={240} alt={small ? "" : t("Photo to publish")}
    className={small ? "h-16 w-full object-contain" : "h-56 w-full rounded-xl bg-white object-contain"} /> : null;
}

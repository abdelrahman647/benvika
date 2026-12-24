import sharp from "sharp";
import { separatePieces } from "./pieces";

export async function POST(request: Request) {
  const leonardo = process.env.LEONARDO_API_KEY?.trim();
  const key = leonardo || process.env.REMOVE_BG_API_KEY?.trim();
  if (!key) {
    return Response.json({ error: "Background removal is not configured." }, { status: 501 });
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  const access = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") + "/rest/v1/rpc/is_wekala_staff", {
    method: "POST",
    headers: { authorization, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
    redirect: "error",
  }).catch(() => null);
  if (!access?.ok || await access.json() !== true) {
    return Response.json({ error: "Staff access required." }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = (form as FormData)?.get("file");
  if (!(file instanceof File) || !file.size || !file.type.startsWith("image/")) {
    return Response.json({ error: "An image is required." }, { status: 400 });
  }
  if (file.size > 12 * 1024 * 1024) {
    return Response.json({ error: "Image exceeds 12 MB." }, { status: 413 });
  }

  try {
    const result = leonardo ? await requestLeonardo(file, leonardo) : await requestLegacy(file, key);
    if (!result.ok) {
      const error = [401, 403].includes(result.status) ? "Check the server API key and API access."
        : result.status === 402 ? "Check the background removal API credit balance."
        : result.status === 429 ? "Too many requests. Try again later."
        : "Background removal failed. Try a smaller, clearer photo.";
      return Response.json({ error }, { status: 502 });
    }
    let png: ArrayBuffer;
    if (leonardo) {
      const output = (await result.json()).generateSync?.results?.[0];
      if (output?.contentType !== "image/png" || !output.dataB64) {
        return Response.json({ error: "No cutout returned. Try another photo." }, { status: 422 });
      }
      png = Uint8Array.from(Buffer.from(output.dataB64, "base64")).buffer;
    } else {
      png = await result.arrayBuffer();
    }
    if (form?.get("mode") !== "pieces") {
      const jpeg = await sharp(png, { limitInputPixels: 50000000 })
        .flatten({ background: "white" }).jpeg({ quality: 90 }).toBuffer();
      return new Response(new Uint8Array(jpeg), {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
      });
    }
    const pieces = await separatePieces(png);
    if (!pieces.length) {
      return Response.json({ error: "No reliable count. Spread out one to eight items and try again." }, { status: 422 });
    }
    const output = new FormData();
    for (const piece of pieces) {
      output.append("piece", new Blob([new Uint8Array(piece)], { type: "image/jpeg" }), "piece.jpg");
    }
    return new Response(output, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not process image." }, { status: 502 });
  }
}

// https://docs.leonardo.ai/docs/remove-bg
async function requestLeonardo(file: File, key: string) {
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  return fetch("https://cloud.leonardo.ai/api/rest/v2/generationssync", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      model: "remove-bg", public: false, ephemeral: true, base64: true,
      parameters: {
        size: "auto", type: "product", format: "png",
        guidances: { image_reference: [{ image: { type: "BASE64", data } }] },
      },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
}

function requestLegacy(file: File, key: string) {
  const body = new FormData();
  body.append("image_file", file);
  body.append("format", "png");
  body.append("size", "auto");
  return fetch("https://api.remove.bg/v1.0/removebg", {
    method: "POST", headers: { "X-Api-Key": key }, body,
    redirect: "error", signal: AbortSignal.timeout(20000),
  });
}

import sharp from "sharp";
import { separatePieces } from "./pieces";

export async function POST(request: Request) {
  const key = process.env.REMOVE_BG_API_KEY?.trim();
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
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size || !file.type.startsWith("image/")) {
    return Response.json({ error: "An image is required." }, { status: 400 });
  }
  if (file.size > 12 * 1024 * 1024) {
    return Response.json({ error: "Image exceeds 12 MB." }, { status: 413 });
  }

  const body = new FormData();
  body.append("image_file", file);
  body.append("format", "png");
  body.append("size", "auto");
  try {
    const result = await fetch("https://api.remove.bg/v1.0/removebg", {
      method: "POST",
      headers: { "X-Api-Key": key },
      body,
      signal: AbortSignal.timeout(20000),
    });
    if (!result.ok) throw new Error("Background removal failed");
    const png = await result.arrayBuffer();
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

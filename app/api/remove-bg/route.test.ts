import { afterEach, beforeEach, expect, it, vi } from "vitest";
import sharp from "sharp";
import { POST } from "./route";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("REMOVE_BG_API_KEY", "test-only");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-public");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function request(file?: Blob, authorized = true) {
  const body = new FormData();
  if (file) body.append("file", file, "photo.png");
  return new Request("http://localhost/api/remove-bg", {
    method: "POST", body,
    headers: authorized ? { Authorization: "Bearer test" } : {},
  });
}

it("supports the original-photo fallback without an API key", async () => {
  vi.stubEnv("REMOVE_BG_API_KEY", "");
  expect((await POST(request())).status).toBe(501);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("rejects missing and non-staff sessions before sending a photo", async () => {
  expect((await POST(request(undefined, false))).status).toBe(401);
  fetchMock.mockResolvedValueOnce(Response.json(false));
  expect((await POST(request())).status).toBe(403);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("rejects missing files for staff", async () => {
  fetchMock.mockResolvedValueOnce(Response.json(true));
  expect((await POST(request())).status).toBe(400);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("composites transparent pixels onto white and returns JPEG", async () => {
  const png = await sharp({ create: {
    width: 4, height: 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 },
  }}).png().toBuffer();
  fetchMock.mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(new Response(new Uint8Array(png)));
  const result = await POST(request(new Blob([new Uint8Array(png)], { type: "image/png" })));
  expect(result.headers.get("Content-Type")).toBe("image/jpeg");
  const photo = sharp(await result.arrayBuffer());
  expect((await photo.metadata()).format).toBe("jpeg");
  expect((await photo.raw().toBuffer()).every(channel => channel === 255)).toBe(true);
  expect(fetchMock.mock.calls[1][1].headers).toEqual({ "X-Api-Key": "test-only" });
});

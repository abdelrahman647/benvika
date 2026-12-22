// Shared by the local Next server and the Pages worker. Never import in a client.
export async function provision(request, url, publishable, secret) {
  const reply = status => new Response(null, {status, headers:{"Cache-Control":"no-store"}});
  if (request.method !== "POST") return reply(405);
  const authorization = request.headers.get("authorization") || "";
  if (!/^Bearer [^\s]+$/.test(authorization)) return reply(401);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  if (!secret || !url || !publishable || secret === publishable) return reply(503);
  const input = await request.json().catch(() => null);
  if (!input || typeof input.email !== "string" || typeof input.password !== "string") return reply(400);
  const email = input.email.trim().toLowerCase();
  const {password, kind, seller = null, shop = null} = input;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 ||
      password.length < 12 || new TextEncoder().encode(password).length > 72 ||
      !["shop","staff","admin"].includes(kind) ||
      (seller !== null && (typeof seller !== "string" || !/^[a-f\d-]{36}$/i.test(seller))) ||
      (shop !== null && (typeof shop !== "string" || !shop.trim() || shop.length>80)) ||
      (kind === "shop" ? !!seller === !!shop : !!seller || !!shop)) return reply(400);
  const base = url.replace(/\/$/,"");
  try {
    // Supabase verifies the caller JWT and enforces the role/slot in SQL.
    const reservation = await fetch(base+"/rest/v1/rpc/wekala_reserve", {
      method:"POST", redirect:"error", cache:"no-store",
      headers:{apikey:publishable,Authorization:authorization,"Content-Type":"application/json"},
      body:JSON.stringify({p_email:email,p_kind:kind,p_seller:seller,p_shop:shop}),
    });
    if (!reservation.ok) return reply([401,403,409].includes(reservation.status) ? reservation.status : 503);
    const id = await reservation.json();
    if (typeof id !== "string" || !/^[a-f\d-]{36}$/i.test(id)) return reply(503);
    const headers = new Headers({apikey:secret, "Content-Type":"application/json"});
    if (!secret.startsWith("sb_secret_")) headers.set("Authorization","Bearer "+secret);
    const created = await fetch(base+"/auth/v1/admin/users", {
      method:"POST", redirect:"error", cache:"no-store", headers,
      body:JSON.stringify({id,email,password,email_confirm:true}),
    });
    if (!created.ok) return reply([400,422,409].includes(created.status) ? 409 : 502);
    return reply((await created.json()).id === id ? 201 : 502);
  } catch { return reply(502); }
}

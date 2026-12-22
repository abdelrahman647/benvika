import {afterEach, expect, it, vi} from "vitest";
import {provision} from "./accounts.mjs";

const id="2d396620-7a75-49b2-8e9e-3b350289b254";
const fields={email:"staff@example.invalid",password:"test-password-only",kind:"staff"};
function run(body:object=fields,token="Bearer employee",key="sb_secret_fake"){
  return provision(new Request("https://test.invalid/api/accounts",{method:"POST",
    headers:{"Content-Type":"application/json",Authorization:token},body:JSON.stringify(body)}),
    "https://example.supabase.co","sb_publishable_test",key);
}
afterEach(()=>vi.unstubAllGlobals());
it("fails closed before contacting Auth for missing credentials, owner requests or invalid scope",async()=>{
  const call=vi.fn();
  vi.stubGlobal("fetch",call);
  expect((await run(fields,"")).status).toBe(401);
  expect((await run(fields,"Bearer x","")).status).toBe(503);
  expect((await run({...fields,kind:"owner"})).status).toBe(400);
  expect((await run({...fields,kind:"shop"})).status).toBe(400);
  expect(call).not.toHaveBeenCalled();
});
it("uses the employee token for permission checks and never creates a denied account",async()=>{
  const call=vi.fn().mockResolvedValue(new Response(null,{status:403}));
  vi.stubGlobal("fetch",call);
  expect((await run()).status).toBe(403);
  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0][1].headers.Authorization).toBe("Bearer employee");
  expect(call.mock.calls[0][1].body).not.toContain(fields.password);
});
it("sends only the reserved UUID and login to Auth without leaking the secret or accepting role overrides",async()=>{
  const call=vi.fn().mockResolvedValueOnce(Response.json(id)).mockResolvedValueOnce(Response.json({id}));
  vi.stubGlobal("fetch",call);
  const result=await run({...fields,role:"owner",app_metadata:{admin:true}});
  expect(result.status).toBe(201);
  expect(await result.text()).toBe("");
  const [,options]=call.mock.calls[1];
  expect(options.headers.get("apikey")).toBe("sb_secret_fake");
  expect(JSON.parse(options.body)).toEqual({id,email:fields.email,password:fields.password,email_confirm:true});
});

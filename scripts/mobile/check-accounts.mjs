// Release preflight reads only public settings. Do not send any server keys.
export async function checkAccounts(url, key) {
  const request = async path => {
    const response = await fetch(url.replace(/\/$/,"")+path, {
      headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(15000)
    });
    return response.ok ? response.json() : null;
  };
  if ((await request("/auth/v1/settings"))?.disable_signup !== true)
    throw Error("Stop. In Supabase Authentication disable Allow new users to sign up, save and retry.");
  if (await request("/rest/v1/rpc/wekala_accounts_ready") !== true)
    throw Error("Stop. Verify that the account migration has succeeded and the owner is set.");
}

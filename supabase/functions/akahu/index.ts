// Supabase Edge Function: akahu
//
// Read-only bank link through an Akahu personal app (free, your own accounts only).
// The two Akahu tokens are typed into Brewpoint (Cashflow → Settings) by the owner and
// stored in bank_links, which has RLS on and no policies: only this function reads them,
// and they are never sent back to the browser.
//
// Actions (owner only):
//   - "status"      → { connected, connectedAt }
//   - "connect"     → { appToken, userToken }: checks them against Akahu, then saves them
//   - "disconnect"  → removes the saved tokens
//   - "accounts"    → live balances: [{ id, name, bank, type, balance, available, updatedAt }]
//   - "transactions"→ { days } (default 60, max 365): settled transactions, newest first

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const AKAHU = "https://api.akahu.io/v1";

async function akahu(path: string, appToken: string, userToken: string) {
  const res = await fetch(`${AKAHU}${path}`, {
    headers: { "X-Akahu-Id": appToken, Authorization: `Bearer ${userToken}`, Accept: "application/json" },
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || data?.success === false) {
    const msg = data?.message || `Akahu said ${res.status}`;
    return { error: res.status === 401 || res.status === 403 ? "Akahu didn't accept those tokens. Check both and try again." : msg };
  }
  return { data };
}

const shapeAccount = (a: any) => ({
  id: a._id,
  name: a.name,
  bank: a.connection?.name || "",
  type: a.type,
  formatted: a.formatted_account || "",
  balance: Number(a.balance?.current ?? 0),
  available: a.balance?.available == null ? null : Number(a.balance.available),
  updatedAt: a.refreshed?.balance || a.balance?.updated_at || null,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json();
    const { action } = body || {};
    if (!action) return json({ error: "Missing action" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Not signed in" }, 401);
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) return json({ error: "Not signed in" }, 401);
    const { data: profile } = await supabase.from("profiles").select("company_id, role").eq("id", userData.user.id).maybeSingle();
    if (!profile?.company_id) return json({ error: "No company found for this user" }, 400);
    if (profile.role !== "owner") return json({ error: "Only the owner can see the bank link" }, 403);
    const companyId = profile.company_id;

    if (action === "connect") {
      const appToken = String(body.appToken || "").trim();
      const userToken = String(body.userToken || "").trim();
      if (!/^app_token_/.test(appToken)) return json({ error: "The App token should start with app_token_" }, 400);
      if (!/^user_token_/.test(userToken)) return json({ error: "The User token should start with user_token_" }, 400);
      const check = await akahu("/accounts", appToken, userToken);
      if (check.error) return json({ error: check.error }, 400);
      const { error } = await supabase.from("bank_links").upsert({
        company_id: companyId, provider: "akahu", app_token: appToken, user_token: userToken,
        connected_by: userData.user.id, connected_at: new Date().toISOString(),
      });
      if (error) return json({ error: "Couldn't save the bank link" }, 500);
      return json({ connected: true, accounts: (check.data?.items || []).map(shapeAccount) });
    }

    const { data: link } = await supabase.from("bank_links").select("app_token, user_token, connected_at").eq("company_id", companyId).maybeSingle();

    if (action === "status") return json({ connected: !!link, connectedAt: link?.connected_at || null });

    if (action === "disconnect") {
      await supabase.from("bank_links").delete().eq("company_id", companyId);
      return json({ connected: false });
    }

    if (!link) return json({ error: "Bank not linked" }, 400);

    if (action === "accounts") {
      const r = await akahu("/accounts", link.app_token, link.user_token);
      if (r.error) return json({ error: r.error }, 400);
      return json({ accounts: (r.data?.items || []).map(shapeAccount), fetchedAt: new Date().toISOString() });
    }

    if (action === "transactions") {
      const days = Math.min(365, Math.max(1, Number(body.days) || 60));
      const start = new Date(Date.now() - days * 86400000).toISOString();
      const items: any[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 20; page += 1) {
        const q = `/transactions?start=${encodeURIComponent(start)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        const r = await akahu(q, link.app_token, link.user_token);
        if (r.error) return json({ error: r.error }, 400);
        items.push(...(r.data?.items || []));
        cursor = r.data?.cursor?.next || null;
        if (!cursor) break;
      }
      return json({
        transactions: items.map((t) => ({
          id: t._id, account: t._account, date: t.date, amount: Number(t.amount),
          description: t.description, merchant: t.merchant?.name || null, category: t.category?.name || null, type: t.type,
        })),
      });
    }

    return json({ error: `Unknown action ${action}` }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

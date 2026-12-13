// Supabase Edge Function: bank-audit
//
// Read-only comparison of the real bank (Akahu) with Xero, for working out why the two
// balances differ. The owner starts it from Cashflow → Settings → "Compare bank with Xero".
// The raw result is saved in bank_audit_runs (RLS on, no policies) for review.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function akahu(path: string, app: string, user: string) {
  const r = await fetch(`https://api.akahu.io/v1${path}`, { headers: { "X-Akahu-Id": app, Authorization: `Bearer ${user}` } });
  const d = await r.json().catch(() => null);
  return r.ok ? d : { error: d?.message || r.status };
}

async function xeroToken(sb: any, companyId: string) {
  const { data: c } = await sb.from("xero_connections").select("*").eq("company_id", companyId).maybeSingle();
  if (!c) return { error: "no xero" };
  if (Date.now() < new Date(c.token_expires_at).getTime() - 60000) return { at: c.access_token, tenant: c.tenant_id };
  const basic = btoa(`${(Deno.env.get("XERO_CLIENT_ID") || "").trim()}:${(Deno.env.get("XERO_CLIENT_SECRET") || "").trim()}`);
  const r = await fetch("https://identity.xero.com/connect/token", {
    method: "POST", headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh_token }),
  });
  const t = await r.json();
  if (!r.ok) return { error: "xero refresh failed" };
  await sb.from("xero_connections").update({ access_token: t.access_token, refresh_token: t.refresh_token, token_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString() }).eq("company_id", companyId);
  return { at: t.access_token, tenant: c.tenant_id };
}

async function xero(path: string, at: string, tenant: string) {
  const r = await fetch(`https://api.xero.com/api.xro/2.0/${path}`, { headers: { Authorization: `Bearer ${at}`, "Xero-tenant-id": tenant, Accept: "application/json" } });
  const txt = await r.text();
  try { return r.ok ? JSON.parse(txt) : { error: r.status, detail: txt.slice(0, 300) }; } catch { return { error: r.status, detail: txt.slice(0, 300) }; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "Not signed in" }, 401);
    const { data: profile } = await sb.from("profiles").select("company_id, role").eq("id", u.user.id).maybeSingle();
    if (!profile?.company_id || profile.role !== "owner") return json({ error: "Only the owner can run this" }, 403);
    const companyId = profile.company_id;
    const { data: runRow } = await sb.from("bank_audit_runs").insert({ company_id: companyId, nonce: "app", used_at: new Date().toISOString() }).select("id").single();
    const run = runRow.id;
    const out: any = { at: new Date().toISOString() };

    // Bank (Akahu)
    const { data: link } = await sb.from("bank_links").select("*").eq("company_id", companyId).maybeSingle();
    if (link) {
      const acc = await akahu("/accounts", link.app_token, link.user_token);
      out.bankAccounts = (acc.items || []).map((a: any) => ({ id: a._id, name: a.name, bank: a.connection?.name, type: a.type, formatted: a.formatted_account, balance: a.balance?.current, available: a.balance?.available }));
      const start = new Date(Date.now() - 2 * 366 * 86400000).toISOString();
      const tx: any[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 60; i++) {
        const d = await akahu(`/transactions?start=${encodeURIComponent(start)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, link.app_token, link.user_token);
        if (d.error) { out.bankTxError = d.error; break; }
        tx.push(...(d.items || []));
        cursor = d.cursor?.next || null;
        if (!cursor) break;
      }
      out.bankTx = tx.map((t) => ({ a: t._account, d: String(t.date).slice(0, 10), amt: Number(t.amount), desc: t.description, m: t.merchant?.name || null, bal: t.balance ?? null, type: t.type }));
    }

    // Xero
    const x = await xeroToken(sb, companyId);
    if (x.error) out.xeroError = x.error;
    else {
      const { at, tenant } = x as any;
      const accts = await xero("Accounts?where=Type%3D%3D%22BANK%22", at, tenant);
      out.xeroBankAccounts = accts.error ? accts : (accts.Accounts || []).map((a: any) => ({ id: a.AccountID, code: a.Code, name: a.Name, num: a.BankAccountNumber, status: a.Status }));
      const today = new Date().toISOString().slice(0, 10);
      const bs = await xero(`Reports/BalanceSheet?date=${today}&periods=11&timeframe=MONTH`, at, tenant);
      out.xeroBalanceSheet = bs.error ? bs : bs.Reports?.[0];
      const bs2 = await xero(`Reports/BalanceSheet?date=${new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)}&periods=11&timeframe=MONTH`, at, tenant);
      out.xeroBalanceSheetPrev = bs2.error ? bs2 : bs2.Reports?.[0];
      // These may be outside the granted scopes; record what happens.
      const since = "where=" + encodeURIComponent("Date>=DateTime(2024,12,01)");
      const bt = await xero(`BankTransactions?${since}&page=1`, at, tenant);
      out.xeroBankTxProbe = bt.error ? bt : { count: (bt.BankTransactions || []).length };
      if (!bt.error) {
        const all: any[] = [];
        for (let p = 1; p <= 80; p++) {
          const r = p === 1 ? bt : await xero(`BankTransactions?${since}&page=${p}`, at, tenant);
          const items = r.BankTransactions || [];
          all.push(...items.map((b: any) => ({ id: b.BankTransactionID, type: b.Type, acct: b.BankAccount?.Name, d: b.DateString?.slice(0, 10), total: b.Total, rec: b.IsReconciled, status: b.Status, contact: b.Contact?.Name, ref: b.Reference, lines: (b.LineItems || []).map((l: any) => ({ code: l.AccountCode, amt: l.LineAmount, desc: (l.Description || "").slice(0, 80) })) })));
          if (items.length < 100) break;
        }
        out.xeroBankTx = all;
      }
      const acctMap = await xero("Accounts", at, tenant);
      out.xeroAccounts = acctMap.error ? acctMap : (acctMap.Accounts || []).map((a: any) => ({ code: a.Code, name: a.Name, type: a.Type }));
      const pay = await xero(`Payments?${since}&page=1`, at, tenant);
      out.xeroPaymentsProbe = pay.error ? pay : { count: (pay.Payments || []).length };
      if (!pay.error) {
        const all: any[] = [];
        for (let p = 1; p <= 80; p++) {
          const r = p === 1 ? pay : await xero(`Payments?${since}&page=${p}`, at, tenant);
          const items = r.Payments || [];
          all.push(...items.map((b: any) => ({ id: b.PaymentID, type: b.PaymentType, acct: b.Account?.Code, acctId: b.Account?.AccountID, d: b.Date ? new Date(Number(String(b.Date).match(/\d+/)?.[0])).toISOString().slice(0, 10) : null, amt: b.Amount, rec: b.IsReconciled, status: b.Status, inv: b.Invoice?.InvoiceNumber, contact: b.Invoice?.Contact?.Name })));
          if (items.length < 100) break;
        }
        out.xeroPayments = all;
      }
      const tr = await xero(`BankTransfers?${since}`, at, tenant);
      out.xeroTransfers = tr.error ? tr : (tr.BankTransfers || []).map((b: any) => ({ from: b.FromBankAccount?.Name, to: b.ToBankAccount?.Name, amt: b.Amount, d: b.DateString?.slice(0, 10) }));
      const summ = await xero(`Reports/BankSummary?fromDate=2024-12-01&toDate=${today}`, at, tenant);
      out.xeroBankSummary = summ.error ? summ : summ.Reports?.[0];
    }
    await sb.from("bank_audit_runs").update({ result: out }).eq("id", run);
    return json({ ok: true, bankTx: out.bankTx?.length, xeroBankTx: out.xeroBankTx?.length, xeroPayments: out.xeroPayments?.length });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

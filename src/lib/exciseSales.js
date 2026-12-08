// Litres sold per month from Xero, for the excise self-audit.
//
// Takes the sales invoices and customer credit notes Xero returns (the
// xero-api "listSales" action) and the Xero item → beer mapping
// (xero_sales_item_map), and works out litres sold each month: invoices add,
// credit notes take away. Only approved (AUTHORISED) and PAID documents count;
// drafts haven't been sold yet and voided/deleted ones never were. Item codes
// that aren't linked to a beer are kept separately so they're never silently
// dropped, and codes marked "ignore" (merch, deposits, freight) are skipped.

import { CONTAINERS } from "./production";

const SOLD = new Set(["AUTHORISED", "PAID"]);
const volumeOf = (containerKey) => (CONTAINERS.find((c) => c.key === containerKey) || {}).volumeL || 0;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function salesLitresByMonth(docs, itemMap) {
  const map = {};
  (itemMap || []).forEach((m) => { if (m.xero_item_code) map[String(m.xero_item_code).trim().toUpperCase()] = m; });
  const months = {};
  const month = (p) => (months[p] || (months[p] = { period: p, litres: 0, byProduct: {}, unmapped: {}, invoices: new Set(), credits: new Set() }));

  (docs || []).forEach((doc) => {
    if (!SOLD.has(doc.status) || !doc.date) return;
    const p = String(doc.date).slice(0, 7);
    const sign = doc.docType === "credit" ? -1 : 1;
    const m = month(p);
    let counted = false;
    (doc.lines || []).forEach((l) => {
      const code = String(l.itemCode || "").trim().toUpperCase();
      if (!code) return;
      const qty = Number(l.qty) || 0;
      const row = map[code];
      if (row && row.ignore) return;
      if (!row || !row.container_key) {
        m.unmapped[code] = r3((m.unmapped[code] || 0) + sign * qty);
        counted = true;
        return;
      }
      const litres = sign * qty * (Number(row.units_per_xero_unit) || 1) * volumeOf(row.container_key);
      m.litres += litres;
      const name = row.beer_name || code;
      m.byProduct[name] = r3((m.byProduct[name] || 0) + litres);
      counted = true;
    });
    if (counted) (sign > 0 ? m.invoices : m.credits).add(doc.docId);
  });

  return Object.values(months)
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((m) => ({
      period: m.period,
      litres: r3(m.litres),
      byProduct: m.byProduct,
      unmapped: Object.fromEntries(Object.entries(m.unmapped).filter(([, q]) => q !== 0)),
      invoiceCount: m.invoices.size,
      creditCount: m.credits.size,
    }));
}

export const rowToSalesMonth = (r) => ({
  period: r.period,
  litres: Number(r.litres) || 0,
  byProduct: r.by_product || {},
  unmapped: r.unmapped || {},
  invoiceCount: r.invoice_count || 0,
  creditCount: r.credit_count || 0,
  refreshedAt: r.refreshed_at,
});

export const salesMonthToRow = (companyId, m) => ({
  company_id: companyId,
  period: m.period,
  litres: m.litres,
  by_product: m.byProduct,
  unmapped: m.unmapped,
  invoice_count: m.invoiceCount,
  credit_count: m.creditCount,
  refreshed_at: new Date().toISOString(),
});

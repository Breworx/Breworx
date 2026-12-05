// What Double Cone recharges the cider company each month. The partner
// supplies the juice; Double Cone supplies everything else at cost (no
// margin): ingredients and additions other than juice and water, cans,
// lids and cartons (not labels), keg hire per keg filled, excise and the
// alcohol levy on what was packaged, plus freight entered per month.
//
// Month rule, so nothing is billed twice: a batch's ingredients and
// additions go on the month of its FIRST packaging run; cans, kegs and
// excise go on the month of each packaging run.
//
// Settings live in costing_settings.data.ciderRecharge:
//   { kegHire: 30, excluded: [batchId], prices: { normName: { price, unit } },
//     freight: { "YYYY-MM": amount }, contact: { id, name }, sent: { "YYYY-MM": { invoiceId, at, total } } }

import { CONTAINERS, CANS_PER_CASE, packagingEvents, normItemName, unitFactor } from "./production";
import { exciseRowsForBatches } from "./excise";
import { consumablePriceOn } from "./batchCost";

export const CIDER_TYPE = "Cider/Perry";
export const DEFAULT_KEG_HIRE = 30;

const n = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
export const monthOf = (date) => String(date || "").slice(0, 7);

export function rechargeSettings(costing) {
  const r = (costing && costing.ciderRecharge) || {};
  return {
    kegHire: n(r.kegHire) ?? DEFAULT_KEG_HIRE,
    excluded: r.excluded || [],
    prices: r.prices || {},
    freight: r.freight || {},
    contact: r.contact || null,
    sent: r.sent || {},
  };
}

// Units: the app mostly uses g/kg/L/mL, but stock sometimes says "l".
const normUnit = (u) => {
  const s = String(u || "").trim();
  if (/^l$/i.test(s) || /^litres?$/i.test(s)) return "L";
  if (/^ml$/i.test(s)) return "mL";
  if (/^kg$/i.test(s)) return "kg";
  if (/^g$/i.test(s) || /^grams?$/i.test(s)) return "g";
  return s;
};
const factor = (from, to) => unitFactor(normUnit(from), normUnit(to));

// Juice comes from the partner; water costs nothing. Neither is recharged.
export function isJuiceOrWater(name, item) {
  if (item && (item.category === "Juice" || n(item.juiceSg) != null)) return true;
  const s = normItemName(name);
  if (/\bwater\b/.test(s)) return true;
  if (/\b(lemon|lime)\b/.test(s)) return false;
  return /\bjuice\b/.test(s) || /\b(apple|pear)s?\b/.test(s);
}

const tokens = (s) => normItemName(s).replace(/\(.*?\)/g, (m) => ` ${m.slice(1, -1)} `).split(/[^a-z0-9%]+/).filter((t) => t.length > 2 && !/^\d+(g|kg|ml|l)?$/.test(t));

// Finds the stock item a recipe/addition line means. Exact name first, then
// the item whose words best overlap ("Voss yeast" → "Yeast Voss 500g",
// "Table sugar" → "Sugar"), only when one set of words contains the other.
export function matchStockItem(name, inventory) {
  const items = inventory || [];
  const exact = items.find((it) => normItemName(it.name) === normItemName(name));
  if (exact) return exact;
  const a = new Set(tokens(name));
  if (!a.size) return null;
  let best = null, bestScore = 0;
  items.forEach((it) => {
    const b = new Set(tokens(it.name));
    if (!b.size) return;
    const shared = [...a].filter((t) => b.has(t)).length;
    if (!shared) return;
    const contained = shared === a.size || shared === b.size;
    if (!contained) return;
    const score = shared / (a.size + b.size - shared);
    if (score > bestScore) { best = it; bestScore = score; }
  });
  return best;
}

// Latest priced lot on or before the date (else the earliest priced one).
function stockPriceOn(item, date) {
  if (!item) return null;
  const lots = (item.lots || []).filter((l) => Number(l.unitCost) > 0).sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")));
  if (!lots.length) return null;
  const before = lots.filter((l) => !date || String(l.date || "") <= String(date));
  return Number((before.length ? before[before.length - 1] : lots[0]).unitCost);
}

// One ingredient/addition line priced in its own unit. A saved price (set on
// the recharge page) wins over stock, since stock prices can be missing or $0.
function priceLine(line, inventory, prices, date) {
  const item = matchStockItem(line.name, inventory);
  if (isJuiceOrWater(line.name, item)) return null;
  const qty = n(line.qty) || 0;
  if (qty <= 0) return null;
  const key = normItemName(item ? item.name : line.name);
  const saved = prices[key];
  let unitPrice = null, source = null;
  if (saved && n(saved.price) != null) {
    const f = factor(line.unit, saved.unit || line.unit);
    if (f != null) { unitPrice = Number(saved.price) * f; source = "saved"; }
  }
  if (unitPrice == null && item) {
    const p = stockPriceOn(item, date);
    const f = factor(line.unit, item.unit);
    if (p != null && f != null) { unitPrice = p * f; source = "stock"; }
  }
  return {
    kind: "ingredient",
    key,
    name: item ? item.name : line.name,
    lineName: line.name,
    qty,
    unit: line.unit,
    stockUnit: item ? normUnit(item.unit) : normUnit(line.unit),
    unitPrice,
    amount: unitPrice != null ? round2(qty * unitPrice) : 0,
    source,
    missing: unitPrice == null,
  };
}

// Everything one batch adds to the recharge, split by month.
export function batchRecharge(batch, { inventory, consumables, settings, abvMethod }) {
  const events = packagingEvents(batch).filter((e) => e && e.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!events.length) return { batch, months: {}, firstMonth: null };
  const firstDate = events[0].date;
  const firstMonth = monthOf(firstDate);
  const months = {};
  const bucket = (m) => (months[m] || (months[m] = { lines: [], missing: [] }));

  // Ingredients from brew day plus additions logged since (stabilisers,
  // pectinase…). Back-sweetening is juice, so it's left out.
  const lines = [...(batch.ingredients || []), ...(batch.batchAdditions || [])]
    .map((l) => priceLine(l, inventory, settings.prices, l.date || batch.startDate || firstDate))
    .filter(Boolean);
  // Same item on more than one line: one line on the invoice.
  const merged = {};
  lines.forEach((l) => {
    const k = `${l.key}|${normUnit(l.unit)}`;
    if (!merged[k]) merged[k] = { ...l };
    else { merged[k].qty = round2(merged[k].qty + l.qty); merged[k].amount = round2(merged[k].amount + l.amount); merged[k].missing = merged[k].missing || l.missing; }
  });
  Object.values(merged).forEach((l) => {
    bucket(firstMonth).lines.push(l);
    if (l.missing) bucket(firstMonth).missing.push(l.name);
  });

  // Cans: can + lid + a 24th of a carton each, at the price on the run date.
  const byCat = (cat) => (consumables || []).filter((c) => c.category === cat).sort((x, y) => String(y.created_at || "").localeCompare(String(x.created_at || "")))[0] || null;
  const can = byCat("Can"), lid = byCat("Lid"), carton = byCat("Box");
  events.forEach((e) => {
    const m = monthOf(e.date);
    const cans = Number(e.cans330) || 0;
    if (cans > 0) {
      const parts = [["Cans", "330ml cans", can, cans], ["Lids", "Can lids", lid, cans], ["Cartons", "24-pack cartons", carton, Math.ceil(cans / CANS_PER_CASE)]];
      parts.forEach(([label, name, item, qty]) => {
        const each = consumablePriceOn(item, e.date);
        if (each == null) bucket(m).missing.push(label.toLowerCase());
        bucket(m).lines.push({ kind: "packaging", key: label, name, qty, unit: "ea", unitPrice: each, amount: each != null ? round2(qty * each) : 0, date: e.date, missing: each == null });
      });
    }
    const kegs = CONTAINERS.filter((c) => c.key !== "cans330").reduce((s, c) => s + (Number(e[c.key]) || 0), 0);
    if (kegs > 0) {
      bucket(m).lines.push({ kind: "keg", key: "kegHire", name: "Keg hire", qty: kegs, unit: "keg", unitPrice: settings.kegHire, amount: round2(kegs * settings.kegHire), date: e.date });
    }
  });

  // Excise and levy on each run, the same figures as the excise return.
  exciseRowsForBatches([batch], abvMethod || "measured").forEach((r) => {
    const m = monthOf(r.date);
    if (r.duty > 0) bucket(m).lines.push({ kind: "excise", key: "excise", name: "Excise", abv: r.abv, volumeL: r.volumeL, qty: 1, unit: "", unitPrice: round2(r.duty), amount: round2(r.duty), date: r.date });
    if (r.levy > 0) bucket(m).lines.push({ kind: "levy", key: "levy", name: "Alcohol levy", volumeL: r.volumeL, qty: 1, unit: "", unitPrice: round2(r.levy), amount: round2(r.levy), date: r.date });
  });
  // One line per kind per month (all keg fills together, all excise
  // together), so the invoice stays short.
  Object.values(months).forEach((b) => {
    const out = [], byKey = {};
    b.lines.forEach((l) => {
      if (l.kind === "ingredient") { out.push(l); return; }
      const k = l.kind === "excise" ? `excise|${l.abv}` : l.kind === "levy" ? "levy" : `${l.kind}|${l.key}|${l.unitPrice}`;
      const cur = byKey[k];
      if (!cur) { byKey[k] = { ...l }; out.push(byKey[k]); return; }
      cur.amount = round2(cur.amount + l.amount);
      if (l.kind === "excise" || l.kind === "levy") { cur.volumeL += l.volumeL; cur.unitPrice = cur.amount; }
      else cur.qty += l.qty;
      if (l.date && (!cur.lastDate || l.date > cur.lastDate)) cur.lastDate = l.date;
    });
    out.forEach((l) => {
      if (l.kind === "excise") l.name = `Excise ${l.volumeL.toFixed(1)} L @ ${l.abv.toFixed(1)}%`;
      if (l.kind === "levy") l.name = `Alcohol levy ${l.volumeL.toFixed(1)} L`;
      if (l.lastDate && l.lastDate !== l.date) l.date = `${l.date} – ${l.lastDate}`;
    });
    b.lines = out;
  });
  const hasVolume = events.some((e) => CONTAINERS.some((c) => (Number(e[c.key]) || 0) > 0));
  const hasExcise = Object.values(months).some((b) => b.lines.some((l) => l.kind === "excise"));
  if (hasVolume && !hasExcise) bucket(firstMonth).missing.push("excise (needs a label ABV or gravity readings)");

  return { batch, months, firstMonth };
}

// The month's invoice: every recharged cider batch with lines in that month.
export function monthRecharge(month, { batches, inventory, consumables, costing, abvMethod }) {
  const settings = rechargeSettings(costing);
  const ciders = (batches || []).filter((b) => b.productType === CIDER_TYPE && !b.mergedIntoBatchId);
  const rows = ciders
    .filter((b) => !settings.excluded.includes(b.id))
    .map((b) => batchRecharge(b, { inventory, consumables, settings, abvMethod }))
    .filter((r) => r.months[month] && r.months[month].lines.length)
    .map((r) => {
      const { lines, missing } = r.months[month];
      return { batch: r.batch, lines, missing: [...new Set(missing)], total: round2(lines.reduce((s, l) => s + l.amount, 0)) };
    });
  const freight = n(settings.freight[month]) || 0;
  const subtotal = round2(rows.reduce((s, r) => s + r.total, 0));
  return { month, settings, rows, freight, total: round2(subtotal + freight), subtotal, excludedBatches: ciders.filter((b) => settings.excluded.includes(b.id)) };
}

// Months that have something to recharge, newest first.
export function rechargeMonths(batches) {
  const set = new Set();
  (batches || []).filter((b) => b.productType === CIDER_TYPE && !b.mergedIntoBatchId).forEach((b) => packagingEvents(b).forEach((e) => e && e.date && set.add(monthOf(e.date))));
  return [...set].sort().reverse();
}

// Xero line items: one per batch section, keeping the itemised detail in the
// descriptions so the invoice reads like the page.
export function xeroLinesFor(inv) {
  const out = [];
  inv.rows.forEach((r) => {
    const label = `${r.batch.name}${r.batch.number ? ` #${r.batch.number}` : ""}`;
    r.lines.forEach((l) => {
      if (!l.amount) return;
      const qtyText = l.kind === "ingredient" ? ` (${l.qty} ${l.unit})` : "";
      if (l.kind === "excise" || l.kind === "levy") out.push({ description: `${label}: ${l.name}`, quantity: 1, unitAmount: l.amount });
      else out.push({ description: `${label}: ${l.name}${qtyText}`, quantity: l.kind === "ingredient" ? 1 : l.qty, unitAmount: l.kind === "ingredient" ? l.amount : round4(l.unitPrice) });
    });
  });
  if (inv.freight > 0) out.push({ description: "Freight / delivery", quantity: 1, unitAmount: inv.freight });
  return out;
}

// ─── Juice producer (orchard → press → pasteurise → fill → dispatch) ──────────
// A company whose business_type is "juice" sees these screens instead of the
// brewery ones. Fruit comes in as intakes (F codes), gets pressed into juice
// lots (J codes), each lot is heat-treated and hot-filled, then dispatched.
// Every lot keeps the intakes it was pressed from, so a recall traces both
// ways: fruit → lots → who got it, and lot → fruit → orchard block.

// MPI's Food Notice for national programme businesses gives 75°C for 15
// seconds (or an equivalent time/temperature) for pasteurised juice. These
// are only defaults: the business sets its own limits in Juicing settings.
// A pack is one bottle, bag or bulk unit she sells juice in. Costs are for
// one empty pack, ex GST, split so she can see where the money goes.
export const PACK_KINDS = [["bottle", "Bottle"], ["bag", "Bag / bag-in-box"], ["bulk", "Bulk (per litre)"]];
export const PACK_COST_PARTS = {
  bottle: [["container", "Bottle"], ["closure", "Cap / lid"], ["label", "Label"], ["other", "Other (sleeve, carton share…)"]],
  bag: [["container", "Bag / box"], ["closure", "Tap"], ["label", "Label"], ["other", "Other"]],
  bulk: [["container", "Container / IBC hire (per L)"], ["other", "Other (per L)"]],
};
export const packCostTotal = (pack) => Object.values(pack?.costs || {}).reduce((a, v) => a + (Number(v) || 0), 0);

export const DEFAULT_PACKS = [
  { id: "p1", name: "1L bottle", kind: "bottle", sizeL: 1, costs: {} },
  { id: "p2", name: "3L bag", kind: "bag", sizeL: 3, costs: {} },
  { id: "p3", name: "5L bag", kind: "bag", sizeL: 5, costs: {} },
  { id: "p4", name: "Bulk (L)", kind: "bulk", sizeL: 1, costs: {} },
];

// MPI's Food Notice for national programme businesses gives 75°C for 15
// seconds (or an equivalent time/temperature) for pasteurised juice. These
// are only defaults: the business sets its own limits in Juicing settings.
export const DEFAULT_JUICE_SETTINGS = {
  pasteuriseTempC: 75,
  pasteuriseHoldSecs: 15,
  hotFillMinC: 75,
  packs: DEFAULT_PACKS,
  // Default selling price per pack, by channel then pack name, ex GST.
  prices: {},
  // Empty packaging on hand: [{ id, name, onHand, lowAt }].
  stockItems: [],
  // Regular customers: [{ id, name, channel, prices: { packName: price } }].
  customers: [],
};

const sizeFromName = (name) => {
  const m = String(name || "").match(/([\d.]+)\s*(ml|l)\b/i);
  return m ? Number(m[1]) / (m[2].toLowerCase() === "ml" ? 1000 : 1) : 1;
};

// Settings with derived `formats` (pack names) and `packCosts` (name → cost
// of one empty pack). Older settings that only had formats/packCosts are
// turned into packs.
export const juiceSettings = (raw) => {
  const s = { ...DEFAULT_JUICE_SETTINGS, ...(raw || {}) };
  let packs = Array.isArray(raw?.packs) && raw.packs.length ? raw.packs : null;
  if (!packs && Array.isArray(raw?.formats) && raw.formats.length) {
    packs = raw.formats.map((name, i) => ({
      id: `legacy${i}`, name, kind: /bulk/i.test(name) ? "bulk" : /bag/i.test(name) ? "bag" : "bottle", sizeL: sizeFromName(name),
      costs: raw.packCosts?.[name] != null ? { container: raw.packCosts[name] } : {},
    }));
  }
  packs = packs || DEFAULT_PACKS;
  return {
    ...s,
    packs,
    formats: packs.map((p) => p.name),
    packCosts: Object.fromEntries(packs.map((p) => [p.name, packCostTotal(p)])),
  };
};
export const packFor = (settings, name) => juiceSettings(settings).packs.find((p) => p.name === name) || null;
export const isBulk = (settings, name) => (packFor(settings, name)?.kind || (/bulk/i.test(name || "") ? "bulk" : "")) === "bulk";

export const DISPATCH_CHANNELS = [
  ["cider", "Bulk to cider"],
  ["wholesale", "Wholesale"],
  ["market", "Market / direct"],
  ["other", "Other"],
];
export const channelLabel = (k) => (DISPATCH_CHANNELS.find(([c]) => c === k) || [k, k || "—"])[1];

const yymmdd = (date) => String(date || "").slice(2, 10).replace(/-/g, "");

// F261209-1, F261209-2 … / J261209-1 … numbered per day.
export function nextCode(prefix, date, existing) {
  const stem = `${prefix}${yymmdd(date)}-`;
  let n = 1;
  existing.forEach((c) => {
    if (typeof c === "string" && c.startsWith(stem)) {
      const k = parseInt(c.slice(stem.length), 10);
      if (Number.isFinite(k) && k >= n) n = k + 1;
    }
  });
  return `${stem}${n}`;
}

const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// A pasteurisation reading passes when it meets both the temperature and
// the hold time limits.
export function pasteurisePass(entry, settings) {
  const s = juiceSettings(settings);
  const t = num(entry?.tempC);
  const h = num(entry?.holdSecs);
  if (t == null || h == null) return null;
  return t >= s.pasteuriseTempC && h >= s.pasteuriseHoldSecs;
}

export function fillPass(fill, settings) {
  const s = juiceSettings(settings);
  const t = num(fill?.fillTempC);
  if (t == null) return null;
  return t >= s.hotFillMinC;
}

export function fillLitres(fill) {
  const count = num(fill?.count) || 0;
  const each = num(fill?.litresEach);
  if (each != null) return count * each;
  const m = String(fill?.format || "").match(/([\d.]+)\s*(ml|l)\b/i);
  if (!m) return count; // "Bulk (L)": count is litres
  const v = Number(m[1]);
  return count * (m[2].toLowerCase() === "ml" ? v / 1000 : v);
}

// Where a lot stands: pressed → pasteurised → filled → dispatched.
export function lotSummary(lot, settings) {
  const past = lot?.pasteurisation || [];
  const fills = lot?.fills || [];
  const sent = lot?.dispatches || [];
  const pastOk = past.length > 0 && past.every((p) => pasteurisePass(p, settings) !== false);
  const pastFail = past.some((p) => pasteurisePass(p, settings) === false && !p.correctiveAction);
  const fillFail = fills.some((f) => fillPass(f, settings) === false && !f.correctiveAction);
  const filledL = fills.reduce((a, f) => a + fillLitres(f), 0);
  const sentL = sent.reduce((a, d) => a + (dispatchLitres(d) || 0), 0);
  let stage = "Pressed";
  if (past.length) stage = "Pasteurised";
  if (fills.length) stage = "Filled";
  if (sent.length) stage = "Dispatched";
  if (lot?.status === "closed") stage = "Closed";
  return { stage, pastOk, needsAction: pastFail || fillFail, filledL, sentL, onHandL: Math.max(0, filledL - sentL) };
}

// Fruit intake → every lot that used it, and every dispatch of those lots.
export function traceIntake(intakeId, lots) {
  const used = lots.filter((l) => (l.intakes || []).some((i) => i.id === intakeId));
  return used.map((l) => ({ lot: l, dispatches: l.dispatches || [] }));
}

export function intakeUse(intakeId, lots) {
  return lots.filter((l) => (l.intakes || []).some((i) => i.id === intakeId)).map((l) => l.lotNumber);
}

// ─── Money ──────────────────────────────────────────────────────────────────
export const money = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : `$${Number(v).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

// An intake's cost is shared equally between the lots it was pressed into.
export function lotFruitCost(lot, intakes, lots) {
  return (lot.intakes || []).reduce((a, ref) => {
    const intake = intakes.find((i) => i.id === ref.id);
    const cost = num(intake?.cost);
    if (!cost) return a;
    const shares = lots.filter((l) => (l.intakes || []).some((i) => i.id === ref.id)).length || 1;
    return a + cost / shares;
  }, 0);
}

export function lotPackCost(lot, settings) {
  const s = juiceSettings(settings);
  return (lot.fills || []).reduce((a, f) => a + (num(f.count) || 0) * (num(s.packCosts?.[f.format]) || 0), 0);
}

export const dispatchLitres = (d) => (num(d.litres) != null && d.format == null ? num(d.litres) : fillLitres({ format: d.format, count: d.count, litresEach: d.litresEach }));
export const dispatchValue = (d) => (num(d.count) || 0) * (num(d.priceEach) || 0);
export const defaultPrice = (settings, channel, format) => num(juiceSettings(settings).prices?.[channel]?.[format]);

export function lotMoney(lot, intakes, lots, settings) {
  const fruit = lotFruitCost(lot, intakes, lots);
  const packs = lotPackCost(lot, settings);
  const other = num(lot.otherCosts) || 0;
  const cost = fruit + packs + other;
  const litres = num(lot.litres) || 0;
  const revenue = (lot.dispatches || []).reduce((a, d) => a + dispatchValue(d), 0);
  const sum = lotSummary(lot, settings);
  // Cost of what's gone out, at this lot's cost per litre.
  const costPerL = litres ? cost / litres : null;
  const soldCost = costPerL != null ? costPerL * sum.sentL : 0;
  return { fruit, packs, other, cost, costPerL, revenue, soldCost, margin: revenue - soldCost };
}

// Month by month: fruit bought (by intake date), juice pressed and its cost
// (by press date), and sales by channel (by dispatch date).
export function financeByMonth(intakes, lots, settings) {
  const months = {};
  const m = (date) => {
    const k = String(date || "").slice(0, 7);
    if (!months[k]) months[k] = { month: k, fruitKg: 0, fruitBoughtCost: 0, fruitOwnKg: 0, pressedL: 0, productionCost: 0, sentL: 0, revenue: 0, byChannel: {} };
    return months[k];
  };
  intakes.forEach((i) => {
    const row = m(i.date);
    if (i.bought) { row.fruitKg += num(i.kg) || 0; row.fruitBoughtCost += num(i.cost) || 0; }
    else row.fruitOwnKg += num(i.kg) || 0;
  });
  lots.forEach((l) => {
    const money = lotMoney(l, intakes, lots, settings);
    const row = m(l.pressDate);
    row.pressedL += num(l.litres) || 0;
    row.productionCost += money.cost;
    (l.dispatches || []).forEach((d) => {
      const r = m(d.date);
      const v = dispatchValue(d);
      r.sentL += dispatchLitres(d) || 0;
      r.revenue += v;
      r.byChannel[d.channel] = (r.byChannel[d.channel] || 0) + v;
    });
  });
  return Object.values(months).filter((r) => r.month).sort((a, b) => b.month.localeCompare(a.month));
}

export const rowToFruitIntake = (r) => ({
  id: r.id,
  code: r.code,
  date: r.intake_date,
  source: r.source || "",
  block: r.block || "",
  variety: r.variety || "",
  bins: r.bins,
  kg: r.kg,
  sorted: !!r.sorted,
  washed: !!r.washed,
  notes: r.notes || "",
  receivedBy: r.received_by || "",
  bought: !!r.bought,
  supplier: r.supplier || "",
  cost: r.cost,
  invoiceRef: r.invoice_ref || "",
  xeroBillId: r.xero_bill_id || null,
  createdAt: r.created_at,
});
export const fruitIntakeToRow = (f) => ({
  code: f.code,
  intake_date: f.date,
  source: f.source || null,
  block: f.block || null,
  variety: f.variety || null,
  bins: num(f.bins),
  kg: num(f.kg),
  sorted: !!f.sorted,
  washed: !!f.washed,
  notes: f.notes || null,
  received_by: f.receivedBy || null,
  bought: !!f.bought,
  supplier: f.bought ? f.supplier || null : null,
  cost: num(f.cost),
  invoice_ref: f.invoiceRef || null,
  xero_bill_id: f.xeroBillId || null,
});

export const rowToJuiceLot = (r) => ({
  id: r.id,
  lotNumber: r.lot_number,
  pressDate: r.press_date,
  intakes: r.intakes || [],
  product: r.product || "",
  litres: r.litres,
  brix: r.brix,
  ph: r.ph,
  pasteurisation: r.pasteurisation || [],
  additions: r.additions || [],
  fills: r.fills || [],
  dispatches: r.dispatches || [],
  bestBefore: r.best_before,
  status: r.status || "open",
  notes: r.notes || "",
  createdBy: r.created_by || "",
  otherCosts: r.other_costs,
  createdAt: r.created_at,
});
export const juiceLotToRow = (l) => ({
  lot_number: l.lotNumber,
  press_date: l.pressDate,
  intakes: l.intakes || [],
  product: l.product || null,
  litres: num(l.litres),
  brix: num(l.brix),
  ph: num(l.ph),
  pasteurisation: l.pasteurisation || [],
  additions: l.additions || [],
  fills: l.fills || [],
  dispatches: l.dispatches || [],
  best_before: l.bestBefore || null,
  status: l.status || "open",
  notes: l.notes || null,
  created_by: l.createdBy || null,
  other_costs: num(l.otherCosts),
});

// ─── Packaging stock ────────────────────────────────────────────────────────
// Empty bottles, caps, bags, labels… Each pack says which stock items one
// pack uses (one of each), so recording a fill takes them off.
export const stockItems = (settings) => juiceSettings(settings).stockItems || [];
export const lowStock = (settings) => stockItems(settings).filter((i) => num(i.lowAt) != null && (num(i.onHand) || 0) <= num(i.lowAt));

// New stockItems after `count` packs of `format` are filled (sign 1) or a
// fill is removed (sign -1).
export function stockAfterFill(settings, format, count, sign = 1) {
  const pack = packFor(settings, format);
  const uses = pack?.uses || [];
  const n = num(count) || 0;
  return stockItems(settings).map((i) => (uses.includes(i.id) ? { ...i, onHand: (num(i.onHand) || 0) - sign * n } : i));
}

// ─── Customers ──────────────────────────────────────────────────────────────
export const juiceCustomers = (settings) => juiceSettings(settings).customers || [];
export const findCustomer = (settings, name) => {
  const k = String(name || "").trim().toLowerCase();
  return k ? juiceCustomers(settings).find((c) => c.name.trim().toLowerCase() === k) || null : null;
};
// A customer's own price for a pack, else the channel's default price.
export function priceFor(settings, customerName, channel, format) {
  const c = findCustomer(settings, customerName);
  const own = num(c?.prices?.[format]);
  return own != null ? own : defaultPrice(settings, channel, format);
}

// ─── Finished stock (filled packs ready to sell) ────────────────────────────
// Per lot and pack: filled minus dispatched. Bulk is in litres.
export function lotPackStock(lot) {
  const out = {};
  (lot.fills || []).forEach((f) => { out[f.format] = (out[f.format] || 0) + (num(f.count) || 0); });
  (lot.dispatches || []).forEach((d) => { if (d.format) out[d.format] = (out[d.format] || 0) - (num(d.count) || 0); });
  return out;
}

// Ready-to-sell by pack, each with the lots it's in, oldest first.
export function finishedStock(lots, settings) {
  const s = juiceSettings(settings);
  const byPack = {};
  lots.filter((l) => l.status !== "closed").forEach((l) => {
    Object.entries(lotPackStock(l)).forEach(([fmt, n]) => {
      if (n <= 0) return;
      if (!byPack[fmt]) byPack[fmt] = { format: fmt, total: 0, lots: [] };
      byPack[fmt].total += n;
      byPack[fmt].lots.push({ lot: l, count: n });
    });
  });
  const order = (a, b) => String(a.lot.bestBefore || a.lot.pressDate || "").localeCompare(String(b.lot.bestBefore || b.lot.pressDate || ""));
  Object.values(byPack).forEach((p) => p.lots.sort(order));
  // Packs in the order they're listed in Settings, then anything else.
  const names = s.packs.map((p) => p.name);
  return Object.values(byPack).sort((a, b) => (names.indexOf(a.format) + 1 || 999) - (names.indexOf(b.format) + 1 || 999));
}

// Take `count` of a pack from the oldest lots first. Returns
// { picks: [{ lotId, lotNumber, count }], short }.
export function allocatePack(lots, format, count, settings) {
  const pack = finishedStock(lots, settings).find((p) => p.format === format);
  let left = num(count) || 0;
  const picks = [];
  (pack?.lots || []).forEach(({ lot, count: have }) => {
    if (left <= 0) return;
    const take = Math.min(have, left);
    picks.push({ lotId: lot.id, lotNumber: lot.lotNumber, count: take });
    left -= take;
  });
  return { picks, short: Math.max(0, left) };
}

// Packs needed for open orders, against what's ready.
export function orderShortfalls(orders, lots, settings) {
  const need = {};
  orders.filter((o) => o.kind === "order" && o.status === "open").forEach((o) => (o.lines || []).forEach((l) => { need[l.format] = (need[l.format] || 0) + (num(l.count) || 0); }));
  const ready = Object.fromEntries(finishedStock(lots, settings).map((p) => [p.format, p.total]));
  return Object.entries(need).map(([format, n]) => ({ format, need: n, ready: ready[format] || 0, short: Math.max(0, n - (ready[format] || 0)) }));
}

export const orderValue = (o) => (o.lines || []).reduce((a, l) => a + (num(l.count) || 0) * (num(l.priceEach) || 0), 0);

export const rowToJuiceOrder = (r) => ({
  id: r.id, kind: r.kind, customer: r.customer || "", channel: r.channel || "wholesale", orderDate: r.order_date, dueDate: r.due_date,
  lines: r.lines || [], status: r.status || "open", repeatWeekly: !!r.repeat_weekly, allocations: r.allocations || [],
  cash: r.cash, card: r.card, floatAmount: r.float_amount, xeroInvoiceId: r.xero_invoice_id || null, notes: r.notes || "", createdBy: r.created_by || "", createdAt: r.created_at,
});
export const juiceOrderToRow = (o) => ({
  kind: o.kind || "order", customer: o.customer || null, channel: o.channel || null, order_date: o.orderDate, due_date: o.dueDate || null,
  lines: o.lines || [], status: o.status || "open", repeat_weekly: !!o.repeatWeekly, allocations: o.allocations || [],
  cash: num(o.cash), card: num(o.card), float_amount: num(o.floatAmount), xero_invoice_id: o.xeroInvoiceId || null, notes: o.notes || null, created_by: o.createdBy || null,
});

// ─── Spray diary ────────────────────────────────────────────────────────────
export const rowToSpray = (r) => ({
  id: r.id, date: r.spray_date, block: r.block || "", product: r.product, rate: r.rate || "", waterL: r.water_l, withholdingDays: r.withholding_days,
  reason: r.reason || "", appliedBy: r.applied_by || "", notes: r.notes || "",
});
export const sprayToRow = (s) => ({
  spray_date: s.date, block: s.block || null, product: s.product, rate: s.rate || null, water_l: num(s.waterL),
  withholding_days: s.withholdingDays === "" || s.withholdingDays == null ? null : Math.round(Number(s.withholdingDays)), reason: s.reason || null, applied_by: s.appliedBy || null, notes: s.notes || null,
});

const addDaysIso = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
export const safeToPickFrom = (spray) => (spray.withholdingDays ? addDaysIso(spray.date, spray.withholdingDays) : spray.date);

// Sprays still inside their withholding period on `date` for `block`
// (blank block on a spray = whole orchard).
export function withholdingClashes(sprays, block, date) {
  const b = String(block || "").trim().toLowerCase();
  return sprays.filter((s) => {
    if (!s.withholdingDays) return false;
    const sb = String(s.block || "").trim().toLowerCase();
    if (sb && b && sb !== b) return false;
    if (sb && !b) return false;
    return s.date <= date && date < safeToPickFrom(s);
  });
}

// ─── Cashflow (Hello Cashflow–style view of Xero) ───────────────────────────
// Everything here is plain maths on what the xero-api "cashflowData" action
// returns: a monthly balance sheet and P&L (this month + the 11 before), open
// invoices and bills, draft sales invoices (e.g. Upstock orders waiting to be
// approved), invoices/bills paid in roughly the last 200 days, and repeating
// invoices. Nothing is written back to Xero.

export const DEFAULT_CASHFLOW_SETTINGS = {
  setAsidePct: 35, // % of money received put aside for GST + excise
  potStart: null, // date the tax pot was last emptied (defaults to 1st of this month)
  minBalance: 5000, // warn if the forecast dips below this
  includeTypicalSales: true,
  includeTypicalSpend: true,
  assumeOverduePaid: true,
  overdueBills: "now", // "now": all overdue bills paid this week; "spread": spread evenly over the forecast (a payment plan)
  gstPeriodMonths: 2,
  gstNextPeriodEnd: null, // e.g. "2027-01-31"
  regular: [], // [{ id, name, amount, kind: "out"|"in", every: "week"|"fortnight"|"month"|"quarter", next: "YYYY-MM-DD", active }]
  scenarios: [], // [{ id, name, kind: "oneOff"|"monthly"|"salesPct", direction: "out"|"in", amount, pct, date, active }]
  budget: { salesMonthly: null, profitMonthly: null },
};

export const cashflowSettings = (raw) => ({
  ...DEFAULT_CASHFLOW_SETTINGS,
  ...(raw || {}),
  budget: { ...DEFAULT_CASHFLOW_SETTINGS.budget, ...((raw || {}).budget || {}) },
  regular: Array.isArray(raw?.regular) ? raw.regular : [],
  scenarios: Array.isArray(raw?.scenarios) ? raw.scenarios : [],
});

const num = (v) => {
  if (v == null || v === "") return 0;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
export const money = (v, { cents = false } = {}) => {
  const n = Number(v) || 0;
  const s = Math.abs(n).toLocaleString("en-NZ", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${n < 0 ? "-" : ""}$${s}`;
};

// ─── Dates (local, YYYY-MM-DD) ──────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso) => new Date(`${iso}T12:00:00`);
export const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
export const addMonths = (iso, n) => {
  const d = dateOf(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoOf(d);
};
export const monthEnd = (iso) => { const d = dateOf(iso); return isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); };
export const mondayOf = (iso) => { const d = dateOf(iso); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return isoOf(d); };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortMonth = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;
export const shortDay = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 86400000);

// ─── Xero report parsing ────────────────────────────────────────────────────
// Reports come back as Rows: a Header row, then Sections (each with Rows and
// usually a SummaryRow). Column 0 is the label; columns 1..n are periods,
// newest first.
export function parseReport(report) {
  if (!report || !Array.isArray(report.Rows)) return null;
  const header = report.Rows.find((r) => r.RowType === "Header");
  const periods = header ? header.Cells.slice(1).map((c) => c.Value || "") : [];
  const sections = [];
  report.Rows.forEach((r) => {
    if (r.RowType !== "Section") return;
    const sec = { title: r.Title || "", rows: [], summary: null };
    (r.Rows || []).forEach((row) => {
      const cells = row.Cells || [];
      const item = { label: (cells[0] && cells[0].Value) || "", values: cells.slice(1).map((c) => num(c.Value)) };
      if (row.RowType === "SummaryRow") sec.summary = item;
      else if (row.RowType === "Row") sec.rows.push(item);
    });
    sections.push(sec);
  });
  return { periods, sections };
}

// Month keys for the report columns: column i is i months before this one.
export const columnMonths = (asOf, n) => Array.from({ length: n }, (_, i) => addMonths(`${asOf.slice(0, 7)}-01`, -i).slice(0, 7));

export function bankFromBalanceSheet(report, asOf) {
  const p = parseReport(report);
  if (!p) return null;
  const sec = p.sections.find((s) => /^bank( accounts)?$/i.test(s.title.trim()))
    || p.sections.find((s) => /bank/i.test(s.title));
  if (!sec) return { accounts: [], total: 0, history: [] };
  const cols = Math.max(0, ...sec.rows.map((r) => r.values.length), sec.summary ? sec.summary.values.length : 0);
  const totals = Array.from({ length: cols }, (_, i) => (sec.summary ? sec.summary.values[i] : sec.rows.reduce((a, r) => a + (r.values[i] || 0), 0)));
  const months = columnMonths(asOf, cols);
  return {
    accounts: sec.rows.map((r) => ({ name: r.label, balance: r.values[0] || 0 })).filter((a) => a.name),
    total: totals[0] || 0,
    // Oldest first; the newest column is today, the rest are month-ends.
    history: totals.map((v, i) => ({ month: months[i], label: i === 0 ? "Now" : shortMonth(`${months[i]}-01`), value: v })).reverse(),
  };
}

// A live balance from the bank (Akahu), when linked: replaces Xero's "now" figure, keeps the month-end history.
export function bankNow(data, asOf) {
  const b = bankFromBalanceSheet(data?.balanceSheet, asOf) || { total: 0, accounts: [], history: [] };
  const live = data?.liveBank;
  if (!live || !Array.isArray(live.accounts) || !live.accounts.length) return b;
  const total = live.accounts.reduce((a, x) => a + (Number(x.balance) || 0), 0);
  const history = b.history.length ? b.history.map((h) => (h.label === "Now" ? { ...h, value: total } : h)) : [{ month: asOf.slice(0, 7), label: "Now", value: total }];
  return { accounts: live.accounts.map((x) => ({ name: x.name, balance: Number(x.balance) || 0 })), total, history, live: true, xeroTotal: b.total, fetchedAt: live.fetchedAt };
}

// Payments still to make on a payment plan: from its next date, `amount` each time until `owed` is paid (last one smaller).
export function planPayments(r, asOf, horizon) {
  const owed = Number(r.owed) || 0;
  const amt = Number(r.amount) || 0;
  if (!(owed > 0) || !(amt > 0)) return null;
  const n = Math.ceil(owed / amt - 1e-9);
  const out = [];
  let d = r.next;
  const step = stepFor(r.every);
  for (let k = 0; k < n && d <= horizon; k += 1) {
    const pay = Math.min(amt, owed - k * amt);
    if (d >= asOf) out.push({ date: d, amount: Math.round(pay * 100) / 100 });
    d = step(d);
  }
  return out;
}
export function planEnd(r) {
  const owed = Number(r.owed) || 0, amt = Number(r.amount) || 0;
  if (!(owed > 0) || !(amt > 0) || !r.next) return null;
  const n = Math.ceil(owed / amt - 1e-9);
  let d = r.next; const step = stepFor(r.every);
  for (let k = 1; k < n; k += 1) d = step(d);
  return d;
}

const isIncome = (t) => /^(income|revenue|trading income|sales)$/i.test(t.trim()) || /^(income|revenue|trading income)/i.test(t.trim());
const isOtherIncome = (t) => /other income/i.test(t);
const isCogs = (t) => /cost of (sales|goods)/i.test(t);
const isExpenses = (t) => /expenses/i.test(t) && !/non.?operating/i.test(t);

export function profitByMonth(report, asOf) {
  const p = parseReport(report);
  if (!p) return null;
  const cols = Math.max(0, ...p.sections.flatMap((s) => [...s.rows.map((r) => r.values.length), s.summary ? s.summary.values.length : 0]));
  const months = columnMonths(asOf, cols);
  const sum = (sec, i) => (sec.summary ? sec.summary.values[i] || 0 : sec.rows.reduce((a, r) => a + (r.values[i] || 0), 0));
  const rows = months.map((m, i) => {
    let income = 0, otherIncome = 0, cogs = 0, expenses = 0, net = null;
    p.sections.forEach((s) => {
      const t = s.title || "";
      if (isOtherIncome(t)) otherIncome += sum(s, i);
      else if (isIncome(t)) income += sum(s, i);
      else if (isCogs(t)) cogs += sum(s, i);
      else if (isExpenses(t)) expenses += sum(s, i);
      s.rows.forEach((r) => { if (/^net profit/i.test(r.label)) net = r.values[i] || 0; });
    });
    if (net == null) net = income + otherIncome - cogs - expenses;
    return { month: m, label: shortMonth(`${m}-01`), income, otherIncome, cogs, expenses, gross: income - cogs, net, partial: i === 0 };
  }).reverse();
  // Spending by account, for "where the money goes".
  const accounts = [];
  p.sections.forEach((s) => {
    if (!isCogs(s.title || "") && !isExpenses(s.title || "")) return;
    s.rows.forEach((r) => accounts.push({ name: r.label, section: isCogs(s.title) ? "Cost of sales" : "Expenses", values: months.map((_, i) => r.values[i] || 0) }));
  });
  return { months: rows, accounts };
}

// ─── Money owed both ways ───────────────────────────────────────────────────
export function owedSummary(data, asOf) {
  const open = data?.open || [];
  const rec = open.filter((d) => d.type === "ACCREC" && d.amountDue > 0.005);
  const pay = open.filter((d) => d.type === "ACCPAY" && d.amountDue > 0.005);
  const overdue = (d) => d.dueDate && d.dueDate < asOf;
  const byCustomer = {};
  rec.forEach((d) => {
    const c = (byCustomer[d.contact] = byCustomer[d.contact] || { contact: d.contact, total: 0, overdue: 0, oldestDays: 0, invoices: [] });
    c.total += d.amountDue;
    if (overdue(d)) { c.overdue += d.amountDue; c.oldestDays = Math.max(c.oldestDays, daysBetween(d.dueDate, asOf)); }
    c.invoices.push(d);
  });
  const customers = Object.values(byCustomer).sort((a, b) => b.overdue - a.overdue || b.total - a.total);
  return {
    owedToYou: rec.reduce((a, d) => a + d.amountDue, 0),
    overdueToYou: rec.filter(overdue).reduce((a, d) => a + d.amountDue, 0),
    customers,
    youOwe: pay.reduce((a, d) => a + d.amountDue, 0),
    youOweOverdue: pay.filter(overdue).reduce((a, d) => a + d.amountDue, 0),
    bills: pay.sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || ""))),
    drafts: (data?.drafts || []).filter((d) => d.total > 0).sort((a, b) => String(a.date || "").localeCompare(String(b.date || ""))),
  };
}

// ─── Tax pot ────────────────────────────────────────────────────────────────
export const potStartDate = (settings, asOf) => settings.potStart || `${asOf.slice(0, 7)}-01`;
export function taxPot(data, settings, asOf) {
  const start = potStartDate(settings, asOf);
  const received = (data?.paid || []).filter((d) => d.type === "ACCREC" && d.paidOn && d.paidOn >= start && d.paidOn <= asOf).reduce((a, d) => a + d.total, 0);
  return { start, received, pot: received * (num(settings.setAsidePct) / 100) };
}

// ─── Typical weekly money in/out (from what was actually paid) ──────────────
export function typicalWeekly(data, asOf, weeks = 12) {
  const from = addDays(asOf, -7 * weeks);
  const sumPaid = (type) => (data?.paid || []).filter((d) => d.type === type && d.paidOn && d.paidOn > from && d.paidOn <= asOf).reduce((a, d) => a + d.total, 0);
  return { in: sumPaid("ACCREC") / weeks, out: sumPaid("ACCPAY") / weeks };
}

// ─── NZ GST due dates ───────────────────────────────────────────────────────
// Due the 28th of the month after the period ends, except: period ending
// November → 15 January; period ending March → 7 May.
export function gstDueDate(periodEnd) {
  const m = Number(periodEnd.slice(5, 7));
  const y = Number(periodEnd.slice(0, 4));
  if (m === 11) return `${y + 1}-01-15`;
  if (m === 3) return `${y}-05-07`;
  const next = addMonths(`${periodEnd.slice(0, 7)}-01`, 1);
  return `${next.slice(0, 7)}-28`;
}

const repeatsInWindow = (first, stepFn, from, to, end) => {
  const out = [];
  if (!first) return out;
  let d = first;
  let guard = 0;
  while (d < from && guard < 400) { d = stepFn(d); guard += 1; }
  while (d <= to && guard < 800) { if (!end || d <= end) out.push(d); d = stepFn(d); guard += 1; }
  return out;
};
const stepFor = (every, period = 1) => {
  if (every === "week" || every === "WEEKLY") return (d) => addDays(d, 7 * period);
  if (every === "fortnight") return (d) => addDays(d, 14);
  if (every === "quarter") return (d) => addMonths(d, 3);
  return (d) => addMonths(d, period);
};

// ─── 13-week forecast ───────────────────────────────────────────────────────
// excise: [{ due: "YYYY-MM-DD", amount, label, estimate }] from Brewpoint's own
// packaging records (actual duty owed) — passed in by the page.
export function forecast({ data, settings: raw, asOf, excise = [], weeks = 13, useScenarios = true }) {
  const s = cashflowSettings(raw);
  const bank = bankNow(data, asOf);
  const start = bank ? bank.total : 0;
  const typ = typicalWeekly(data, asOf);
  const pot0 = taxPot(data, s, asOf).pot;
  const firstMon = mondayOf(asOf);
  const horizon = addDays(firstMon, weeks * 7 - 1);
  const weeksArr = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(firstMon, i * 7);
    return { i, from, to: addDays(from, 6), label: shortDay(from), inKnown: 0, outKnown: 0, items: [], scenarioIn: 0, scenarioOut: 0, regularIn: 0, regularOut: 0, tax: 0, salesFactor: 1 };
  });
  const weekFor = (iso) => {
    if (!iso) return null;
    if (iso < firstMon) return weeksArr[0];
    return weeksArr.find((w) => iso >= w.from && iso <= w.to) || null;
  };
  const add = (iso, key, amount, label, kind, overdue = false, extra = null) => {
    const w = (overdue ? weeksArr[0] : weekFor(iso));
    if (!w || !amount) return;
    w[key] += amount;
    w.items.push({ label, amount, kind, date: iso, overdue, dir: /^in|In$/.test(key) ? "in" : "out", ...(extra || {}) });
  };

  // Known money owed both ways.
  (data?.open || []).forEach((d) => {
    if (d.amountDue <= 0.005) return;
    const due = d.dueDate || d.date || asOf;
    const late = due < asOf;
    if (late && d.type === "ACCREC" && !s.assumeOverduePaid) return;
    if (d.type === "ACCREC") add(late ? asOf : due, "inKnown", d.amountDue, `${d.contact}${d.number ? ` · ${d.number}` : ""}`, "invoice", late, d.fsDue ? { fs: d.fsDue } : null);
    if (d.type === "ACCPAY") {
      if (late && s.overdueBills === "spread") {
        const each = d.amountDue / weeks;
        weeksArr.forEach((w) => { w.outKnown += each; w.items.push({ label: `${d.contact} (old bill, spread)`, amount: each, kind: "bill", date: w.from, overdue: true, dir: "out" }); });
      } else add(late ? asOf : due, "outKnown", d.amountDue, `${d.contact}${d.number ? ` · ${d.number}` : ""}`, "bill", late);
    }
  });
  // Draft sales invoices (orders waiting to be approved) — paid around 20 days after they're dated.
  (data?.drafts || []).forEach((d) => {
    if (d.total <= 0) return;
    const due = d.dueDate && d.dueDate >= asOf ? d.dueDate : addDays(d.date && d.date > asOf ? d.date : asOf, 20);
    add(due, "inKnown", d.total, `${d.contact} (draft order)`, "draft");
  });
  // Repeating invoices / bills set up in Xero.
  (data?.repeating || []).forEach((r) => {
    const dates = repeatsInWindow(r.next, stepFor(r.unit, r.period), asOf, horizon, r.end);
    dates.forEach((d) => add(d, r.type === "ACCPAY" ? "outKnown" : "inKnown", r.total, `${r.contact} (repeating)`, "repeating"));
  });
  // Regular costs/income entered in Brewpoint (wages, rent, loan, drawings…).
  s.regular.filter((r) => r.active !== false && Number(r.amount) > 0 && r.next).forEach((r) => {
    const plan = planPayments(r, asOf, horizon);
    if (plan) plan.forEach((p) => add(p.date, r.kind === "in" ? "regularIn" : "regularOut", p.amount, `${r.name || "Payment plan"} (plan)`, "regular"));
    else repeatsInWindow(r.next, stepFor(r.every), asOf, horizon).forEach((d) => add(d, r.kind === "in" ? "regularIn" : "regularOut", Number(r.amount), r.name || "Regular", "regular"));
  });
  // Excise from Brewpoint's packaging records.
  excise.forEach((e) => { if (e.due >= asOf && e.due <= horizon) add(e.due, "tax", e.amount, e.label, "excise"); });
  // GST (estimate): net GST on typical money in less money out, per period.
  if (s.gstNextPeriodEnd && /^\d{4}-\d{2}-\d{2}$/.test(s.gstNextPeriodEnd)) {
    const perWeekNet = Math.max(0, (typ.in - typ.out) * (3 / 23));
    let end = s.gstNextPeriodEnd;
    for (let k = 0; k < 6; k += 1) {
      const due = gstDueDate(end);
      if (due > horizon) break;
      if (due >= asOf) add(due, "tax", Math.round(perWeekNet * (Number(s.gstPeriodMonths) || 2) * 4.345), `GST (estimate) for period to ${shortDay(end)}`, "gst");
      end = monthEnd(addMonths(`${end.slice(0, 7)}-01`, Number(s.gstPeriodMonths) || 2));
    }
  }
  // What-if scenarios.
  if (useScenarios) {
    s.scenarios.filter((x) => x.active !== false).forEach((x) => {
      const amt = Number(x.amount) || 0;
      if (x.kind === "oneOff" && x.date) add(x.date, x.direction === "in" ? "scenarioIn" : "scenarioOut", amt, x.name || "What-if", "scenario");
      if (x.kind === "monthly" && x.date) repeatsInWindow(x.date, stepFor("month"), asOf, horizon).forEach((d) => add(d, x.direction === "in" ? "scenarioIn" : "scenarioOut", amt, x.name || "What-if", "scenario"));
      if (x.kind === "salesPct") weeksArr.forEach((w) => { if (!x.date || w.to >= x.date) w.salesFactor *= 1 + (Number(x.pct) || 0) / 100; });
    });
  }

  let bal = start;
  let pot = pot0;
  const pct = (Number(s.setAsidePct) || 0) / 100;
  weeksArr.forEach((w) => {
    const typicalIn = s.includeTypicalSales ? typ.in : 0;
    const typicalOut = s.includeTypicalSpend ? typ.out : 0;
    w.salesIn = Math.max(w.inKnown, typicalIn) * w.salesFactor;
    w.spendOut = Math.max(w.outKnown, typicalOut);
    w.in = w.salesIn + w.regularIn + w.scenarioIn;
    w.out = w.spendOut + w.regularOut + w.scenarioOut + w.tax;
    bal += w.in - w.out;
    pot = Math.max(0, pot + w.salesIn * pct - w.tax);
    w.balance = bal;
    w.pot = pot;
    w.yours = bal - pot;
  });
  const low = weeksArr.reduce((m, w) => (w.yours < m.yours ? w : m), weeksArr[0]);
  return { start, startPot: pot0, startYours: start - pot0, weeks: weeksArr, low, end: weeksArr[weeksArr.length - 1], typical: typ };
}

// ─── Four Seasons Cider money (invoiced by Double Cone, belongs to Four Seasons) ─
// held: Four Seasons' share of customer payments already received since fsHeldSince,
// less anything already passed on. toCome: its share of invoices still unpaid.
export function fourSeasons(h, s) {
  const since = s.fsHeldSince || "2026-12-01";
  const paidList = (h.fsPaid || []).filter((d) => d.fsPaid > 0 && (d.paidOn || d.date || "") >= since);
  const openList = (h.fsOpen || []);
  const received = paidList.reduce((a, d) => a + d.fsPaid, 0) + openList.reduce((a, d) => a + (d.fsPaid || 0), 0);
  const passedOn = Number(s.fsPassedOn) || 0;
  const held = Math.max(0, received - passedOn);
  const toCome = openList.reduce((a, d) => a + (d.fsDue || 0), 0);
  return { since, received, passedOn, held, toCome, paidList, openList };
}

// ─── The simple sum: bank − tax pot − what must go out soon + what's coming in ─
// Only uses things we actually know about (bills, plans, regular costs, invoices),
// not guesses. Tax payments (excise/GST) come out of the tax pot, so they're
// listed but not taken off twice.
export function simpleMoney(h, s, asOf, days = 28) {
  const until = addDays(asOf, days - 1);
  const items = h.fc.weeks.flatMap((w) => w.items).filter((it) => it.date <= until || it.overdue);
  const outs = [];
  const ins = [];
  const tax = [];
  let spread = 0;
  items.forEach((it) => {
    if (it.kind === "scenario") return;
    if (it.kind === "excise" || it.kind === "gst") { tax.push(it); return; }
    if (it.dir === "in") { ins.push(it); return; }
    if (it.kind === "bill" && /old bill, spread/.test(it.label)) { if (it.date <= until) spread += it.amount; return; }
    outs.push(it);
  });
  if (spread > 0.5) outs.push({ label: "Catching up on old debts (this month's share)", amount: spread, date: asOf, kind: "bill" });
  const byDate = (a, b) => (a.date || "").localeCompare(b.date || "");
  outs.sort(byDate); ins.sort(byDate); tax.sort(byDate);
  const sum = (a) => a.reduce((t, x) => t + x.amount, 0);
  const outTotal = sum(outs);
  const inTotal = sum(ins);
  const taxTotal = sum(tax);
  const fs = fourSeasons(h, s);
  const fsIn = ins.reduce((t, x) => t + (x.fs || 0), 0);
  const left = h.bank.total - h.pot.pot - fs.held - outTotal + inTotal - fsIn;
  const status = left >= s.minBalance ? "good" : left >= 0 ? "tight" : "short";
  // Old debts: every bill in Xero that's past its due date, grouped by who it's owed to.
  const overdue = (h.owed.bills || []).filter((b) => b.dueDate && b.dueDate < asOf && b.amountDue > 0.005);
  const bySupplier = {};
  overdue.forEach((b) => {
    const c = (bySupplier[b.contact] = bySupplier[b.contact] || { contact: b.contact, total: 0, oldest: b.dueDate, bills: [] });
    c.total += b.amountDue;
    if (b.dueDate < c.oldest) c.oldest = b.dueDate;
    c.bills.push(b);
  });
  const oldDebts = Object.values(bySupplier).map((c) => ({ ...c, daysLate: daysBetween(c.oldest, asOf) })).sort((a, b) => a.oldest.localeCompare(b.oldest));
  const oldTotal = sum(oldDebts.map((c) => ({ amount: c.total })));
  // What could go towards old debts right now without dropping under the safety cushion.
  const spareNow = Math.max(0, Math.min(oldTotal - spread, left - s.minBalance));
  const spareIfNoCushion = Math.max(0, Math.min(oldTotal - spread, left));
  return { days, until, bank: h.bank.total, pot: h.pot.pot, fs, fsIn, outs, outTotal, ins, inTotal, tax, taxTotal, potShort: Math.max(0, taxTotal - h.pot.pot), left, status, oldDebts, oldTotal, oldCounted: spread, spareNow, spareIfNoCushion, spreading: s.overdueBills === "spread" };
}

// ─── Must-pay first: Customs/excise and IRD ─────────────────────────────────
// These can't be missed. For the next one we build a step-by-step plan: what to
// move into the excise savings account today, then what to move as each customer pays.
const MUST_RE = /customs|excise|ird|inland revenue|gst arrangement/i;
export function mustPayList(h, s, asOf, excise = [], days = 70) {
  const horizon = addDays(asOf, days);
  const out = [];
  const over = s.mustPayAmounts || {};
  excise.forEach((e) => {
    if (e.due < asOf || e.due > horizon) return;
    const key = `excise:${e.due}`;
    out.push({ key, label: e.label, due: e.due, amount: over[key] != null ? Number(over[key]) : e.amount, estimate: over[key] == null && e.estimate, who: "Customs", editable: true });
  });
  s.regular.filter((r) => r.active !== false && Number(r.amount) > 0 && r.next && r.kind !== "in" && MUST_RE.test(r.name || "")).forEach((r) => {
    const who = /customs|excise/i.test(r.name) ? "Customs" : "IRD";
    const plan = planPayments(r, asOf, horizon);
    const dates = plan ? plan : repeatsInWindow(r.next, stepFor(r.every), asOf, horizon).map((d) => ({ date: d, amount: Number(r.amount) }));
    dates.forEach((p) => out.push({ key: `reg:${r.id}:${p.date}`, label: r.name, due: p.date, amount: p.amount, who }));
  });
  return out.sort((a, b) => a.due.localeCompare(b.due) || b.amount - a.amount);
}

export function mustPayPlan(h, s, asOf, excise = []) {
  const list = mustPayList(h, s, asOf, excise);
  if (!list.length) return null;
  // Plan for the next Customs payment (the one that can't be missed), and count
  // every other must-pay due on or before it, since that money goes first.
  const next = list.find((x) => x.who === "Customs") || list[0];
  const sameDay = list.filter((x) => x.due <= next.due);
  const need = sameDay.reduce((a, x) => a + x.amount, 0);
  const accts = h.bank.accounts || [];
  const re = s.exciseAccount ? new RegExp(`^${s.exciseAccount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") : /excise|savings 51|-51$/i;
  const aside = accts.find((a) => re.test(a.name));
  const asideBal = aside ? Math.max(0, aside.balance) : 0;
  const fsHeld = fourSeasons(h, s).held;
  const elsewhere = Math.max(0, h.bank.total - (aside ? aside.balance : 0) - fsHeld);
  const daysLeft = daysBetween(asOf, next.due);
  const steps = [];
  let still = Math.max(0, need - asideBal);
  if (still > 0.5 && elsewhere > 0.5) {
    const move = Math.min(still, elsewhere);
    steps.push({ when: "Today", text: `Move ${money(move)} from your other accounts into ${aside ? aside.name : "a separate savings account"} so it can't get spent on anything else.`, amount: move });
    still -= move;
  }
  // Customer invoices expected before the due date (overdue ones first: "if they pay").
  const invoices = (h.owed.customers || []).flatMap((c) => c.invoices.map((d) => ({ ...d, contact: c.contact })))
    .filter((d) => d.amountDue > 0.005 && (d.dueDate || asOf) <= next.due)
    .sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || "")));
  const coming = [];
  invoices.forEach((d) => {
    const late = d.dueDate && d.dueDate < asOf;
    const fsPart = d.fsDue || 0;
    const ours = Math.max(0, d.amountDue - fsPart);
    coming.push({ ...d, late, ours });
    if (still > 0.5 && ours > 0.5) {
      const move = Math.min(still, ours);
      steps.push({ when: late ? "Chase now" : `By ${shortDay(d.dueDate)}`, text: `When ${d.contact} pays ${money(d.amountDue)}${d.number ? ` (${d.number})` : ""}${late ? ", which is overdue" : ""}, move ${money(move)} across${fsPart > 0.5 ? ` (keep the other ${money(fsPart)} for Four Seasons)` : ""}.`, amount: move, late });
      still -= move;
    }
  });
  const comingTotal = coming.reduce((a, d) => a + d.ours, 0);
  const status = asideBal >= need - 0.5 ? "done" : elsewhere >= need - asideBal - 0.5 ? "canNow" : still <= 0.5 ? "ifPaid" : "short";
  // Later ones: how much to put aside each week from now.
  const later = list.filter((x) => x.due > next.due).slice(0, 6).map((x) => {
    const weeks = Math.max(1, Math.ceil(daysBetween(asOf, x.due) / 7));
    return { ...x, perWeek: x.amount / weeks, weeks };
  });
  return { next, sameDay, need, aside, asideBal, elsewhere, daysLeft, steps, short: Math.max(0, still), status, coming, comingTotal, later };
}

// ─── Headline numbers & plain-English insights ──────────────────────────────
export function headline({ data, settings: raw, asOf, excise }) {
  const s = cashflowSettings(raw);
  const bank = bankNow(data, asOf);
  const pnl = profitByMonth(data?.profitLoss, asOf) || { months: [], accounts: [] };
  const pot = taxPot(data, s, asOf);
  const owed = owedSummary(data, asOf);
  const fc = forecast({ data, settings: s, asOf, excise });
  const full = pnl.months.filter((m) => !m.partial);
  const last6 = full.slice(-6);
  const avg = (arr, f) => (arr.length ? arr.reduce((a, x) => a + f(x), 0) / arr.length : 0);
  const avgCosts = avg(last6, (m) => m.cogs + m.expenses);
  const avgSales = avg(last6, (m) => m.income);
  const avgProfit = avg(last6, (m) => m.net);
  const hist = bank.history.filter((h) => h.label !== "Now");
  const deltas = hist.slice(1).map((h, i) => h.value - hist[i].value).slice(-6);
  const avgCashChange = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
  const yours = bank.total - pot.pot;
  const runwayMonths = avgCosts > 0 ? Math.max(0, yours) / avgCosts : null;
  const lastMonth = full[full.length - 1];
  const prevMonth = full[full.length - 2];
  const insights = [];
  insights.push(`You've got ${money(bank.total)} in the bank. Put ${money(pot.pot)} aside for tax (${s.setAsidePct}% of the ${money(pot.received)} that's come in since ${shortDay(pot.start)}) and ${money(yours)} is really yours.`);
  if (fc.low) {
    insights.push(fc.low.yours < s.minBalance
      ? `Heads up: the forecast dips to ${money(fc.low.yours)} you can spend in the week of ${fc.low.label}, below your ${money(s.minBalance)} safety line.`
      : `Over the next 13 weeks your lowest point is ${money(fc.low.yours)} you can spend, in the week of ${fc.low.label}. That's above your ${money(s.minBalance)} safety line.`);
  }
  if (owed.overdueToYou > 0) {
    const top = owed.customers.find((c) => c.overdue > 0);
    insights.push(`Customers owe you ${money(owed.owedToYou)}, and ${money(owed.overdueToYou)} of it is overdue${top ? ` (biggest: ${top.contact}, ${money(top.overdue)})` : ""}.`);
  } else if (owed.owedToYou > 0) insights.push(`Customers owe you ${money(owed.owedToYou)}, none of it overdue. Nice.`);
  if (lastMonth && prevMonth && prevMonth.income > 0) {
    const ch = ((lastMonth.income - prevMonth.income) / prevMonth.income) * 100;
    insights.push(`Sales in ${lastMonth.label} were ${money(lastMonth.income)}, ${Math.abs(ch).toFixed(0)}% ${ch >= 0 ? "up on" : "down on"} ${prevMonth.label}. Profit was ${money(lastMonth.net)}.`);
  }
  if (runwayMonths != null) insights.push(`If sales stopped tomorrow, the money that's yours would cover about ${runwayMonths.toFixed(1)} months of normal costs.`);
  const exciseSoon = (excise || []).filter((e) => e.due >= asOf).sort((a, b) => a.due.localeCompare(b.due))[0];
  if (exciseSoon) insights.push(`Next excise payment: about ${money(exciseSoon.amount)} due ${shortDay(exciseSoon.due)} (${exciseSoon.label}).`);
  const fsOpen = (data?.open || []).filter((d) => d.type === "ACCREC" && d.fsTotal > 0);
  const fsPaid = (data?.paid || []).filter((d) => d.type === "ACCREC" && d.fsTotal > 0);
  return { bank, pnl, pot, yours, owed, fc, avgCosts, avgSales, avgProfit, avgCashChange, runwayMonths, insights, fsOpen, fsPaid };
}

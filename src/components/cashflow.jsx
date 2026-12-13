import { useEffect, useMemo, useState } from "react";
import { RefreshCw, AlertTriangle, Trash2, TrendingUp, TrendingDown, PiggyBank, Wallet, Landmark } from "lucide-react";
import { NumberField, TextField, SelectField } from "./ui";
import { ciderCard, ciderHead, ciderNote, ciderWarn, ciderBtn, ciderBtn2, grid2 } from "./cider";
import { uid } from "../lib/production";
import {
  addDays, cashflowSettings, forecast, planEnd, gstDueDate, headline, money, owedSummary, shortDay, shortMonth, simpleMoney, mustPayPlan,
} from "../lib/cashflow";
import { exciseRowsForBatches, excisePaymentDueDate, monthKeyFromDate, returnPayable, addMonthsToKey } from "../lib/excise";

// Two series colours, checked for colour-blind separation and contrast on white.
const C_IN = "#3E7A26"; // money in / bank
const C_OUT = "#2F6DB5"; // money out / yours to spend
const C_BAD = "#B5502F"; // warnings (always with words)
const INK = "#2A3324";
const MUTED = "#9BA88A";
const GRID = "#EEF0E2";

const row = { display: "flex", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${GRID}`, padding: "8px 0", fontSize: 12.5, color: INK };
const sub = { display: "block", color: MUTED, fontSize: 11.5 };

// ─── Charts (plain SVG, hover tooltips) ─────────────────────────────────────
function niceTicks(min, max, n = 4) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || step0;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}
const short$ = (v) => (Math.abs(v) >= 1000 ? `${v < 0 ? "-" : ""}$${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : money(v));

function LineChart({ labels, series, refLine, height = 220, tooltipRows }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = height, L = 52, R = 14, T = 14, B = 28;
  const all = series.flatMap((s) => s.values).concat(refLine ? [refLine.value] : []);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const x = (i) => L + (labels.length <= 1 ? 0 : (i * (W - L - R)) / (labels.length - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - yMin) / (yMax - yMin || 1));
  const step = Math.max(1, Math.ceil(labels.length / 7));
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label={series.map((s) => s.name).join(" and ")}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((px - L) / (W - L - R)) * (labels.length - 1));
          setHover(i >= 0 && i < labels.length ? i : null);
        }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#C9CDB4" : GRID} strokeWidth="1" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill={MUTED}>{short$(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (i % step === 0 || i === labels.length - 1) && (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fill={MUTED}>{l}</text>
        ))}
        {refLine && (
          <g>
            <line x1={L} x2={W - R} y1={y(refLine.value)} y2={y(refLine.value)} stroke={C_BAD} strokeWidth="1.2" strokeDasharray="4 4" />
            <text x={W - R} y={y(refLine.value) - 5} textAnchor="end" fontSize="10.5" fill={C_BAD}>{refLine.label}</text>
          </g>
        )}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "6 4" : undefined}
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            <text x={x(s.values.length - 1) + 2} y={y(s.values[s.values.length - 1]) - 7} textAnchor="end" fontSize="11" fill={INK} fontWeight="600">{s.name}</text>
          </g>
        ))}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#C9CDB4" />
            {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />)}
          </g>
        )}
      </svg>
      {hover != null && (
        <div style={{ position: "absolute", top: 4, left: `${Math.min(70, Math.max(5, (x(hover) / W) * 100 - 10))}%`, background: "#fff", border: "1px solid #DDE0C8", borderRadius: 6, padding: "6px 9px", fontSize: 11.5, color: INK, pointerEvents: "none", boxShadow: "0 2px 8px rgba(0,0,0,0.08)", minWidth: 130 }}>
          <b>{labels[hover]}</b>
          {series.map((s) => <div key={s.name}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: s.color, marginRight: 5 }} />{s.name}: {money(s.values[hover])}</div>)}
          {tooltipRows && tooltipRows(hover)}
        </div>
      )}
    </div>
  );
}

function BarChart({ labels, series, height = 200 }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = height, L = 52, R = 10, T = 12, B = 26;
  const all = series.flatMap((s) => s.values);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const y = (v) => T + (H - T - B) * (1 - (v - yMin) / (yMax - yMin || 1));
  const band = (W - L - R) / labels.length;
  const gap = 2;
  const bw = Math.max(3, (band * 0.72 - gap * (series.length - 1)) / series.length);
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label={series.map((s) => s.name).join(", ")} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#C9CDB4" : GRID} />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill={MUTED}>{short$(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => {
          const x0 = L + i * band + (band - (bw * series.length + gap * (series.length - 1))) / 2;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={L + i * band} y={T} width={band} height={H - T - B} fill={hover === i ? "#F5F1E4" : "transparent"} />
              {series.map((s, k) => {
                const v = s.values[i] || 0;
                const top = Math.min(y(v), y(0));
                const h = Math.max(1, Math.abs(y(v) - y(0)));
                const color = typeof s.color === "function" ? s.color(v) : s.color;
                return <rect key={s.name} x={x0 + k * (bw + gap)} y={top} width={bw} height={h} rx="3" fill={color} opacity={s.faded && s.faded(i) ? 0.45 : 1} />;
              })}
              <text x={L + i * band + band / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill={MUTED}>{l}</text>
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <div style={{ display: "flex", gap: 14, fontSize: 11.5, color: INK, marginTop: 4 }}>
          {series.map((s) => <span key={s.name}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: typeof s.color === "function" ? s.color(1) : s.color, marginRight: 5 }} />{s.name}</span>)}
        </div>
      )}
      {hover != null && (
        <div style={{ position: "absolute", top: 0, left: `${Math.min(70, Math.max(5, ((L + hover * band) / W) * 100 - 8))}%`, background: "#fff", border: "1px solid #DDE0C8", borderRadius: 6, padding: "6px 9px", fontSize: 11.5, color: INK, pointerEvents: "none", boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}>
          <b>{labels[hover]}</b>
          {series.map((s) => <div key={s.name}>{s.name}: {money(s.values[hover])}</div>)}
        </div>
      )}
    </div>
  );
}

function Tile({ icon: Icon, label, value, note, tone }) {
  return (
    <div style={{ ...ciderCard, marginBottom: 0, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#5C6B54", fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.05em" }}>{Icon && <Icon size={14} />}{label}</div>
      <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 26, color: tone === "bad" ? C_BAD : INK, marginTop: 4 }}>{value}</div>
      {note && <div style={{ ...sub, marginTop: 2 }}>{note}</div>}
    </div>
  );
}

function Tabs({ tabs, tab, setTab }) {
  return (
    <div style={{ display: "flex", border: "1px solid #DDE0C8", borderRadius: 5, overflowX: "auto", marginBottom: 14 }}>
      {tabs.map(([k, label]) => (
        <button key={k} type="button" onClick={() => setTab(k)} style={{ flex: "1 0 auto", whiteSpace: "nowrap", background: tab === k ? "#5C9A3C" : "#F5F1E4", border: "none", padding: "10px 12px", fontSize: 12.5, color: tab === k ? "#16191A" : "#5C6B54", cursor: "pointer" }}>{label}</button>
      ))}
    </div>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: INK, cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, accentColor: "#5C9A3C" }} />
      {label}
    </label>
  );
}

// ─── Excise from Brewpoint's own packaging records ──────────────────────────
function exciseSchedule(batches, abvMethod, exciseReturns, asOf) {
  const rows = exciseRowsForBatches(batches || [], abvMethod);
  const byMonth = {};
  rows.forEach((r) => {
    const k = monthKeyFromDate(r.date);
    if (k === "unknown") return;
    byMonth[k] = (byMonth[k] || 0) + r.duty + r.levy + r.levyGst;
  });
  const thisKey = asOf.slice(0, 7);
  const out = [];
  [addMonthsToKey(thisKey, -2), addMonthsToKey(thisKey, -1), thisKey].forEach((k) => {
    const due = excisePaymentDueDate(k);
    if (due < asOf) return;
    const filed = (exciseReturns || []).find((r) => r.period === k);
    const pay = filed ? returnPayable(filed) : null;
    const amount = pay ? pay.total : byMonth[k] || 0;
    if (amount > 0) out.push({ due, amount: pay ? Math.round(amount * 100) / 100 : Math.round(amount), label: `Excise for ${shortMonth(`${k}-01`)}${pay ? "" : k === thisKey ? " (packaged so far)" : ""}`, estimate: !pay });
  });
  const recent = [1, 2, 3].map((n) => byMonth[addMonthsToKey(thisKey, -n)] || 0);
  const avg = recent.reduce((a, b) => a + b, 0) / 3;
  if (avg > 0) [1, 2, 3].forEach((n) => {
    const k = addMonthsToKey(thisKey, n);
    out.push({ due: excisePaymentDueDate(k), amount: Math.round(avg), label: `Excise for ${shortMonth(`${k}-01`)} (estimate)`, estimate: true });
  });
  return out;
}

// ─── Tabs ───────────────────────────────────────────────────────────────────
// ─── The simple view: one sum, in plain words ───────────────────────────────
const STATUS = {
  good: { bg: "#EAF3E2", edge: "#5C9A3C", title: "You're OK", line: (left, min) => `After everything due in the next 4 weeks you'd still have ${money(left)} to play with. That's above your ${money(min)} safety cushion.` },
  tight: { bg: "#FBF3DC", edge: "#C9A227", title: "It's tight", line: (left, min) => `You can cover the next 4 weeks, but you'd only have ${money(left)} spare, under your ${money(min)} safety cushion. Hold off on anything that can wait.` },
  short: { bg: "#F8E4DD", edge: C_BAD, title: "You're short", line: (left) => `If nothing else comes in, you'd be ${money(-left)} short over the next 4 weeks. Chase what customers owe you, or move a payment.` },
};

function SumRow({ sign, label, value, note, strong, onClick, open }) {
  return (
    <div onClick={onClick} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "10px 0", borderTop: `1px solid ${GRID}`, cursor: onClick ? "pointer" : "default" }}>
      <div style={{ width: 16, fontFamily: "'Oswald', sans-serif", fontSize: 18, color: sign === "−" ? C_BAD : sign === "+" ? C_IN : INK }}>{sign}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: strong ? 15 : 14, fontWeight: strong ? 700 : 500, color: INK }}>{label}{onClick ? <span style={{ color: MUTED, fontWeight: 400 }}> {open ? "▲" : "▼"}</span> : null}</div>
        {note && <div style={{ ...sub, marginTop: 2 }}>{note}</div>}
      </div>
      <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: strong ? 24 : 19, color: INK, whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

function ItemList({ items, empty }) {
  if (!items.length) return <div style={{ ...sub, padding: "4px 0 8px 26px" }}>{empty}</div>;
  return (
    <div style={{ padding: "0 0 8px 26px" }}>
      {items.map((it, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: INK, padding: "3px 0" }}>
          <span>{it.overdue ? "Overdue" : shortDay(it.date)} · {it.label.replace(/ \(plan\)$/, "")}</span>
          <span style={{ whiteSpace: "nowrap" }}>{money(it.amount)}</span>
        </div>
      ))}
    </div>
  );
}

function SimpleView({ h, s, asOf, onSave }) {
  const m = simpleMoney(h, s, asOf);
  const [open, setOpen] = useState(null);
  const st = STATUS[m.status];
  const toggle = (k) => setOpen(open === k ? null : k);
  return (
    <>
      <div style={{ background: st.bg, borderLeft: `5px solid ${st.edge}`, borderRadius: 6, padding: "14px 16px", marginBottom: 14 }}>
        <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 24, color: INK }}>{st.title}</div>
        <div style={{ fontSize: 14, color: INK, lineHeight: 1.5, marginTop: 4 }}>{st.line(m.left, s.minBalance)}</div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Your money, next 4 weeks</div>
        <div style={{ ...sub, marginBottom: 4 }}>Tap a line to see what's in it.</div>
        <SumRow sign="" label="In the bank now" value={money(m.bank)} note={h.bank.live ? "All your business accounts, live from the bank" : "All your business accounts, from Xero"} />
        <SumRow sign="−" label="Tax money (not yours)" value={money(m.pot)} note={`${s.setAsidePct}% of what's come in, kept for excise and GST`} onClick={() => toggle("tax")} open={open === "tax"} />
        {open === "tax" && (
          <>
            <ItemList items={m.tax} empty="No excise or GST due in the next 4 weeks." />
            {m.potShort > 0 && <div style={{ ...sub, color: C_BAD, padding: "0 0 8px 26px" }}>The tax due soon is {money(m.potShort)} more than you've put aside.</div>}
          </>
        )}
        {(m.fs.held > 0.5 || m.fs.toCome > 0.5 || m.fs.passedOn > 0) && (
          <>
            <SumRow sign="−" label="Four Seasons money (not yours)" value={money(m.fs.held)} note={m.fs.toCome > 0.5 ? `Plus ${money(m.fs.toCome)} still to come from customers, which is Four Seasons' too` : "Four Seasons Cider's share of what customers have paid"} onClick={() => toggle("fs")} open={open === "fs"} />
            {open === "fs" && <FourSeasonsDetail fs={m.fs} onSave={onSave} />}
          </>
        )}
        <SumRow sign="−" label="Has to be paid" value={money(m.outTotal)} note={`Bills, rent, payment plans and regular costs due by ${shortDay(m.until)}`} onClick={() => toggle("out")} open={open === "out"} />
        {open === "out" && <ItemList items={m.outs} empty="Nothing due." />}
        <SumRow sign="+" label="Customers should pay you" value={money(m.inTotal - m.fsIn)} note={m.fsIn > 0.5 ? `Invoices due in the next 4 weeks, less ${money(m.fsIn)} that's Four Seasons'` : "Invoices due in the next 4 weeks (if they pay on time)"} onClick={() => toggle("in")} open={open === "in"} />
        {open === "in" && <ItemList items={m.ins} empty="No invoices due." />}
        <div style={{ borderTop: `2px solid ${INK}`, marginTop: 2 }} />
        <SumRow sign="=" label="Left to spend" value={money(m.left)} strong note={`On top of sales you haven't invoiced yet. Safety cushion: ${money(s.minBalance)}`} />
      </div>
      <OldDebts m={m} s={s} />
    </>
  );
}

function FourSeasonsDetail({ fs, onSave }) {
  const [v, setV] = useState(String(fs.passedOn || ""));
  return (
    <div style={{ padding: "0 0 10px 26px", fontSize: 12.5, color: INK }}>
      {fs.paidList.map((d) => <div key={d.id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>Paid · {d.contact}{d.number ? ` · ${d.number}` : ""}</span><span>{money(d.fsPaid)}</span></div>)}
      {fs.openList.map((d) => <div key={d.id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: MUTED }}><span>Still to come · {d.contact}{d.number ? ` · ${d.number}` : ""}</span><span>{money(d.fsDue)}</span></div>)}
      <div style={{ ...sub, margin: "6px 0 4px" }}>Every time one of these is paid, put Four Seasons' share to one side. When you pay it over to Four Seasons, enter the running total here:</div>
      <div style={{ display: "flex", gap: 6 }}>
        <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="Paid over to Four Seasons so far" style={{ flex: 1, padding: "7px 10px", border: "1px solid #DDE0C8", borderRadius: 5, fontSize: 13 }} />
        <button type="button" onClick={() => onSave({ fsPassedOn: Math.max(0, Number(v) || 0) })} style={{ ...ciderBtn, padding: "6px 12px" }}>Save</button>
      </div>
    </div>
  );
}

function OldDebts({ m, s }) {
  const [open, setOpen] = useState(null);
  if (!m.oldDebts.length) return null;
  const left = m.oldTotal - m.oldCounted;
  return (
    <div style={{ ...ciderCard, borderLeft: `5px solid ${C_BAD}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <div style={ciderHead}>Old debts to catch up</div>
        <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 24, color: C_BAD }}>{money(m.oldTotal)}</div>
      </div>
      <div style={{ fontSize: 13.5, color: INK, lineHeight: 1.5, marginBottom: 8 }}>
        {m.oldDebts.length === 1 ? "One supplier is" : `${m.oldDebts.length} suppliers are`} waiting on bills that are past due in Xero.
        {m.spreading && m.oldCounted > 0.5 ? ` The sum above already pays ${money(m.oldCounted)} of this over the next 4 weeks.` : ""}
      </div>
      <div style={{ background: m.spareNow > 0.5 ? "#EAF3E2" : "#FBF3DC", borderRadius: 5, padding: "10px 12px", fontSize: 13.5, color: INK, lineHeight: 1.5, marginBottom: 10 }}>
        {m.spareNow > 0.5
          ? <>You could pay about <b>{money(m.spareNow)}</b> more off these now and still keep your {money(s.minBalance)} cushion.</>
          : m.spareIfNoCushion > 0.5
            ? <>Paying more right now would eat into your {money(s.minBalance)} cushion. If you're happy to dip into it, you could pay up to <b>{money(m.spareIfNoCushion)}</b>.</>
            : <>There's nothing spare to pay extra right now. Ring the oldest ones below and agree a small weekly amount, so they know it's coming.</>}
      </div>
      <div style={{ ...sub, marginBottom: 4 }}>Oldest first. Tap a supplier to see the bills.</div>
      {m.oldDebts.map((c) => (
        <div key={c.contact}>
          <div onClick={() => setOpen(open === c.contact ? null : c.contact)} style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${GRID}`, padding: "9px 0", cursor: "pointer" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: INK }}>{c.contact} <span style={{ color: MUTED, fontWeight: 400 }}>{open === c.contact ? "▲" : "▼"}</span></div>
              <div style={sub}>{c.daysLate > 60 ? `${Math.round(c.daysLate / 30)} months late` : `${c.daysLate} days late`} · {c.bills.length} bill{c.bills.length > 1 ? "s" : ""}</div>
            </div>
            <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 18, color: INK, whiteSpace: "nowrap" }}>{money(c.total)}</div>
          </div>
          {open === c.contact && (
            <div style={{ padding: "0 0 8px 12px" }}>
              {c.bills.map((b, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: INK, padding: "3px 0" }}>
                  <span>{b.number || "Bill"} · was due {shortDay(b.dueDate)}</span>
                  <span>{money(b.amountDue)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {left > 0.5 && <div style={{ ...sub, marginTop: 6 }}>Still to find after the next 4 weeks: {money(left)}. You can change how old debts are counted in Settings.</div>}
    </div>
  );
}

const MP_STATUS = {
  done: { bg: "#EAF3E2", edge: "#5C9A3C", title: "Covered", line: "The money is already set aside. Pay it on or before the due date." },
  canNow: { bg: "#EAF3E2", edge: "#5C9A3C", title: "You can cover it now", line: "Move the money across today so it's safe." },
  ifPaid: { bg: "#FBF3DC", edge: "#C9A227", title: "Covered once customers pay", line: "Follow the steps as each payment lands. If anyone's late, ring them straight away." },
  short: { bg: "#F8E4DD", edge: C_BAD, title: "Not enough coming in yet", line: "Do the steps below, chase every overdue customer today, and ring Customs before the due date. Don't let it slip past without talking to them." },
};

function MustPayCard({ h, s, asOf, excise, onSave }) {
  const p = mustPayPlan(h, s, asOf, excise);
  const [edit, setEdit] = useState(false);
  const [amt, setAmt] = useState("");
  if (!p) return null;
  const st = MP_STATUS[p.status];
  const n = p.next;
  const saveAmt = () => {
    const v = Number(amt);
    if (!(v > 0)) return;
    onSave({ mustPayAmounts: { ...(s.mustPayAmounts || {}), [n.key]: Math.round(v * 100) / 100 } });
    setEdit(false);
  };
  return (
    <div style={{ ...ciderCard, borderLeft: `6px solid ${st.edge}`, padding: 0, overflow: "hidden" }}>
      <div style={{ background: "#2A3324", color: "#F5F1E4", padding: "8px 14px", fontSize: 11.5, letterSpacing: "0.08em", textTransform: "uppercase" }}>Must pay first · {n.who}</div>
      <div style={{ padding: "12px 14px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: INK }}>{n.label.replace(/ \(estimate\)$/, "")}{p.sameDay.length > 1 ? ` + ${p.sameDay.length - 1} more` : ""}</div>
            <div style={sub}>Due {shortDay(n.due)} · {p.daysLeft <= 0 ? "today" : `${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} away`}{n.estimate ? " · worked out from your packaging" : ""}</div>
          </div>
          <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 30, color: INK, whiteSpace: "nowrap" }}>{money(p.need)}</div>
        </div>
        {n.editable && (
          edit ? (
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={`What Customs wants for ${n.label.replace(/ \(estimate\)$/, "")}`} style={{ flex: 1, padding: "8px 10px", border: "1px solid #DDE0C8", borderRadius: 5, fontSize: 14 }} />
              <button type="button" onClick={saveAmt} style={{ ...ciderBtn, padding: "6px 12px" }}>Save</button>
            </div>
          ) : (
            <button type="button" onClick={() => { setAmt(String(n.amount)); setEdit(true); }} style={{ background: "none", border: "none", padding: 0, marginTop: 6, color: "#2F6DB5", fontSize: 12.5, cursor: "pointer" }}>Not the right amount? Change it</button>
          )
        )}
        {p.sameDay.length > 1 && p.sameDay.map((x) => <div key={x.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: INK, paddingTop: 4 }}><span>{shortDay(x.due)} · {x.label.replace(/ \(estimate\)$/, "")}</span><span>{money(x.amount)}</span></div>)}
        <div style={{ background: st.bg, borderRadius: 5, padding: "10px 12px", marginTop: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14.5, color: INK }}>{st.title}{p.status === "short" ? `: ${money(p.short)} still to find` : ""}</div>
          <div style={{ fontSize: 13, color: INK, lineHeight: 1.45, marginTop: 2 }}>{st.line}</div>
        </div>
        <div style={{ marginTop: 10 }}>
          <SumLine label={`Already in ${p.aside ? p.aside.name : "your excise account"}`} value={money(p.asideBal)} />
          <SumLine label="In your other accounts now" value={money(p.elsewhere)} />
          <SumLine label={`Customers due to pay by ${shortDay(n.due)}`} value={money(p.comingTotal)} />
        </div>
        {p.steps.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={{ ...ciderHead, fontSize: 13, marginBottom: 4 }}>The plan</div>
            {p.steps.map((x, i) => (
              <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderTop: `1px solid ${GRID}` }}>
                <div style={{ width: 22, height: 22, borderRadius: 11, background: x.late ? C_BAD : "#5C9A3C", color: "#fff", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</div>
                <div style={{ fontSize: 13.5, color: INK, lineHeight: 1.45 }}><b>{x.when}:</b> {x.text}</div>
              </div>
            ))}
          </div>
        )}
        {p.later.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={{ ...ciderHead, fontSize: 13, marginBottom: 4 }}>Coming up after that</div>
            {p.later.map((x) => (
              <div key={x.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: INK, padding: "4px 0", borderTop: `1px solid ${GRID}` }}>
                <span>{shortDay(x.due)} · {x.label.replace(/ \(estimate\)$/, "")}{x.estimate ? " (est.)" : ""}</span>
                <span style={{ whiteSpace: "nowrap" }}>{money(x.amount)}</span>
              </div>
            ))}
            <div style={{ ...sub, marginTop: 4 }}>Easiest habit: every time a customer pays, move {s.setAsidePct}% straight into {p.aside ? p.aside.name : "your excise account"}.</div>
          </div>
        )}
      </div>
    </div>
  );
}

function SumLine({ label, value }) {
  return <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: INK, padding: "3px 0" }}><span>{label}</span><span style={{ fontWeight: 600 }}>{value}</span></div>;
}

function Overview({ h, s, asOf, setTab, excise, onSave }) {
  const fc = h.fc;
  const [more, setMore] = useState(false);
  return (
    <>
      <MustPayCard h={h} s={s} asOf={asOf} excise={excise} onSave={onSave} />
      <SimpleView h={h} s={s} asOf={asOf} onSave={onSave} />
      <button type="button" onClick={() => setMore(!more)} style={{ ...ciderBtn2, width: "100%", marginBottom: 14 }}>{more ? "Hide the detail" : "Show more detail (charts, profit, averages)"}</button>
      {more && (<>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Tile icon={Landmark} label={h.bank.live ? "In the bank (live)" : "In the bank"} value={money(h.bank.total)} note={h.bank.accounts.map((a) => `${a.name} ${money(a.balance)}`).join(" · ") + (h.bank.live ? ` · Xero shows ${money(h.bank.xeroTotal)}` : " · from Xero; link your bank in Settings for live")} />
        <Tile icon={PiggyBank} label={`Tax pot (${s.setAsidePct}%)`} value={money(h.pot.pot)} note={`${s.setAsidePct}% of ${money(h.pot.received)} received since ${shortDay(h.pot.start)}`} />
        <Tile icon={Wallet} label="Yours to spend" value={money(h.yours)} tone={h.yours < s.minBalance ? "bad" : undefined} note={h.yours < s.minBalance ? `Below your ${money(s.minBalance)} safety line` : "Bank minus the tax pot"} />
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>In plain English</div>
        {h.insights.map((t, i) => <div key={i} style={{ fontSize: 13.5, color: INK, lineHeight: 1.5, padding: "5px 0", borderTop: i ? `1px solid ${GRID}` : "none" }}>{t}</div>)}
      </div>
      <div style={ciderCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={ciderHead}>Next 13 weeks</div>
          <button type="button" onClick={() => setTab("forecast")} style={{ ...ciderBtn2, padding: "4px 10px", fontSize: 11.5 }}>Details</button>
        </div>
        <LineChart labels={fc.weeks.map((w) => w.label)} series={[{ name: "Bank", color: C_IN, values: fc.weeks.map((w) => w.balance) }, { name: "Yours to spend", color: C_OUT, values: fc.weeks.map((w) => w.yours) }]} refLine={{ value: s.minBalance, label: `Safety line ${money(s.minBalance)}` }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 14 }}>
        <Tile label="Owed to you" value={money(h.owed.owedToYou)} tone={h.owed.overdueToYou > 0 ? "bad" : undefined} note={h.owed.overdueToYou > 0 ? `${money(h.owed.overdueToYou)} overdue` : "None overdue"} />
        <Tile label="You owe" value={money(h.owed.youOwe)} note={h.owed.youOweOverdue > 0 ? `${money(h.owed.youOweOverdue)} overdue` : "Bills not yet paid"} />
        <Tile label="Emergency runway" value={h.runwayMonths != null ? `${h.runwayMonths.toFixed(1)} mths` : "—"} note="Costs covered if sales stopped" />
        <Tile icon={h.avgProfit >= 0 ? TrendingUp : TrendingDown} label="Avg monthly profit" value={money(h.avgProfit)} tone={h.avgProfit < 0 ? "bad" : undefined} note="Last 6 full months" />
        <Tile label="Avg cash change" value={money(h.avgCashChange)} tone={h.avgCashChange < 0 ? "bad" : undefined} note="Bank, per month (last 6)" />
      </div>
      {h.bank.history.length > 1 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Bank balance, last 12 months</div>
          <LineChart labels={h.bank.history.map((x) => x.label)} series={[{ name: "Bank", color: C_IN, values: h.bank.history.map((x) => x.value) }]} height={190} />
        </div>
      )}
      </>)}
      <div style={ciderNote}>Updated from Xero {shortDay(asOf)}. Everything is read-only, so nothing changes in Xero.</div>
    </>
  );
}

function ForecastTab({ h, s, onSave }) {
  const fc = h.fc;
  const [open, setOpen] = useState(null);
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>13-week forecast</div>
        <LineChart labels={fc.weeks.map((w) => w.label)} series={[{ name: "Bank", color: C_IN, values: fc.weeks.map((w) => w.balance) }, { name: "Yours to spend", color: C_OUT, values: fc.weeks.map((w) => w.yours) }]} refLine={{ value: s.minBalance, label: `Safety line ${money(s.minBalance)}` }}
          tooltipRows={(i) => <div style={{ color: MUTED }}>In {money(fc.weeks[i].in)} · Out {money(fc.weeks[i].out)}</div>} />
        {fc.low.yours < s.minBalance && <div style={{ ...ciderWarn, marginTop: 8, display: "flex", gap: 6 }}><AlertTriangle size={15} /> Dips to {money(fc.low.yours)} you can spend in the week of {fc.low.label}, below your safety line.</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
          <Check label={`Include typical sales (about ${money(fc.typical.in)} a week, from the last 12 weeks)`} checked={s.includeTypicalSales} onChange={(v) => onSave({ includeTypicalSales: v }, true)} />
          <Check label={`Include typical bills (about ${money(fc.typical.out)} a week)`} checked={s.includeTypicalSpend} onChange={(v) => onSave({ includeTypicalSpend: v }, true)} />
          <Check label="Assume overdue invoices get paid this week" checked={s.assumeOverduePaid} onChange={(v) => onSave({ assumeOverduePaid: v }, true)} />
          <Check label="Spread overdue bills over the 13 weeks (a payment plan) instead of paying them all this week" checked={s.overdueBills === "spread"} onChange={(v) => onSave({ overdueBills: v ? "spread" : "now" }, true)} />
        </div>
        <div style={{ ...ciderNote, marginTop: 8 }}>Each week uses whatever is bigger: the invoices and bills actually due that week, or your typical week. Excise comes from what you've packaged in Brewpoint. GST is an estimate (set its dates in Settings). Wages, rent and loans that don't go through Xero bills go in Settings → Regular costs.</div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Week by week</div>
        {fc.weeks.map((w) => (
          <div key={w.i} style={{ borderTop: `1px solid ${GRID}` }}>
            <button type="button" onClick={() => setOpen(open === w.i ? null : w.i)} style={{ ...row, borderTop: "none", width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
              <span>Week of <b>{w.label}</b><span style={sub}>In {money(w.in)} · Out {money(w.out)}{w.tax ? ` (incl. tax ${money(w.tax)})` : ""}</span></span>
              <span style={{ textAlign: "right" }}><b>{money(w.balance)}</b><span style={{ ...sub, color: w.yours < s.minBalance ? C_BAD : MUTED }}>yours {money(w.yours)}</span></span>
            </button>
            {open === w.i && (
              <div style={{ padding: "0 0 8px 10px" }}>
                {w.items.length === 0 && <div style={ciderNote}>Nothing specific due. This week is your typical week.</div>}
                {w.items.sort((a, b) => b.amount - a.amount).map((it, k) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: INK, padding: "2px 0" }}>
                    <span>{it.kind === "bill" || it.kind === "regular" || it.kind === "excise" || it.kind === "gst" ? "−" : "+"} {it.label}{it.overdue ? " (overdue)" : ""}</span>
                    <span>{money(it.amount)}</span>
                  </div>
                ))}
                {s.includeTypicalSales && w.salesIn > w.inKnown && <div style={{ ...ciderNote }}>+ typical sales top-up {money(w.salesIn - w.inKnown)}</div>}
                {s.includeTypicalSpend && w.spendOut > w.outKnown && <div style={{ ...ciderNote }}>− typical bills top-up {money(w.spendOut - w.outKnown)}</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function OwedTab({ data, asOf }) {
  const o = owedSummary(data, asOf);
  const [openC, setOpenC] = useState(null);
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>Owed to you · {money(o.owedToYou)}{o.overdueToYou > 0 ? ` (${money(o.overdueToYou)} overdue)` : ""}</div>
        {o.customers.length === 0 && <div style={ciderNote}>Nobody owes you anything right now.</div>}
        {o.customers.map((c) => (
          <div key={c.contact} style={{ borderTop: `1px solid ${GRID}` }}>
            <button type="button" onClick={() => setOpenC(openC === c.contact ? null : c.contact)} style={{ ...row, borderTop: "none", width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
              <span><b>{c.contact}</b><span style={{ ...sub, color: c.overdue > 0 ? C_BAD : MUTED }}>{c.overdue > 0 ? `${money(c.overdue)} overdue · oldest ${c.oldestDays} days late` : "Not overdue"}</span></span>
              <b>{money(c.total)}</b>
            </button>
            {openC === c.contact && c.invoices.map((d) => (
              <div key={d.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: INK, padding: "2px 0 2px 10px" }}>
                <span>{d.number || "Invoice"} · dated {d.date ? shortDay(d.date) : "—"} · due {d.dueDate ? shortDay(d.dueDate) : "—"}{d.dueDate && d.dueDate < asOf ? " (overdue)" : ""}</span>
                <span>{money(d.amountDue, { cents: true })}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {o.drafts.length > 0 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Orders waiting in Xero as drafts · {money(o.drafts.reduce((a, d) => a + d.total, 0))}</div>
          <div style={{ ...ciderNote, marginBottom: 6 }}>Not invoiced yet (e.g. Upstock orders). Counted as coming in about 20 days out.</div>
          {o.drafts.map((d) => <div key={d.id} style={row}><span>{d.contact}<span style={sub}>{d.date ? shortDay(d.date) : ""}{d.reference ? ` · ${d.reference}` : ""}</span></span><span>{money(d.total, { cents: true })}</span></div>)}
        </div>
      )}
      <div style={ciderCard}>
        <div style={ciderHead}>You owe · {money(o.youOwe)}{o.youOweOverdue > 0 ? ` (${money(o.youOweOverdue)} overdue)` : ""}</div>
        {o.bills.length === 0 && <div style={ciderNote}>No unpaid bills in Xero.</div>}
        {o.bills.map((d) => (
          <div key={d.id} style={row}>
            <span>{d.contact}<span style={{ ...sub, color: d.dueDate && d.dueDate < asOf ? C_BAD : MUTED }}>{d.dueDate ? `due ${shortDay(d.dueDate)}${d.dueDate < asOf ? " (overdue)" : ""}` : "no due date"}{d.number ? ` · ${d.number}` : ""}</span></span>
            <span>{money(d.amountDue, { cents: true })}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function ProfitTab({ h, s }) {
  const months = h.pnl.months;
  const full = months.filter((m) => !m.partial);
  const cur = months.find((m) => m.partial);
  // Where the money goes: last 3 full months vs the 3 before.
  const spend = useMemo(() => {
    const n = h.pnl.months.length;
    // account values are newest-first: index 1..3 = last 3 full months, 4..6 the 3 before
    return h.pnl.accounts.map((a) => ({ name: a.name, section: a.section, recent: (a.values[1] || 0) + (a.values[2] || 0) + (a.values[3] || 0), before: (a.values[4] || 0) + (a.values[5] || 0) + (a.values[6] || 0), n }))
      .filter((a) => a.recent > 0).sort((a, b) => b.recent - a.recent).slice(0, 10);
  }, [h.pnl]);
  const total3 = spend.reduce((a, x) => a + x.recent, 0) || 1;
  const target = Number(s.budget.salesMonthly) || 0;
  const pTarget = Number(s.budget.profitMonthly) || 0;
  return (
    <>
      {(target > 0 || pTarget > 0) && cur && (
        <div style={ciderCard}>
          <div style={ciderHead}>This month vs your targets</div>
          {target > 0 && <Progress label="Sales" value={cur.income} target={target} />}
          {pTarget > 0 && <Progress label="Profit" value={cur.net} target={pTarget} />}
          <div style={ciderNote}>Month to date. Change the targets in Settings.</div>
        </div>
      )}
      <div style={ciderCard}>
        <div style={ciderHead}>Profit by month</div>
        <BarChart labels={months.map((m) => (m.partial ? `${m.label}*` : m.label))} series={[{ name: "Net profit", color: (v) => (v < 0 ? C_BAD : C_IN), values: months.map((m) => m.net), faded: (i) => months[i].partial }]} />
        <div style={ciderNote}>* this month so far. Green is a profit and red is a loss.</div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Sales vs costs</div>
        <BarChart labels={months.map((m) => m.label)} series={[{ name: "Sales", color: C_IN, values: months.map((m) => m.income) }, { name: "Costs", color: C_OUT, values: months.map((m) => m.cogs + m.expenses) }]} />
        {target > 0 && <div style={ciderNote}>Your sales target: {money(target)} a month.</div>}
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Month by month</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5, color: INK }}>
            <thead><tr>{["Month", "Sales", "Cost of sales", "Gross margin", "Expenses", "Profit"].map((t, i) => <th key={t} style={{ textAlign: i ? "right" : "left", color: MUTED, fontWeight: 400, padding: "4px 6px" }}>{t}</th>)}</tr></thead>
            <tbody>
              {[...months].reverse().map((m) => (
                <tr key={m.month} style={{ borderTop: `1px solid ${GRID}` }}>
                  <td style={{ padding: "6px" }}>{m.label}{m.partial ? " (so far)" : ""}</td>
                  <td style={{ padding: "6px", textAlign: "right" }}>{money(m.income)}</td>
                  <td style={{ padding: "6px", textAlign: "right" }}>{money(m.cogs)}</td>
                  <td style={{ padding: "6px", textAlign: "right" }}>{m.income ? `${Math.round((m.gross / m.income) * 100)}%` : "—"}</td>
                  <td style={{ padding: "6px", textAlign: "right" }}>{money(m.expenses)}</td>
                  <td style={{ padding: "6px", textAlign: "right", color: m.net < 0 ? C_BAD : INK, fontWeight: 600 }}>{money(m.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {spend.length > 0 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Where the money goes (last 3 full months)</div>
          {spend.map((a) => {
            const ch = a.before > 0 ? ((a.recent - a.before) / a.before) * 100 : null;
            return (
              <div key={a.name} style={{ padding: "6px 0", borderTop: `1px solid ${GRID}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: INK }}>
                  <span>{a.name}<span style={sub}>{a.section}{ch != null ? ` · ${ch >= 0 ? "up" : "down"} ${Math.abs(ch).toFixed(0)}% on the 3 months before` : ""}</span></span>
                  <b>{money(a.recent)}</b>
                </div>
                <div style={{ height: 6, background: GRID, borderRadius: 3, marginTop: 4 }}><div style={{ width: `${(a.recent / total3) * 100}%`, height: 6, background: C_OUT, borderRadius: 3 }} /></div>
              </div>
            );
          })}
        </div>
      )}
      {full.length === 0 && <div style={ciderNote}>No profit and loss figures came back from Xero.</div>}
    </>
  );
}

function Progress({ label, value, target }) {
  const pct = target ? Math.max(0, Math.min(100, (value / target) * 100)) : 0;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: INK }}><span>{label}</span><span><b>{money(value)}</b> of {money(target)} ({Math.round((value / target) * 100)}%)</span></div>
      <div style={{ height: 8, background: GRID, borderRadius: 4, marginTop: 4 }}><div style={{ width: `${pct}%`, height: 8, background: C_IN, borderRadius: 4 }} /></div>
    </div>
  );
}

const SCENARIO_KINDS = [
  ["oneOffOut", "One-off cost (e.g. new fermenter)"],
  ["oneOffIn", "One-off money in"],
  ["monthlyOut", "New monthly cost (e.g. a staff member)"],
  ["monthlyIn", "New monthly income"],
  ["salesPct", "Sales change (%)"],
];

function WhatIfTab({ data, s, asOf, excise, onSave }) {
  const blank = { name: "", type: "oneOffOut", amount: "", pct: "", date: asOf };
  const [d, setD] = useState(blank);
  const base = useMemo(() => forecast({ data, settings: s, asOf, excise, useScenarios: false }), [data, s, asOf, excise]);
  const withS = useMemo(() => forecast({ data, settings: s, asOf, excise, useScenarios: true }), [data, s, asOf, excise]);
  const active = s.scenarios.filter((x) => x.active !== false);
  const add = () => {
    if (!d.name.trim()) return;
    const kind = d.type.startsWith("oneOff") ? "oneOff" : d.type.startsWith("monthly") ? "monthly" : "salesPct";
    const direction = d.type.endsWith("In") ? "in" : "out";
    onSave({ scenarios: [...s.scenarios, { id: uid(), name: d.name.trim(), kind, direction, amount: Number(d.amount) || 0, pct: Number(d.pct) || 0, date: d.date || asOf, active: true }] });
    setD(blank);
  };
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>Can I afford it?</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <TextField label="What is it?" value={d.name} onChange={(v) => setD({ ...d, name: v })} />
          <div style={grid2}>
            <SelectField label="Type" value={(SCENARIO_KINDS.find(([k]) => k === d.type) || SCENARIO_KINDS[0])[1]} onChange={(v) => setD({ ...d, type: (SCENARIO_KINDS.find(([, l]) => l === v) || SCENARIO_KINDS[0])[0] })} options={SCENARIO_KINDS.map(([, l]) => l)} />
            <TextField label={d.type.startsWith("monthly") ? "Starting" : d.type === "salesPct" ? "From" : "When"} type="date" value={d.date} onChange={(v) => setD({ ...d, date: v })} />
          </div>
          {d.type === "salesPct"
            ? <NumberField label="Sales change" value={d.pct} onChange={(v) => setD({ ...d, pct: v })} suffix="%" />
            : <NumberField label={d.type.startsWith("monthly") ? "Amount each month (incl. GST)" : "Amount (incl. GST)"} value={d.amount} onChange={(v) => setD({ ...d, amount: v })} suffix="$" />}
          <button type="button" onClick={add} disabled={!d.name.trim()} style={{ ...ciderBtn, opacity: d.name.trim() ? 1 : 0.5 }}>Add to the forecast</button>
        </div>
      </div>
      {s.scenarios.length > 0 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Your what-ifs</div>
          {s.scenarios.map((x) => (
            <div key={x.id} style={{ ...row, alignItems: "center" }}>
              <Check label={`${x.name} · ${x.kind === "salesPct" ? `${x.pct > 0 ? "+" : ""}${x.pct}% sales from ${shortDay(x.date)}` : `${x.direction === "in" ? "+" : "−"}${money(x.amount)}${x.kind === "monthly" ? " a month from" : " on"} ${shortDay(x.date)}`}`}
                checked={x.active !== false} onChange={(v) => onSave({ scenarios: s.scenarios.map((y) => (y.id === x.id ? { ...y, active: v } : y)) }, true)} />
              <button type="button" onClick={() => onSave({ scenarios: s.scenarios.filter((y) => y.id !== x.id) }, true)} style={{ background: "none", border: "none", color: MUTED, cursor: "pointer" }} aria-label="Remove"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
      <div style={ciderCard}>
        <div style={ciderHead}>{active.length ? "With vs without your what-ifs" : "Add a what-if to see the difference"}</div>
        <LineChart labels={base.weeks.map((w) => w.label)} series={[{ name: "As things are", color: C_IN, values: base.weeks.map((w) => w.yours) }, ...(active.length ? [{ name: "With what-ifs", color: C_OUT, values: withS.weeks.map((w) => w.yours), dashed: true }] : [])]} refLine={{ value: s.minBalance, label: `Safety line ${money(s.minBalance)}` }} />
        {active.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
            <Tile label="Lowest point" value={money(withS.low.yours)} tone={withS.low.yours < s.minBalance ? "bad" : undefined} note={`was ${money(base.low.yours)} (week of ${withS.low.label})`} />
            <Tile label="In 13 weeks" value={money(withS.end.yours)} tone={withS.end.yours < 0 ? "bad" : undefined} note={`was ${money(base.end.yours)}`} />
          </div>
        )}
        {active.length > 0 && <div style={{ ...ciderNote, marginTop: 8 }}>{withS.low.yours >= s.minBalance ? "Looks affordable: you stay above your safety line the whole way." : `Tight: you'd drop below your ${money(s.minBalance)} safety line. Try a later date, a smaller amount, or chasing overdue invoices first.`}</div>}
        <div style={{ ...ciderNote, marginTop: 6 }}>Showing money that's yours to spend (bank minus the tax pot).</div>
      </div>
    </>
  );
}

function SettingsTab({ s, asOf, onSave, bank }) {
  const [d, setD] = useState({ setAsidePct: String(s.setAsidePct), minBalance: String(s.minBalance), gstPeriodMonths: String(s.gstPeriodMonths), gstNextPeriodEnd: s.gstNextPeriodEnd || "", salesMonthly: s.budget.salesMonthly ?? "", profitMonthly: s.budget.profitMonthly ?? "" });
  const [r, setR] = useState({ name: "", amount: "", kind: "out", every: "month", next: asOf });
  const EVERY = [["week", "Weekly"], ["fortnight", "Fortnightly"], ["month", "Monthly"], ["quarter", "Quarterly"]];
  return (
    <>
      {bank?.call && <BankCard bank={bank} s={s} onSave={onSave} />}
      <div style={ciderCard}>
        <div style={ciderHead}>Tax pot</div>
        <div style={grid2}>
          <NumberField label="Put aside from money received" value={d.setAsidePct} onChange={(v) => setD({ ...d, setAsidePct: v })} suffix="%" />
          <NumberField label="Safety line (warn below)" value={d.minBalance} onChange={(v) => setD({ ...d, minBalance: v })} suffix="$" />
        </div>
        <div style={{ ...ciderNote, margin: "8px 0" }}>The pot counts {s.setAsidePct}% of every customer payment since {shortDay(s.potStart || `${asOf.slice(0, 7)}-01`)}. When you've paid your GST or excise, start it again.</div>
        <button type="button" onClick={() => onSave({ potStart: asOf })} style={ciderBtn2}>I've just paid my tax: start the pot again from today</button>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>GST</div>
        <div style={grid2}>
          <SelectField label="GST period" value={d.gstPeriodMonths === "1" ? "Monthly" : d.gstPeriodMonths === "6" ? "Six-monthly" : "Two-monthly"} onChange={(v) => setD({ ...d, gstPeriodMonths: v === "Monthly" ? "1" : v === "Six-monthly" ? "6" : "2" })} options={["Monthly", "Two-monthly", "Six-monthly"]} />
          <TextField label="Your next GST period ends" type="date" value={d.gstNextPeriodEnd} onChange={(v) => setD({ ...d, gstNextPeriodEnd: v })} />
        </div>
        {d.gstNextPeriodEnd && <div style={{ ...ciderNote, marginTop: 6 }}>Due {shortDay(gstDueDate(d.gstNextPeriodEnd))}. The forecast estimates the amount from your typical money in and out.</div>}
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Monthly targets</div>
        <div style={grid2}>
          <NumberField label="Sales target (ex GST)" value={d.salesMonthly} onChange={(v) => setD({ ...d, salesMonthly: v })} suffix="$" />
          <NumberField label="Profit target" value={d.profitMonthly} onChange={(v) => setD({ ...d, profitMonthly: v })} suffix="$" />
        </div>
      </div>
      <button type="button" style={{ ...ciderBtn, width: "100%", marginBottom: 14 }} onClick={() => onSave({
        setAsidePct: Number(d.setAsidePct) || 0, minBalance: Number(d.minBalance) || 0, gstPeriodMonths: Number(d.gstPeriodMonths) || 2, gstNextPeriodEnd: d.gstNextPeriodEnd || null,
        budget: { salesMonthly: d.salesMonthly === "" ? null : Number(d.salesMonthly), profitMonthly: d.profitMonthly === "" ? null : Number(d.profitMonthly) },
      })}>Save settings</button>
      <div style={ciderCard}>
        <div style={ciderHead}>Regular costs not billed in Xero</div>
        <div style={{ ...ciderNote, marginBottom: 8 }}>Wages, rent, loan repayments, drawings, kit hire, payment plans: anything paid straight from the bank that isn't a bill in Xero. Amounts include GST. For a payment plan, put the total still owed and it stops once it's paid off.</div>
        {s.regular.map((x) => (
          <div key={x.id} style={{ ...row, alignItems: "center" }}>
            <span>{x.name}<span style={sub}>{x.kind === "in" ? "+" : "−"}{money(x.amount)} {(EVERY.find(([k]) => k === x.every) || ["", ""])[1].toLowerCase()} · next {shortDay(x.next)}{Number(x.owed) > 0 ? ` · plan: ${money(x.owed)} left, last payment ${shortDay(planEnd(x))}` : ""}</span></span>
            <button type="button" onClick={() => onSave({ regular: s.regular.filter((y) => y.id !== x.id) }, true)} style={{ background: "none", border: "none", color: MUTED, cursor: "pointer" }} aria-label="Remove"><Trash2 size={14} /></button>
          </div>
        ))}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
          <div style={grid2}>
            <TextField label="What (e.g. Wages)" value={r.name} onChange={(v) => setR({ ...r, name: v })} />
            <NumberField label="Amount" value={r.amount} onChange={(v) => setR({ ...r, amount: v })} suffix="$" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <SelectField label="How often" value={(EVERY.find(([k]) => k === r.every) || EVERY[2])[1]} onChange={(v) => setR({ ...r, every: (EVERY.find(([, l]) => l === v) || EVERY[2])[0] })} options={EVERY.map(([, l]) => l)} />
            <TextField label="Next one" type="date" value={r.next} onChange={(v) => setR({ ...r, next: v })} />
            <SelectField label="Money" value={r.kind === "in" ? "Coming in" : "Going out"} onChange={(v) => setR({ ...r, kind: v === "Coming in" ? "in" : "out" })} options={["Going out", "Coming in"]} />
          </div>
          <NumberField label="Payment plan? Total still owed (leave blank if it never ends)" value={r.owed || ""} onChange={(v) => setR({ ...r, owed: v })} suffix="$" />
          <button type="button" disabled={!r.name.trim() || !(Number(r.amount) > 0)} onClick={() => { onSave({ regular: [...s.regular, { id: uid(), name: r.name.trim(), amount: Number(r.amount), kind: r.kind, every: r.every, next: r.next || asOf, active: true, ...(Number(r.owed) > 0 ? { owed: Number(r.owed) } : {}) }] }, true); setR({ name: "", amount: "", kind: "out", every: "month", next: asOf, owed: "" }); }} style={{ ...ciderBtn2, opacity: r.name.trim() && Number(r.amount) > 0 ? 1 : 0.5 }}>Add regular cost</button>
        </div>
      </div>
    </>
  );
}


// ─── Bank link (Akahu personal app) ─────────────────────────────────────────
function BankCard({ bank, s, onSave }) {
  const [app, setApp] = useState("");
  const [user, setUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const chosen = Array.isArray(s.bankAccountIds) ? s.bankAccountIds : null;
  const connect = async () => {
    setBusy(true); setMsg("");
    const r = await bank.call("connect", { appToken: app, userToken: user });
    setBusy(false);
    if (r?.error) { setMsg(r.error); return; }
    setApp(""); setUser(""); bank.reload();
  };
  const toggle = (id) => {
    const all = bank.accounts.map((a) => a.id);
    const cur = chosen || all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onSave({ bankAccountIds: next }, true);
  };
  return (
    <div style={ciderCard}>
      <div style={ciderHead}>Bank link (Akahu)</div>
      {!bank.connected ? (
        <>
          <div style={{ ...ciderNote, marginBottom: 8 }}>
            Shows your real bank balance, live, instead of Xero's last reconciled figure. Read-only: it can't move money.
            In my.akahu.nz go to Developers, create a personal app, connect your bank, then copy the App token and User token here.
            They're saved on the server and never shown again.
          </div>
          <div style={grid2}>
            <TextField label="App token (app_token_…)" type="password" value={app} onChange={setApp} />
            <TextField label="User token (user_token_…)" type="password" value={user} onChange={setUser} />
          </div>
          <button type="button" disabled={busy || !app.trim() || !user.trim()} onClick={connect} style={{ ...ciderBtn, marginTop: 8, opacity: busy || !app.trim() || !user.trim() ? 0.5 : 1 }}>{busy ? "Checking…" : "Link bank"}</button>
          {msg && <div style={{ ...ciderWarn, marginTop: 8 }}>{msg}</div>}
        </>
      ) : (
        <>
          <div style={{ ...ciderNote, marginBottom: 8 }}>Linked{bank.connectedAt ? ` ${shortDay(bank.connectedAt.slice(0, 10))}` : ""}. Tick the accounts that count as the business's money.</div>
          {bank.error && <div style={{ ...ciderWarn, marginBottom: 8 }}>{bank.error}</div>}
          {bank.accounts.map((a) => (
            <label key={a.id} style={{ ...row, alignItems: "center", cursor: "pointer" }}>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={!chosen || chosen.includes(a.id)} onChange={() => toggle(a.id)} />
                <span>{a.name}<span style={sub}>{a.bank}{a.formatted ? ` · ${a.formatted}` : ""}</span></span>
              </span>
              <span>{money(a.balance)}</span>
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" onClick={bank.reload} style={ciderBtn2}>Refresh balances</button>
            <button type="button" disabled={busy} onClick={async () => { setBusy(true); setMsg(""); const r = await bank.call("audit").catch((e) => ({ error: String(e) })); setBusy(false); setMsg(r?.error ? r.error : "Done. Ask Claude to look at the bank vs Xero comparison."); }} style={ciderBtn2}>{busy ? "Comparing… (up to a minute)" : "Compare bank with Xero"}</button>
            <button type="button" onClick={async () => { await bank.call("disconnect"); onSave({ bankAccountIds: null }, true); bank.reload(); }} style={ciderBtn2}>Unlink</button>
          </div>
          {msg && <div style={{ ...ciderNote, marginTop: 8 }}>{msg}</div>}
        </>
      )}
    </div>
  );
}

function useBank(callBank, enabled) {
  const [state, setState] = useState({ connected: false, accounts: [], error: "", connectedAt: null, fetchedAt: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled || !callBank) return undefined;
    let dead = false;
    (async () => {
      const st = await callBank("status").catch(() => null);
      if (dead || !st) return;
      if (!st.connected) { setState({ connected: false, accounts: [], error: "", connectedAt: null, fetchedAt: null }); return; }
      const ac = await callBank("accounts").catch((e) => ({ error: String(e) }));
      if (dead) return;
      setState({ connected: true, connectedAt: st.connectedAt, accounts: ac?.accounts || [], fetchedAt: ac?.fetchedAt || null, error: ac?.error || "" });
    })();
    return () => { dead = true; };
  }, [callBank, enabled, tick]);
  return { ...state, call: callBank, reload: () => setTick((t) => t + 1) };
}

// ─── Page ───────────────────────────────────────────────────────────────────
export function CashflowView({ data: xeroData, loading, error, onRefresh, settings: raw, onSaveSettings, batches, abvMethod, exciseReturns, asOf, xeroConnected, callBank }) {
  const [tab, setTab] = useState("overview");
  const s = cashflowSettings(raw);
  const bank = useBank(callBank, !!callBank);
  const data = useMemo(() => {
    if (!xeroData || !bank.connected || !bank.accounts.length) return xeroData;
    const ids = Array.isArray(s.bankAccountIds) ? s.bankAccountIds : null;
    const accounts = bank.accounts.filter((a) => !ids || ids.includes(a.id));
    return accounts.length ? { ...xeroData, liveBank: { accounts, fetchedAt: bank.fetchedAt } } : xeroData;
  }, [xeroData, bank.connected, bank.accounts, bank.fetchedAt, raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const excise = useMemo(() => exciseSchedule(batches, abvMethod, exciseReturns, asOf), [batches, abvMethod, exciseReturns, asOf]);
  const h = useMemo(() => (data ? headline({ data, settings: s, asOf, excise }) : null), [data, raw, asOf, excise]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch, quiet) => onSaveSettings({ ...(raw || {}), ...patch }, quiet);
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 14 }}>
        <div>
          <h1 style={{ fontFamily: "'Oswald', sans-serif", fontSize: 26, color: INK, margin: "0 0 4px", fontWeight: 500 }}>Cashflow</h1>
          <div style={ciderNote}>Your Xero numbers made simple: what's in the bank, what's really yours, what's coming, and whether you can afford it.</div>
        </div>
        {xeroConnected && <button type="button" onClick={onRefresh} disabled={loading} style={{ ...ciderBtn2, display: "inline-flex", gap: 6, alignItems: "center", flexShrink: 0 }}><RefreshCw size={14} /> {loading ? "Loading…" : "Refresh"}</button>}
      </div>
      {!xeroConnected && <div style={ciderWarn}>Connect Xero in Settings to see your cashflow.</div>}
      {error && <div style={{ ...ciderWarn, marginBottom: 14 }}>{error}</div>}
      {xeroConnected && !data && loading && <div style={ciderNote}>Getting your numbers from Xero… this takes about 10–20 seconds.</div>}
      {data?.warnings?.length > 0 && <div style={{ ...ciderNote, marginBottom: 10 }}>Some Xero data couldn't be read ({data.warnings.join("; ")}). The rest still works.</div>}
      {h && (
        <>
          <Tabs tab={tab} setTab={setTab} tabs={[["overview", "Summary"], ["forecast", "Next 13 weeks"], ["owed", "Who owes who"], ["profit", "Profit"], ["whatif", "What if"], ["settings", "Settings"]]} />
          {tab === "overview" && <Overview h={h} s={s} asOf={asOf} setTab={setTab} excise={excise} onSave={save} />}
          {tab === "forecast" && <ForecastTab h={h} s={s} onSave={save} />}
          {tab === "owed" && <OwedTab data={data} asOf={asOf} />}
          {tab === "profit" && <ProfitTab h={h} s={s} />}
          {tab === "whatif" && <WhatIfTab data={data} s={s} asOf={asOf} excise={excise} onSave={save} />}
          {tab === "settings" && <SettingsTab s={s} asOf={asOf} onSave={save} bank={bank} />}
        </>
      )}
    </div>
  );
}

export { addDays };

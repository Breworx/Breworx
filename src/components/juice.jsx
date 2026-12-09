import { useMemo, useState } from "react";
import { Trash2, AlertTriangle, CheckCircle2, Printer, Apple } from "lucide-react";
import { Modal, NumberField, TextField, SelectField, EmptyState } from "./ui";
import { ciderCard, ciderHead, ciderNote, ciderWarn, ciderBtn, ciderBtn2, grid2 } from "./cider";
import { uid } from "../lib/production";
import { today } from "../lib/utils";
import {
  DISPATCH_CHANNELS, channelLabel, defaultPrice, dispatchLitres, dispatchValue, fillLitres, fillPass, financeByMonth, intakeUse, juiceSettings,
  lotMoney, lotSummary, money, nextCode, pasteurisePass, traceIntake, packFor, isBulk, PACK_KINDS, PACK_COST_PARTS, packCostTotal, stockItems, lowStock, stockAfterFill, juiceCustomers, findCustomer, priceFor, finishedStock, allocatePack, orderShortfalls, orderValue, withholdingClashes, safeToPickFrom,
} from "../lib/juice";
import { monthLabelFromKey } from "../lib/excise";

const r1 = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : String(Math.round(Number(v) * 10) / 10));
const nowTime = () => new Date().toTimeString().slice(0, 5);
const row = { display: "flex", justifyContent: "space-between", gap: 8, borderTop: "1px solid #EEF0E2", padding: "8px 0", fontSize: 12.5, color: "#2A3324" };
const sub = { display: "block", color: "#9BA88A", fontSize: 11.5 };
const ok = { color: "#3E7A26", fontWeight: 600 };
const bad = { color: "#B5502F", fontWeight: 600 };
const binBtn = { background: "none", border: "none", color: "#9BA88A", cursor: "pointer" };

function Check({ label, checked, onChange }) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "#2A3324", cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, accentColor: "#5C9A3C" }} />
      {label}
    </label>
  );
}

function Tabs({ tabs, tab, setTab }) {
  return (
    <div style={{ display: "flex", border: "1px solid #DDE0C8", borderRadius: 5, overflowX: "auto", marginBottom: 14, WebkitOverflowScrolling: "touch" }}>
      {tabs.map(([k, label]) => (
        <button key={k} type="button" data-tour={`juice-tab-${k}`} onClick={() => setTab(k)} style={{ flex: "1 0 auto", whiteSpace: "nowrap", background: tab === k ? "#5C9A3C" : "#F5F1E4", border: "none", padding: "10px 12px", fontSize: 12.5, color: tab === k ? "#16191A" : "#5C6B54", cursor: "pointer" }}>{label}</button>
      ))}
    </div>
  );
}

// ─── Fruit in ───────────────────────────────────────────────────────────────
function FruitTab({ intakes, lots, sprays, userName, onSaveIntake, onDeleteIntake, onSendBill, onSaveSpray, onDeleteSpray }) {
  const blank = () => ({ date: today(), bought: false, supplier: "", cost: "", invoiceRef: "", source: "", block: "", variety: "", bins: "", kg: "", sorted: false, washed: false, notes: "", receivedBy: userName || "" });
  const [sending, setSending] = useState(null);
  const [d, setD] = useState(blank);
  const set = (p) => setD((x) => ({ ...x, ...p }));
  const clashes = d.bought ? [] : withholdingClashes(sprays || [], d.block, d.date);
  const [whpOk, setWhpOk] = useState(false);
  const canSave = (Number(d.bins) > 0 || Number(d.kg) > 0) && d.sorted && (!d.bought || d.supplier.trim()) && (clashes.length === 0 || whpOk);
  const save = async () => {
    if (!canSave) return;
    const code = nextCode("F", d.date, intakes.map((i) => i.code));
    const okSaved = await onSaveIntake({ ...d, code });
    if (okSaved !== false) setWhpOk(false);
    if (okSaved !== false) setD({ ...blank(), bought: d.bought, supplier: d.supplier, source: d.source, date: d.date, receivedBy: d.receivedBy });
  };
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>Fruit in</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", border: "1px solid #DDE0C8", borderRadius: 4, overflow: "hidden" }}>
            {[[false, "Our own orchard"], [true, "Bought from a supplier"]].map(([b, label]) => (
              <button key={label} type="button" onClick={() => set({ bought: b })} style={{ flex: 1, background: d.bought === b ? "#5C9A3C" : "#F5F1E4", border: "none", padding: 8, fontSize: 12.5, color: d.bought === b ? "#16191A" : "#5C6B54", cursor: "pointer" }}>{label}</button>
            ))}
          </div>
          <div style={grid2}>
            <TextField label="Date picked / received" type="date" value={d.date} onChange={(v) => set({ date: v })} />
            {d.bought
              ? <TextField label="Supplier (as in Xero)" value={d.supplier} onChange={(v) => set({ supplier: v })} />
              : <TextField label="Orchard" value={d.source} onChange={(v) => set({ source: v })} />}
          </div>
          {d.bought && (
            <div style={grid2}>
              <TextField label="Where it was grown (orchard / region)" value={d.source} onChange={(v) => set({ source: v })} />
              <NumberField label="Cost ex GST" value={d.cost} onChange={(v) => set({ cost: v })} suffix="$" />
              <TextField label="Their invoice / docket no." value={d.invoiceRef} onChange={(v) => set({ invoiceRef: v })} />
            </div>
          )}
          <div style={grid2}>
            <TextField label="Block or row" value={d.block} onChange={(v) => set({ block: v })} />
            <TextField label="Variety" value={d.variety} onChange={(v) => set({ variety: v })} />
          </div>
          <div style={grid2}>
            <NumberField label="Bins" value={d.bins} onChange={(v) => set({ bins: v })} />
            <NumberField label="Weight" value={d.kg} onChange={(v) => set({ kg: v })} suffix="kg" />
          </div>
          {clashes.length > 0 && (
            <div style={ciderWarn}>
              Spray withholding period: {clashes.map((c) => `${c.product} on ${c.block || "the whole orchard"} (${c.date}) — not safe to pick until ${safeToPickFrom(c)}`).join("; ")}.
              <div style={{ marginTop: 6 }}><Check label="I've checked — this fruit is OK to use (note why below)" checked={whpOk} onChange={setWhpOk} /></div>
            </div>
          )}
          <Check label="Sorted: rotten, mouldy and damaged fruit removed" checked={d.sorted} onChange={(v) => set({ sorted: v })} />
          <Check label="Washed before pressing" checked={d.washed} onChange={(v) => set({ washed: v })} />
          <div style={grid2}>
            <TextField label="Received by" value={d.receivedBy} onChange={(v) => set({ receivedBy: v })} />
            <TextField label="Notes (condition, ground fruit, etc.)" value={d.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <div style={ciderNote}>Enter bins, kg or both. Fruit has to be sorted before it's recorded, because rotten fruit is the main juice hazard (mould toxins aren't killed by heat).</div>
          <button type="button" onClick={save} disabled={!canSave} style={{ ...ciderBtn, opacity: canSave ? 1 : 0.5 }}>Record fruit in</button>
        </div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Recent fruit</div>
        {intakes.length === 0 && <div style={ciderNote}>Nothing recorded yet.</div>}
        {intakes.slice(0, 60).map((i) => {
          const used = intakeUse(i.id, lots);
          return (
            <div key={i.id} style={row}>
              <span>
                <b>{i.code}</b> · {i.variety || "Fruit"}{i.bought ? ` · bought from ${i.supplier}` : ""}{i.source ? ` · ${i.source}` : ""}{i.block ? ` (${i.block})` : ""}{i.cost != null ? ` · ${money(i.cost)}` : ""}
                <span style={sub}>
                  {i.date}{i.bins != null ? ` · ${i.bins} bins` : ""}{i.kg != null ? ` · ${i.kg} kg` : ""} · {i.sorted ? "sorted" : "NOT sorted"}{i.washed ? ", washed" : ""}{i.receivedBy ? ` · ${i.receivedBy}` : ""}
                  {used.length ? ` · pressed into ${used.join(", ")}` : " · not pressed yet"}
                </span>
              </span>
              <span style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                {i.bought && i.cost > 0 && onSendBill && (i.xeroBillId
                  ? <span style={{ fontSize: 11, color: "#3E7A26" }}>Bill in Xero</span>
                  : <button type="button" disabled={sending === i.id} onClick={async () => { setSending(i.id); await onSendBill(i); setSending(null); }} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 11.5 }}>{sending === i.id ? "Sending…" : "Bill to Xero"}</button>)}
                {!used.length && !i.xeroBillId && <button type="button" onClick={() => onDeleteIntake(i.id)} aria-label="Delete" style={binBtn}><Trash2 size={14} /></button>}
              </span>
            </div>
          );
        })}
      </div>
      <SprayDiaryCard sprays={sprays || []} userName={userName} onSaveSpray={onSaveSpray} onDeleteSpray={onDeleteSpray} />
    </>
  );
}

function SprayDiaryCard({ sprays, userName, onSaveSpray, onDeleteSpray }) {
  const blank = () => ({ date: today(), block: "", product: "", rate: "", waterL: "", withholdingDays: "", reason: "", appliedBy: userName || "", notes: "" });
  const [d, setD] = useState(blank);
  const [open, setOpen] = useState(false);
  const set = (p) => setD((x) => ({ ...x, ...p }));
  const ok = d.product.trim();
  const save = async () => {
    if (!ok || !onSaveSpray) return;
    const r = await onSaveSpray({ ...d, product: d.product.trim() });
    if (r !== false) setD({ ...blank(), block: d.block, appliedBy: d.appliedBy });
  };
  const live = sprays.filter((x) => x.withholdingDays && safeToPickFrom(x) > today());
  return (
    <div style={ciderCard}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ ...ciderHead, marginBottom: 0 }}>Spray diary (own orchard)</div>
        <button type="button" onClick={() => setOpen(!open)} style={{ ...ciderBtn2, padding: "4px 10px", fontSize: 11.5 }}>{open ? "Close" : "+ Record a spray"}</button>
      </div>
      {live.length > 0 && <div style={{ ...ciderNote, marginTop: 8 }}>Still in withholding: {live.map((x) => `${x.block || "whole orchard"} until ${safeToPickFrom(x)} (${x.product})`).join("; ")}.</div>}
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
          <div style={grid2}>
            <TextField label="Date sprayed" type="date" value={d.date} onChange={(v) => set({ date: v })} />
            <TextField label="Block (blank = whole orchard)" value={d.block} onChange={(v) => set({ block: v })} />
          </div>
          <div style={grid2}>
            <TextField label="Product" value={d.product} onChange={(v) => set({ product: v })} />
            <TextField label="Rate (e.g. 100 mL / 100 L)" value={d.rate} onChange={(v) => set({ rate: v })} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <NumberField label="Water" value={d.waterL} onChange={(v) => set({ waterL: v })} suffix="L" />
            <NumberField label="Withholding" value={d.withholdingDays} onChange={(v) => set({ withholdingDays: v })} suffix="days" />
            <TextField label="Applied by" value={d.appliedBy} onChange={(v) => set({ appliedBy: v })} />
          </div>
          <TextField label="What for (pest / disease) & notes" value={d.reason} onChange={(v) => set({ reason: v })} />
          <div style={ciderNote}>Use the withholding period on the product label. Fruit in will warn you if you record fruit from a block that's still inside it.</div>
          <button type="button" onClick={save} disabled={!ok} style={{ ...ciderBtn, opacity: ok ? 1 : 0.5 }}>Save spray</button>
        </div>
      )}
      {sprays.slice(0, 30).map((x) => (
        <div key={x.id} style={row}>
          <span>
            {x.date} · <b>{x.product}</b> · {x.block || "whole orchard"}
            <span style={sub}>{[x.rate, x.waterL ? `${x.waterL} L water` : "", x.withholdingDays ? `WHP ${x.withholdingDays} days → safe ${safeToPickFrom(x)}` : "", x.reason, x.appliedBy].filter(Boolean).join(" · ")}</span>
          </span>
          {onDeleteSpray && <button type="button" onClick={() => onDeleteSpray(x.id)} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>}
        </div>
      ))}
    </div>
  );
}

// ─── Press a new lot ────────────────────────────────────────────────────────
function NewLotCard({ intakes, lots, userName, onSaveLot }) {
  const [d, setD] = useState({ pressDate: today(), product: "Apple juice", litres: "", brix: "", ph: "", picked: {} });
  const set = (p) => setD((x) => ({ ...x, ...p }));
  const recent = intakes.slice(0, 40);
  const picked = recent.filter((i) => d.picked[i.id]);
  const canSave = picked.length > 0 && Number(d.litres) > 0;
  const save = async () => {
    if (!canSave) return;
    const lot = {
      lotNumber: nextCode("J", d.pressDate, lots.map((l) => l.lotNumber)),
      pressDate: d.pressDate,
      product: d.product.trim(),
      litres: d.litres,
      brix: d.brix,
      ph: d.ph,
      intakes: picked.map((i) => ({ id: i.id, code: i.code, variety: i.variety, source: i.source, block: i.block, date: i.date })),
      createdBy: userName || "",
    };
    const okSaved = await onSaveLot(lot);
    if (okSaved !== false) set({ litres: "", brix: "", ph: "", picked: {} });
  };
  return (
    <div style={ciderCard}>
      <div style={ciderHead}>Press a new juice lot</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={grid2}>
          <TextField label="Press date" type="date" value={d.pressDate} onChange={(v) => set({ pressDate: v })} />
          <TextField label="Product" value={d.product} onChange={(v) => set({ product: v })} />
        </div>
        <div>
          <div style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "#5C6B54", marginBottom: 6 }}>Fruit pressed (tick every intake that went in)</div>
          {recent.length === 0 && <div style={ciderNote}>Record fruit in first.</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
            {recent.map((i) => (
              <Check key={i.id} checked={!!d.picked[i.id]} onChange={(v) => set({ picked: { ...d.picked, [i.id]: v } })}
                label={`${i.code} · ${i.variety || "Fruit"}${i.source ? ` · ${i.source}` : ""} · ${i.date}`} />
            ))}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <NumberField label="Juice" value={d.litres} onChange={(v) => set({ litres: v })} suffix="L" />
          <NumberField label="Brix" value={d.brix} onChange={(v) => set({ brix: v })} step="0.1" />
          <NumberField label="pH" value={d.ph} onChange={(v) => set({ ph: v })} step="0.01" />
        </div>
        {Number(d.ph) > 4.2 && <div style={ciderWarn}>pH {d.ph} is high for apple juice. Low-acid juice needs more care to keep safe, so check this before filling.</div>}
        <button type="button" onClick={save} disabled={!canSave} style={{ ...ciderBtn, opacity: canSave ? 1 : 0.5 }}>Create lot</button>
      </div>
    </div>
  );
}

function StageChip({ s }) {
  const colours = { Pressed: "#E9E4CF", Pasteurised: "#F3E3B5", Filled: "#D9E8C6", Dispatched: "#C9DDB3", Closed: "#E2E2DC" };
  return <span style={{ background: colours[s.stage] || "#EEE", borderRadius: 10, padding: "2px 8px", fontSize: 11, color: "#2A3324", whiteSpace: "nowrap" }}>{s.stage}{s.needsAction ? " ⚠" : ""}</span>;
}

function PackStockCard({ settings, onSaveSettings }) {
  const items = stockItems(settings);
  const [adding, setAdding] = useState({ name: "", onHand: "", lowAt: "" });
  const [qty, setQty] = useState({});
  const [editing, setEditing] = useState(null);
  const saveItems = (next) => onSaveSettings({ stockItems: next }, true);
  const receive = (it) => {
    const n = Number(qty[it.id]);
    if (!n) return;
    saveItems(items.map((x) => (x.id === it.id ? { ...x, onHand: (Number(x.onHand) || 0) + n } : x)));
    setQty({ ...qty, [it.id]: "" });
  };
  return (
    <div style={ciderCard}>
      <div style={ciderHead}>Packaging stock</div>
      {items.length === 0 && <div style={{ ...ciderNote, marginBottom: 8 }}>Add the empty bottles, caps, bags and labels you keep, then tick in Settings which ones each pack size uses. Every fill takes them off.</div>}
      {items.map((it) => {
        const low = it.lowAt !== "" && it.lowAt != null && (Number(it.onHand) || 0) <= Number(it.lowAt);
        return (
          <div key={it.id} style={{ ...row, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 160px" }}>
              <b>{it.name}</b>
              <span style={{ ...sub, ...(low ? bad : {}) }}>{Math.round(Number(it.onHand) || 0)} on hand{it.lowAt != null && it.lowAt !== "" ? ` · low at ${it.lowAt}` : ""}{low ? " · running low" : ""}</span>
            </span>
            {editing === it.id ? (
              <span style={{ display: "flex", gap: 6, alignItems: "end" }}>
                <div style={{ width: 90 }}><NumberField label="Count now" value={qty[`c${it.id}`] ?? String(it.onHand ?? "")} onChange={(v) => setQty({ ...qty, [`c${it.id}`]: v })} /></div>
                <div style={{ width: 80 }}><NumberField label="Low at" value={qty[`l${it.id}`] ?? String(it.lowAt ?? "")} onChange={(v) => setQty({ ...qty, [`l${it.id}`]: v })} /></div>
                <button type="button" style={ciderBtn2} onClick={() => {
                  const c = qty[`c${it.id}`]; const l = qty[`l${it.id}`];
                  saveItems(items.map((x) => (x.id === it.id ? { ...x, onHand: c != null && c !== "" ? Number(c) : x.onHand, lowAt: l != null ? (l === "" ? null : Number(l)) : x.lowAt } : x)));
                  setEditing(null);
                }}>Save</button>
                <button type="button" style={binBtn} aria-label="Delete" onClick={() => { saveItems(items.filter((x) => x.id !== it.id)); setEditing(null); }}><Trash2 size={14} /></button>
              </span>
            ) : (
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="number" inputMode="numeric" placeholder="+ qty" value={qty[it.id] ?? ""} onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} style={{ width: 70, background: "#F5F1E4", border: "1px solid #DDE0C8", borderRadius: 4, padding: "6px", fontSize: 13 }} />
                <button type="button" style={{ ...ciderBtn2, padding: "6px 8px" }} onClick={() => receive(it)}>Received</button>
                <button type="button" style={{ ...ciderBtn2, padding: "6px 8px" }} onClick={() => setEditing(it.id)}>Edit</button>
              </span>
            )}
          </div>
        );
      })}
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 8, alignItems: "end", marginTop: 10 }}>
        <TextField label="New item (e.g. 1L bottles)" value={adding.name} onChange={(v) => setAdding({ ...adding, name: v })} />
        <NumberField label="On hand" value={adding.onHand} onChange={(v) => setAdding({ ...adding, onHand: v })} />
        <NumberField label="Warn at" value={adding.lowAt} onChange={(v) => setAdding({ ...adding, lowAt: v })} />
        <button type="button" style={{ ...ciderBtn2, height: 38 }} disabled={!adding.name.trim()} onClick={() => {
          saveItems([...items, { id: uid(), name: adding.name.trim(), onHand: Number(adding.onHand) || 0, lowAt: adding.lowAt === "" ? null : Number(adding.lowAt) }]);
          setAdding({ name: "", onHand: "", lowAt: "" });
        }}>Add</button>
      </div>
    </div>
  );
}

function LotsTab({ intakes, lots, settings, userName, onSaveLot, onOpenLot, onSaveSettings }) {
  return (
    <>
      <NewLotCard intakes={intakes} lots={lots} userName={userName} onSaveLot={onSaveLot} />
      <div style={ciderCard}>
        <div style={ciderHead}>Juice lots</div>
        {lots.length === 0 && <div style={ciderNote}>No lots yet.</div>}
        {lots.map((l) => {
          const s = lotSummary(l, settings);
          return (
            <button key={l.id} type="button" onClick={() => onOpenLot(l.id)} style={{ ...row, width: "100%", background: "none", border: "none", borderTop: "1px solid #EEF0E2", textAlign: "left", cursor: "pointer", alignItems: "center" }}>
              <span>
                <b>{l.lotNumber}</b> · {l.product || "Juice"}
                <span style={sub}>{l.pressDate} · {r1(l.litres)} L pressed · {r1(s.filledL)} L filled · {r1(s.onHandL)} L on hand</span>
              </span>
              <StageChip s={s} />
            </button>
          );
        })}
      </div>
    </>
  );
}

// ─── One lot: pasteurise → fill → dispatch ──────────────────────────────────
function LotDetail({ lot, intakes, lots, settings, userName, onSaveLot, onDeleteLot, onClose, onInvoiceDispatch, showMoney, onSaveSettings }) {
  const [add, setAdd] = useState({ name: "", amount: "", unit: "L", supplier: "", ref: "" });
  const lm = lotMoney(lot, intakes, lots, settings);
  const [invoicing, setInvoicing] = useState(null);
  const s = juiceSettings(settings);
  const sum = lotSummary(lot, settings);
  const save = (patch) => onSaveLot({ ...lot, ...patch });
  const [p, setP] = useState({ date: today(), time: nowTime(), tempC: "", holdSecs: String(s.pasteuriseHoldSecs), by: userName || "", correctiveAction: "" });
  const [f, setF] = useState({ date: today(), format: s.formats[0], count: "", fillTempC: "", by: userName || "", correctiveAction: "" });
  const [dx, setDx] = useState(() => {
    const fmt = (s.packs.find((p) => p.kind === "bulk") || s.packs[s.packs.length - 1] || {}).name || "";
    return { date: today(), channel: "cider", customer: "", format: fmt, count: "", priceEach: String(defaultPrice(settings, "cider", fmt) ?? ""), notes: "" };
  });
  const setDxPriced = (patch) => setDx((x) => {
    const next = { ...x, ...patch };
    if (patch.customer != null) {
      const c = findCustomer(settings, patch.customer);
      if (c && c.channel && patch.channel == null) next.channel = c.channel;
    }
    if (patch.channel != null || patch.format != null || patch.customer != null) next.priceEach = String(priceFor(settings, next.customer, next.channel, next.format) ?? "");
    return next;
  });
  const pPass = pasteurisePass(p, settings);
  const fPass = fillPass(f, settings);
  const addP = async () => {
    if (pPass == null || (pPass === false && !p.correctiveAction.trim())) return;
    await save({ pasteurisation: [...lot.pasteurisation, { ...p, id: uid(), pass: pPass }] });
    setP((x) => ({ ...x, time: nowTime(), tempC: "", correctiveAction: "" }));
  };
  const addF = async () => {
    if (!(Number(f.count) > 0) || fPass == null || (fPass === false && !f.correctiveAction.trim())) return;
    const litresEach = packFor(settings, f.format)?.sizeL ?? null;
    const saved = await save({ fills: [...lot.fills, { ...f, id: uid(), pass: fPass, litresEach, litres: fillLitres({ ...f, litresEach }) }] });
    if (saved !== false && (packFor(settings, f.format)?.uses || []).length) await onSaveSettings({ stockItems: stockAfterFill(settings, f.format, f.count, 1) }, true);
    setF((x) => ({ ...x, count: "", fillTempC: "", correctiveAction: "" }));
  };
  const addD = async () => {
    if (!(Number(dx.count) > 0) || !dx.customer.trim()) return;
    const litresEach = packFor(settings, dx.format)?.sizeL ?? null;
    await save({ dispatches: [...lot.dispatches, { ...dx, id: uid(), litresEach, litres: fillLitres({ format: dx.format, count: dx.count, litresEach }) }] });
    setDx((x) => ({ ...x, customer: "", count: "", notes: "" }));
  };
  const remove = async (key, id) => {
    const gone = lot[key].find((x) => x.id === id);
    const saved = await save({ [key]: lot[key].filter((x) => x.id !== id) });
    // Taking a fill off puts its empty packs back in stock.
    if (key === "fills" && gone && saved !== false && (packFor(settings, gone.format)?.uses || []).length) await onSaveSettings({ stockItems: stockAfterFill(settings, gone.format, gone.count, -1) }, true);
  };
  const noPast = lot.pasteurisation.length === 0;
  return (
    <Modal title={`${lot.lotNumber} · ${lot.product || "Juice"}`} onClose={onClose} wide>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={ciderNote}>
          Pressed {lot.pressDate} · {r1(lot.litres)} L{lot.brix != null ? ` · ${lot.brix}°Bx` : ""}{lot.ph != null ? ` · pH ${lot.ph}` : ""} · {sum.stage}
          {(lot.additions || []).length > 0 && <><br />Added: {lot.additions.map((x) => `${x.name} ${x.amount}${x.unit}`).join(", ")}</>}
          <br />Fruit: {lot.intakes.map((i) => `${i.code} (${i.variety || "fruit"}${i.source ? `, ${i.source}` : ""}${i.block ? ` ${i.block}` : ""})`).join("; ") || "—"}
        </div>

        <div style={{ ...ciderCard, marginBottom: 0 }}>
          <div style={ciderHead}>1 · Pasteurise (limit {s.pasteuriseTempC}°C for {s.pasteuriseHoldSecs}s)</div>
          {lot.pasteurisation.map((x) => (
            <div key={x.id} style={row}>
              <span>
                {x.date} {x.time} · {x.tempC}°C held {x.holdSecs}s · <span style={x.pass ? ok : bad}>{x.pass ? "OK" : "Below limit"}</span>
                <span style={sub}>{x.by}{x.correctiveAction ? ` · Action: ${x.correctiveAction}` : ""}</span>
              </span>
              <button type="button" onClick={() => remove("pasteurisation", x.id)} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
            <TextField label="Date" type="date" value={p.date} onChange={(v) => setP({ ...p, date: v })} />
            <TextField label="Time" type="time" value={p.time} onChange={(v) => setP({ ...p, time: v })} />
            <NumberField label="Juice temp" value={p.tempC} onChange={(v) => setP({ ...p, tempC: v })} suffix="°C" step="0.1" />
            <NumberField label="Held for" value={p.holdSecs} onChange={(v) => setP({ ...p, holdSecs: v })} suffix="s" />
          </div>
          <div style={{ ...grid2, marginTop: 8 }}>
            <TextField label="Checked by" value={p.by} onChange={(v) => setP({ ...p, by: v })} />
            {pPass === false && <TextField label="What did you do? (e.g. reheated)" value={p.correctiveAction} onChange={(v) => setP({ ...p, correctiveAction: v })} />}
          </div>
          {pPass === false && <div style={{ ...ciderWarn, marginTop: 8 }}>Below your limit. Reheat and record a new reading, and note what you did.</div>}
          <button type="button" onClick={addP} style={{ ...ciderBtn2, marginTop: 8 }}>Record reading</button>
        </div>

        <div style={{ ...ciderCard, marginBottom: 0 }}>
          <div style={ciderHead}>Added to this lot (blends & additives)</div>
          {(lot.additions || []).length === 0 && <div style={ciderNote}>Straight juice. Add anything blended in, such as other fruit or juice, vitamin C or spices, so it traces and goes on the label.</div>}
          {(lot.additions || []).map((x) => (
            <div key={x.id} style={row}>
              <span>{x.name} · {x.amount} {x.unit}<span style={sub}>{x.supplier ? `from ${x.supplier}` : ""}{x.ref ? ` · their lot ${x.ref}` : ""}</span></span>
              <button type="button" onClick={() => save({ additions: (lot.additions || []).filter((y) => y.id !== x.id) })} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 0.8fr", gap: 8, marginTop: 8 }}>
            <TextField label="What (e.g. feijoa pulp, vitamin C)" value={add.name} onChange={(v) => setAdd({ ...add, name: v })} />
            <NumberField label="Amount" value={add.amount} onChange={(v) => setAdd({ ...add, amount: v })} />
            <SelectField label="Unit" value={add.unit} onChange={(v) => setAdd({ ...add, unit: v })} options={["L", "kg", "g", "mL"]} />
          </div>
          <div style={{ ...grid2, marginTop: 8 }}>
            <TextField label="Supplier (or own)" value={add.supplier} onChange={(v) => setAdd({ ...add, supplier: v })} />
            <TextField label="Their batch / lot no." value={add.ref} onChange={(v) => setAdd({ ...add, ref: v })} />
          </div>
          <button type="button" disabled={!add.name.trim()} onClick={async () => {
            await save({ additions: [...(lot.additions || []), { ...add, id: uid(), name: add.name.trim(), date: today() }] });
            setAdd({ name: "", amount: "", unit: add.unit, supplier: "", ref: "" });
          }} style={{ ...ciderBtn2, marginTop: 8, opacity: add.name.trim() ? 1 : 0.5 }}>Add to lot</button>
        </div>

        <div style={{ ...ciderCard, marginBottom: 0 }}>
          <div style={ciderHead}>2 · Hot fill (fill at {s.hotFillMinC}°C or hotter)</div>
          {noPast && <div style={{ ...ciderWarn, marginBottom: 8 }}>No pasteurising reading recorded for this lot yet.</div>}
          {lot.fills.map((x) => (
            <div key={x.id} style={row}>
              <span>
                {x.date} · {x.count} × {x.format} ({r1(x.litres ?? fillLitres(x))} L) · filled at {x.fillTempC}°C · <span style={x.pass ? ok : bad}>{x.pass ? "OK" : "Too cool"}</span>
                <span style={sub}>{x.by}{x.correctiveAction ? ` · Action: ${x.correctiveAction}` : ""}</span>
              </span>
              <button type="button" onClick={() => remove("fills", x.id)} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
            <TextField label="Date" type="date" value={f.date} onChange={(v) => setF({ ...f, date: v })} />
            <SelectField label="Pack" value={f.format} onChange={(v) => setF({ ...f, format: v })} options={s.formats} />
            <NumberField label={isBulk(settings, f.format) ? "Litres" : "How many"} value={f.count} onChange={(v) => setF({ ...f, count: v })} />
            <NumberField label="Fill temp" value={f.fillTempC} onChange={(v) => setF({ ...f, fillTempC: v })} suffix="°C" step="0.1" />
          </div>
          <div style={{ ...grid2, marginTop: 8 }}>
            <TextField label="Filled by" value={f.by} onChange={(v) => setF({ ...f, by: v })} />
            {fPass === false && <TextField label="What did you do?" value={f.correctiveAction} onChange={(v) => setF({ ...f, correctiveAction: v })} />}
          </div>
          {fPass === false && <div style={{ ...ciderWarn, marginTop: 8 }}>Filled below your limit. Re-pasteurise or hold the product, and note what you did.</div>}
          <button type="button" onClick={addF} style={{ ...ciderBtn2, marginTop: 8 }}>Record fill</button>
          <div style={{ ...grid2, marginTop: 10, alignItems: "end" }}>
            <TextField label="Best before" type="date" value={lot.bestBefore || ""} onChange={(v) => save({ bestBefore: v })} />
            <div style={ciderNote}>Print this lot number ({lot.lotNumber}) and the best-before date on every bottle and bag.</div>
          </div>
        </div>

        <div style={{ ...ciderCard, marginBottom: 0 }}>
          <div style={ciderHead}>3 · Dispatch · {r1(sum.sentL)} of {r1(sum.filledL || lot.litres)} L sent</div>
          {lot.dispatches.map((x) => (
            <div key={x.id} style={row}>
              <span>
                {x.date} · {channelLabel(x.channel)} · <b>{x.customer}</b> · {x.format ? `${x.count} × ${x.format} · ` : ""}{r1(dispatchLitres(x))} L{dispatchValue(x) ? ` · ${money(dispatchValue(x))}` : ""}
                {(x.notes || x.orderId) && <span style={sub}>{x.orderId ? (x.channel === "market" ? "From a market day" : "From an order (invoice it from Orders)") : ""}{x.notes ? ` ${x.notes}` : ""}</span>}
              </span>
              <span style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                {onInvoiceDispatch && !x.orderId && x.channel !== "market" && dispatchValue(x) > 0 && (x.xeroInvoiceId
                  ? <span style={{ fontSize: 11, color: "#3E7A26" }}>Invoiced</span>
                  : <button type="button" disabled={invoicing === x.id} onClick={async () => {
                      setInvoicing(x.id);
                      const res = await onInvoiceDispatch(lot, x);
                      if (res && res.invoiceId) await save({ dispatches: lot.dispatches.map((y) => (y.id === x.id ? { ...y, xeroInvoiceId: res.invoiceId } : y)) });
                      setInvoicing(null);
                    }} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 11.5 }}>{invoicing === x.id ? "Sending…" : "Invoice in Xero"}</button>)}
                {!x.xeroInvoiceId && !x.orderId && <button type="button" onClick={() => remove("dispatches", x.id)} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>}
              </span>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
            <TextField label="Date" type="date" value={dx.date} onChange={(v) => setDx({ ...dx, date: v })} />
            <SelectField label="Went to" value={channelLabel(dx.channel)} onChange={(v) => setDxPriced({ channel: (DISPATCH_CHANNELS.find(([, l]) => l === v) || ["other"])[0] })} options={DISPATCH_CHANNELS.map(([, label]) => label)} />
            <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "#5C6B54" }}>{dx.channel === "market" ? "Which market" : "Customer (as in Xero)"}</span>
              <input list="juice-customers" value={dx.customer} onChange={(e) => setDxPriced({ customer: e.target.value })} style={{ width: "100%", boxSizing: "border-box", background: "#F5F1E4", border: "1px solid #DDE0C8", borderRadius: 4, padding: "9px 10px", color: "#2A3324", fontSize: 14 }} />
              <datalist id="juice-customers">{juiceCustomers(settings).map((c) => <option key={c.id} value={c.name} />)}</datalist>
            </label>
            <SelectField label="Pack" value={dx.format} onChange={(v) => setDxPriced({ format: v })} options={s.formats} />
            <NumberField label={isBulk(settings, dx.format) ? "Litres" : "How many"} value={dx.count} onChange={(v) => setDx({ ...dx, count: v })} />
            <NumberField label={isBulk(settings, dx.format) ? "Price per litre ex GST" : "Price each ex GST"} value={dx.priceEach} onChange={(v) => setDx({ ...dx, priceEach: v })} suffix="$" />
            <TextField label="Notes" value={dx.notes} onChange={(v) => setDx({ ...dx, notes: v })} />
          </div>
          <div style={{ ...ciderNote, marginTop: 6 }}>
            {Number(dx.count) > 0 && <>{r1(fillLitres({ format: dx.format, count: dx.count, litresEach: packFor(settings, dx.format)?.sizeL }))} L · {money((Number(dx.count) || 0) * (Number(dx.priceEach) || 0))} ex GST. </>}
            For market or gate sales, one line per market day is enough.
          </div>
          <button type="button" onClick={addD} style={{ ...ciderBtn2, marginTop: 8 }}>Record dispatch</button>
        </div>

        {showMoney && <div style={{ ...ciderCard, marginBottom: 0 }}>
          <div style={ciderHead}>Money (ex GST)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, fontSize: 12.5, color: "#2A3324" }}>
            <span>Fruit<br /><b>{money(lm.fruit)}</b></span>
            <span>Packs<br /><b>{money(lm.packs)}</b></span>
            <span>Cost per litre<br /><b>{lm.costPerL != null ? money(lm.costPerL) : "—"}</b></span>
            <span>Sales<br /><b>{money(lm.revenue)}</b></span>
            <span>Cost of what's sold<br /><b>{money(lm.soldCost)}</b></span>
            <span>Margin<br /><b style={lm.margin < 0 ? bad : undefined}>{money(lm.margin)}</b></span>
          </div>
          <div style={{ marginTop: 10, maxWidth: 220 }}>
            <NumberField label="Other costs (power, labour…)" value={lot.otherCosts ?? ""} onChange={(v) => save({ otherCosts: v })} suffix="$" />
          </div>
        </div>}

        <TextField label="Lot notes" value={lot.notes || ""} onChange={(v) => save({ notes: v })} />
        <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
          <button type="button" onClick={() => save({ status: lot.status === "closed" ? "open" : "closed" })} style={ciderBtn2}>{lot.status === "closed" ? "Reopen lot" : "Close lot (all gone)"}</button>
          {lot.pasteurisation.length === 0 && lot.fills.length === 0 && lot.dispatches.length === 0 && (
            <button type="button" onClick={() => { onDeleteLot(lot.id); onClose(); }} style={{ ...ciderBtn2, color: "#B5502F" }}>Delete lot</button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ─── Trace & recall ─────────────────────────────────────────────────────────
function TraceTab({ intakes, lots, settings, companyName, userName, onSaveMockRecall }) {
  const [q, setQ] = useState("");
  const [mock, setMock] = useState({ scenario: "", minutes: "", by: userName || "", done: false });
  const query = q.trim().toUpperCase();
  const lot = lots.find((l) => l.lotNumber.toUpperCase() === query);
  const intake = intakes.find((i) => i.code.toUpperCase() === query);
  const matches = query && !lot && !intake
    ? [...lots.filter((l) => l.lotNumber.toUpperCase().includes(query)).map((l) => l.lotNumber), ...intakes.filter((i) => i.code.toUpperCase().includes(query) || (i.source || "").toUpperCase().includes(query)).map((i) => i.code)].slice(0, 12)
    : [];
  const chains = lot ? [{ lot, dispatches: lot.dispatches }] : intake ? traceIntake(intake.id, lots) : [];
  const totalL = chains.reduce((a, c) => a + c.dispatches.reduce((b, d) => b + (dispatchLitres(d) || 0), 0), 0);
  return (
    <div style={ciderCard}>
      <div style={ciderHead}>Trace & recall</div>
      <div style={{ ...ciderNote, marginBottom: 10 }}>Type a juice lot (J…) or fruit intake (F…) number. You'll see the fruit it came from and everyone it went to. Use this for a mock recall, then print it for your records.</div>
      <TextField label="Lot or intake number" value={q} onChange={setQ} />
      {matches.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {matches.map((m) => <button key={m} type="button" onClick={() => setQ(m)} style={ciderBtn2}>{m}</button>)}
        </div>
      )}
      {query && !lot && !intake && matches.length === 0 && <div style={{ ...ciderNote, marginTop: 8 }}>No lot or intake with that number.</div>}
      {(lot || intake) && (
        <div className="juice-trace-print" style={{ marginTop: 12 }}>
          <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 16, color: "#2A3324" }}>{companyName} · trace for {lot ? lot.lotNumber : intake.code} · {today()}</div>
          {intake && (
            <div style={{ ...ciderNote, marginTop: 6 }}>
              Fruit {intake.code}: {intake.variety || "fruit"}{intake.bought ? ` bought from ${intake.supplier}` : ""} from {intake.source || "—"}{intake.block ? ` (${intake.block})` : ""}, received {intake.date}{intake.bins != null ? `, ${intake.bins} bins` : ""}{intake.kg != null ? `, ${intake.kg} kg` : ""}.
            </div>
          )}
          {chains.length === 0 && <div style={{ ...ciderNote, marginTop: 8 }}>This fruit hasn't been pressed into a lot yet.</div>}
          {chains.map(({ lot: l, dispatches }) => {
            const s = lotSummary(l, settings);
            return (
              <div key={l.id} style={{ borderTop: "1px solid #DDE0C8", marginTop: 10, paddingTop: 8 }}>
                <div style={{ fontSize: 13, color: "#2A3324" }}><b>{l.lotNumber}</b> · {l.product} · pressed {l.pressDate} · {r1(l.litres)} L · best before {l.bestBefore || "—"} · {s.stage}</div>
                <div style={ciderNote}>Fruit: {l.intakes.map((i) => `${i.code} ${i.variety || ""} ${i.source || ""} ${i.block || ""}`.trim()).join("; ")}</div>
                {(l.additions || []).length > 0 && <div style={ciderNote}>Added: {l.additions.map((x) => `${x.name} ${x.amount}${x.unit}${x.supplier ? ` (${x.supplier}${x.ref ? ` lot ${x.ref}` : ""})` : ""}`).join("; ")}</div>}
                <div style={ciderNote}>Pasteurised: {l.pasteurisation.map((p) => `${p.date} ${p.tempC}°C/${p.holdSecs}s ${p.pass ? "OK" : "below limit"}`).join("; ") || "no record"}</div>
                <div style={ciderNote}>Filled: {l.fills.map((x) => `${x.count} × ${x.format} at ${x.fillTempC}°C`).join("; ") || "no record"}</div>
                <div style={{ fontSize: 12.5, color: "#2A3324", marginTop: 4 }}>Went to:</div>
                {dispatches.length === 0 && <div style={ciderNote}>Not dispatched; all still on hand.</div>}
                {dispatches.map((d) => <div key={d.id} style={ciderNote}>• {d.date} · {channelLabel(d.channel)} · {d.customer} · {d.format ? `${d.count} × ${d.format} · ` : ""}{r1(dispatchLitres(d))} L</div>)}
                <div style={ciderNote}>On hand: {r1(s.onHandL)} L</div>
              </div>
            );
          })}
          <div style={{ ...ciderNote, marginTop: 8 }}>Total dispatched: {r1(totalL)} L</div>
          <button type="button" onClick={() => window.print()} style={{ ...ciderBtn2, marginTop: 10, display: "inline-flex", gap: 6, alignItems: "center" }}><Printer size={14} /> Print</button>
          {onSaveMockRecall && (
            <div style={{ borderTop: "1px solid #DDE0C8", marginTop: 14, paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={ciderHead}>Save as a mock recall (NP3: at least once a year)</div>
              <TextField label="Scenario (e.g. mouldy fruit got through sorting)" value={mock.scenario} onChange={(v) => setMock({ ...mock, scenario: v })} />
              <div style={grid2}>
                <NumberField label="Time it took" value={mock.minutes} onChange={(v) => setMock({ ...mock, minutes: v })} suffix="min" />
                <TextField label="Done by" value={mock.by} onChange={(v) => setMock({ ...mock, by: v })} />
              </div>
              {mock.done ? <div style={{ ...ciderNote, ...ok }}>Saved to Food Safety.</div> : (
                <button type="button" disabled={!mock.scenario.trim() || !mock.by.trim()} style={{ ...ciderBtn, opacity: mock.scenario.trim() && mock.by.trim() ? 1 : 0.5 }}
                  onClick={async () => {
                    const lines = chains.map(({ lot: l, dispatches }) => `${l.lotNumber} (${l.product}, pressed ${l.pressDate}; fruit ${l.intakes.map((i) => i.code).join(", ")}) → ${dispatches.map((d) => `${d.customer} ${r1(dispatchLitres(d))}L`).join(", ") || "not dispatched"}`);
                    await onSaveMockRecall({
                      category: "recall",
                      date: today(),
                      notes: `Juice mock recall. Scenario: ${mock.scenario.trim()}. Traced from ${lot ? lot.lotNumber : intake.code}. ${lines.join(" | ")}. Total dispatched ${r1(totalL)} L.${mock.minutes ? ` Took ${mock.minutes} min.` : ""}`,
                      completedBy: mock.by.trim(),
                      correctiveActionResolved: true,
                    });
                    setMock({ ...mock, done: true });
                  }}>Save mock recall</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Settings: limits, packs, costs & prices ────────────────────────────────
const newPack = (kind) => ({
  id: uid(),
  name: kind === "bag" ? "New bag" : kind === "bulk" ? "Bulk (L)" : "New bottle",
  kind,
  sizeL: kind === "bag" ? 3 : 1,
  costs: {},
});

function PackCard({ pack, prices, stock, onChange, onPrice, onRemove }) {
  const parts = PACK_COST_PARTS[pack.kind] || PACK_COST_PARTS.bottle;
  const bulk = pack.kind === "bulk";
  const ml = pack.sizeL != null && pack.sizeL < 1;
  const [unit, setUnit] = useState(ml ? "mL" : "L");
  const sizeShown = pack.sizeL == null || pack.sizeL === "" ? "" : String(unit === "mL" ? Math.round(pack.sizeL * 1000) : pack.sizeL);
  const setSize = (v) => onChange({ ...pack, sizeL: v === "" ? "" : Number(v) / (unit === "mL" ? 1000 : 1) });
  const total = packCostTotal(pack);
  return (
    <div style={{ border: "1px solid #DDE0C8", borderRadius: 6, padding: 12, marginBottom: 10, background: "#FCFBF6" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <b style={{ fontSize: 13.5, color: "#2A3324" }}>{pack.name || "Unnamed pack"}</b>
        <button type="button" onClick={onRemove} aria-label="Remove pack" style={binBtn}><Trash2 size={15} /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: bulk ? "1fr 1fr" : "1.4fr 1fr 0.8fr 0.7fr", gap: 8 }}>
        <TextField label="Name (shows on lots & invoices)" value={pack.name} onChange={(v) => onChange({ ...pack, name: v })} />
        <SelectField label="Type" value={(PACK_KINDS.find(([k]) => k === pack.kind) || PACK_KINDS[0])[1]} onChange={(v) => onChange({ ...pack, kind: (PACK_KINDS.find(([, l]) => l === v) || PACK_KINDS[0])[0], ...(v.startsWith("Bulk") ? { sizeL: 1 } : {}) })} options={PACK_KINDS.map(([, l]) => l)} />
        {!bulk && <NumberField label="Size" value={sizeShown} onChange={setSize} />}
        {!bulk && <SelectField label="Unit" value={unit} onChange={setUnit} options={["mL", "L"]} />}
      </div>
      <div style={{ ...ciderHead, margin: "12px 0 6px" }}>{bulk ? "Cost per litre (ex GST)" : "Cost of one empty pack (ex GST)"}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${parts.length}, 1fr)`, gap: 8 }}>
        {parts.map(([k, l]) => (
          <NumberField key={k} label={l} value={pack.costs?.[k] ?? ""} onChange={(v) => onChange({ ...pack, costs: { ...(pack.costs || {}), [k]: v } })} suffix="$" />
        ))}
      </div>
      <div style={{ ...ciderNote, marginTop: 6 }}>Pack cost: <b>{money(total)}</b>{!bulk && pack.sizeL > 0 ? ` · ${money(total / pack.sizeL)} per litre of juice` : ""}</div>
      {!bulk && stock.length > 0 && (
        <>
          <div style={{ ...ciderHead, margin: "12px 0 6px" }}>Each one filled takes from stock</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px" }}>
            {stock.map((it) => (
              <Check key={it.id} label={it.name} checked={(pack.uses || []).includes(it.id)}
                onChange={(v) => onChange({ ...pack, uses: v ? [...(pack.uses || []), it.id] : (pack.uses || []).filter((x) => x !== it.id) })} />
            ))}
          </div>
        </>
      )}
      <div style={{ ...ciderHead, margin: "12px 0 6px" }}>{bulk ? "Default price per litre (ex GST)" : "Default price each (ex GST)"}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${DISPATCH_CHANNELS.length}, 1fr)`, gap: 8 }}>
        {DISPATCH_CHANNELS.map(([c, l]) => (
          <NumberField key={c} label={l} value={prices?.[c]?.[pack.name] ?? ""} onChange={(v) => onPrice(c, v)} suffix="$" />
        ))}
      </div>
    </div>
  );
}

function LimitsTab({ settings, onSaveSettings, isOwner }) {
  const s = juiceSettings(settings);
  const [d, setD] = useState(() => ({
    pasteuriseTempC: String(s.pasteuriseTempC), pasteuriseHoldSecs: String(s.pasteuriseHoldSecs), hotFillMinC: String(s.hotFillMinC),
    packs: s.packs.map((p) => ({ ...p, costs: { ...(p.costs || {}) } })),
    prices: Object.fromEntries(DISPATCH_CHANNELS.map(([c]) => [c, { ...(s.prices?.[c] || {}) }])),
  }));
  const [error, setError] = useState("");
  const setPack = (i, next) => setD((x) => {
    const old = x.packs[i];
    const packs = x.packs.map((p, k) => (k === i ? next : p));
    // Keep prices attached when a pack is renamed.
    let prices = x.prices;
    if (old.name !== next.name) {
      prices = Object.fromEntries(Object.entries(x.prices).map(([c, m]) => {
        const { [old.name]: v, ...rest } = m || {};
        return [c, v != null ? { ...rest, [next.name]: v } : rest];
      }));
    }
    return { ...x, packs, prices };
  });
  const setPrice = (c, name, v) => setD((x) => ({ ...x, prices: { ...x.prices, [c]: { ...(x.prices[c] || {}), [name]: v } } }));
  const cleanNum = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? undefined : Number(v));
  const save = () => {
    const names = d.packs.map((p) => p.name.trim());
    if (names.some((n) => !n)) return setError("Every pack needs a name.");
    if (new Set(names).size !== names.length) return setError("Two packs have the same name — give each one its own.");
    if (d.packs.some((p) => p.kind !== "bulk" && !(Number(p.sizeL) > 0))) return setError("Every bottle and bag needs a size.");
    setError("");
    onSaveSettings({
      pasteuriseTempC: Number(d.pasteuriseTempC) || s.pasteuriseTempC,
      pasteuriseHoldSecs: Number(d.pasteuriseHoldSecs) || s.pasteuriseHoldSecs,
      hotFillMinC: Number(d.hotFillMinC) || s.hotFillMinC,
      packs: d.packs.map((p) => ({
        id: p.id, name: p.name.trim(), kind: p.kind, sizeL: p.kind === "bulk" ? 1 : Number(p.sizeL), uses: p.kind === "bulk" ? [] : p.uses || [],
        costs: Object.fromEntries(Object.entries(p.costs || {}).map(([k, v]) => [k, cleanNum(v)]).filter(([, v]) => v != null)),
      })),
      prices: Object.fromEntries(Object.entries(d.prices).map(([c, m]) => [c, Object.fromEntries(Object.entries(m || {}).filter(([n]) => names.includes(n)).map(([n, v]) => [n, cleanNum(v)]).filter(([, v]) => v != null))])),
    });
  };
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>Food safety limits</div>
        <div style={{ ...ciderNote, marginBottom: 10 }}>
          MPI's Food Notice gives 75°C for 15 seconds (or an equivalent time and temperature) for pasteurised juice. Set the limits your own process is checked against. Readings below them are flagged and need a note of what you did.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <NumberField label="Pasteurise at least" value={d.pasteuriseTempC} onChange={(v) => setD({ ...d, pasteuriseTempC: v })} suffix="°C" />
          <NumberField label="Hold for at least" value={d.pasteuriseHoldSecs} onChange={(v) => setD({ ...d, pasteuriseHoldSecs: v })} suffix="s" />
          <NumberField label="Fill at least" value={d.hotFillMinC} onChange={(v) => setD({ ...d, hotFillMinC: v })} suffix="°C" />
        </div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Bottles, bags & bulk</div>
        <div style={{ ...ciderNote, marginBottom: 10 }}>Add every size you fill. Costs and prices are ex GST. Pack costs feed into each lot's cost per litre, and prices fill in when you record a dispatch (you can still change them each time).</div>
        {d.packs.map((p, i) => (
          <PackCard key={p.id} pack={p} prices={d.prices} stock={stockItems(settings)} onChange={(next) => setPack(i, next)} onPrice={(c, v) => setPrice(c, p.name, v)} onRemove={() => setD((x) => ({ ...x, packs: x.packs.filter((_, k) => k !== i) }))} />
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setD((x) => ({ ...x, packs: [...x.packs, newPack("bottle")] }))} style={ciderBtn2}>+ Add bottle size</button>
          <button type="button" onClick={() => setD((x) => ({ ...x, packs: [...x.packs, newPack("bag")] }))} style={ciderBtn2}>+ Add bag size</button>
          {!d.packs.some((p) => p.kind === "bulk") && <button type="button" onClick={() => setD((x) => ({ ...x, packs: [...x.packs, newPack("bulk")] }))} style={ciderBtn2}>+ Add bulk</button>}
        </div>
        <div style={{ ...ciderNote, marginTop: 8 }}>Removing a size here doesn't change lots already filled in it. Empty bottles, caps, bags and labels are counted under Stock → Packaging stock; tick here which ones each size uses. Customers' own prices are on the Customers tab.</div>
      </div>
      {error && <div style={{ ...ciderWarn, marginBottom: 10 }}>{error}</div>}
      <button type="button" onClick={save} disabled={!isOwner} style={{ ...ciderBtn, width: "100%", opacity: isOwner ? 1 : 0.5, marginBottom: 14 }}>Save settings</button>
      {!isOwner && <div style={{ ...ciderNote, marginBottom: 14 }}>Only the owner can change these.</div>}
    </>
  );
}

// ─── Stock: ready to sell + empty packaging ─────────────────────────────────
function StockTab({ lots, orders, settings, onSaveSettings, onOpenLot }) {
  const stock = finishedStock(lots, settings);
  const shortfalls = orderShortfalls(orders, lots, settings).filter((x) => x.short > 0);
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>Ready to sell</div>
        {stock.length === 0 && <div style={ciderNote}>Nothing filled and unsold yet. Stock appears here as you record fills on a lot, and goes down as you dispatch.</div>}
        {stock.map((p) => (
          <div key={p.format} style={{ ...row, flexDirection: "column", gap: 4 }}>
            <span style={{ display: "flex", justifyContent: "space-between" }}>
              <b>{p.format}</b>
              <b>{isBulk(settings, p.format) ? `${r1(p.total)} L` : `${Math.round(p.total)}`}</b>
            </span>
            <span style={sub}>
              {p.lots.map(({ lot, count }) => (
                <button key={lot.id} type="button" onClick={() => onOpenLot(lot.id)} style={{ background: "none", border: "none", padding: 0, marginRight: 10, color: "#5C6B54", textDecoration: "underline", cursor: "pointer", fontSize: 11.5 }}>
                  {lot.lotNumber}: {isBulk(settings, p.format) ? `${r1(count)} L` : Math.round(count)}{lot.bestBefore ? ` (BB ${lot.bestBefore})` : ""}
                </button>
              ))}
            </span>
          </div>
        ))}
        {stock.length > 0 && <div style={{ ...ciderNote, marginTop: 8 }}>Oldest lots are listed first, and orders and market days take from them first.</div>}
      </div>
      {shortfalls.length > 0 && (
        <div style={{ ...ciderWarn, marginBottom: 14 }}>
          Not enough ready for open orders: {shortfalls.map((x) => `${x.format} need ${x.need}, have ${Math.round(x.ready)} (short ${x.short})`).join("; ")}.
        </div>
      )}
      <PackStockCard settings={settings} onSaveSettings={onSaveSettings} />
    </>
  );
}

// ─── Orders & market days ───────────────────────────────────────────────────
function LinesEditor({ lines, setLines, settings, customer, channel, label = "How many" }) {
  const st = juiceSettings(settings);
  const setLine = (i, patch) => setLines(lines.map((l, k) => {
    if (k !== i) return l;
    const next = { ...l, ...patch };
    if (patch.format != null) next.priceEach = String(priceFor(settings, customer, channel, next.format) ?? "");
    return next;
  }));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {lines.map((l, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr 1fr auto", gap: 8, alignItems: "end" }}>
          <SelectField label="Pack" value={l.format} onChange={(v) => setLine(i, { format: v })} options={st.formats} />
          <NumberField label={isBulk(settings, l.format) ? "Litres" : label} value={l.count} onChange={(v) => setLine(i, { count: v })} />
          <NumberField label={isBulk(settings, l.format) ? "$ per L" : "$ each"} value={l.priceEach} onChange={(v) => setLine(i, { priceEach: v })} />
          <button type="button" onClick={() => setLines(lines.filter((_, k) => k !== i))} style={{ ...binBtn, paddingBottom: 10 }} aria-label="Remove line"><Trash2 size={14} /></button>
        </div>
      ))}
      <button type="button" onClick={() => {
        const fmt = st.formats.find((f) => !lines.some((l) => l.format === f)) || st.formats[0];
        setLines([...lines, { format: fmt, count: "", priceEach: String(priceFor(settings, customer, channel, fmt) ?? "") }]);
      }} style={{ ...ciderBtn2, alignSelf: "flex-start" }}>+ Add a pack size</button>
    </div>
  );
}

const cleanLines = (lines) => lines.filter((l) => Number(l.count) > 0).map((l) => ({ format: l.format, count: Number(l.count), priceEach: l.priceEach === "" ? null : Number(l.priceEach) }));

function OrdersTab({ lots, orders, settings, userName, isOwner, onSaveOrder, onDeleteOrder, onDispatchOrder, onInvoiceOrder }) {
  const customers = juiceCustomers(settings);
  const [mode, setMode] = useState(null); // "order" | "market"
  const blankOrder = () => ({ customer: "", channel: "wholesale", orderDate: today(), dueDate: today(), repeatWeekly: false, notes: "", lines: [] });
  const blankMarket = () => ({ customer: "", channel: "market", orderDate: today(), cash: "", card: "", floatAmount: "", notes: "", lines: [] });
  const [o, setO] = useState(blankOrder);
  const [m, setM] = useState(blankMarket);
  const [busy, setBusy] = useState(null);
  const open = orders.filter((x) => x.kind === "order" && x.status === "open").sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || "")));
  const done = orders.filter((x) => !(x.kind === "order" && x.status === "open")).slice(0, 30);
  const setCustomer = (name) => {
    const c = findCustomer(settings, name);
    const channel = c?.channel || o.channel;
    setO({ ...o, customer: name, channel, lines: o.lines.map((l) => ({ ...l, priceEach: String(priceFor(settings, name, channel, l.format) ?? "") })) });
  };
  const saveOrder = async () => {
    const lines = cleanLines(o.lines);
    if (!o.customer.trim() || !lines.length) return;
    const r = await onSaveOrder({ ...o, kind: "order", status: "open", customer: o.customer.trim(), lines, createdBy: userName });
    if (r !== false) { setO(blankOrder()); setMode(null); }
  };
  const saveMarket = async () => {
    const lines = cleanLines(m.lines);
    if (!m.customer.trim() || !lines.length) return;
    setBusy("market");
    const ok = await onDispatchOrder({ ...m, kind: "market", status: "open", customer: m.customer.trim(), lines, createdBy: userName });
    setBusy(null);
    if (ok) { setM(blankMarket()); setMode(null); }
  };
  const mTotal = cleanLines(m.lines).reduce((a, l) => a + l.count * (l.priceEach || 0), 0);
  const taken = (Number(m.cash) || 0) + (Number(m.card) || 0);
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <button type="button" onClick={() => setMode(mode === "order" ? null : "order")} style={{ ...(mode === "order" ? ciderBtn : ciderBtn2), flex: 1 }}>+ New order</button>
        <button type="button" onClick={() => setMode(mode === "market" ? null : "market")} style={{ ...(mode === "market" ? ciderBtn : ciderBtn2), flex: 1 }}>+ Market day</button>
      </div>

      {mode === "order" && (
        <div style={ciderCard}>
          <div style={ciderHead}>New order</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={grid2}>
              <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <span style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "#5C6B54" }}>Customer (as in Xero)</span>
                <input list="juice-order-customers" value={o.customer} onChange={(e) => setCustomer(e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: "#F5F1E4", border: "1px solid #DDE0C8", borderRadius: 4, padding: "9px 10px", color: "#2A3324", fontSize: 14 }} />
                <datalist id="juice-order-customers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
              </label>
              <SelectField label="Type" value={channelLabel(o.channel)} onChange={(v) => {
                const channel = (DISPATCH_CHANNELS.find(([, l]) => l === v) || ["other"])[0];
                setO({ ...o, channel, lines: o.lines.map((l) => ({ ...l, priceEach: String(priceFor(settings, o.customer, channel, l.format) ?? "") })) });
              }} options={DISPATCH_CHANNELS.filter(([c]) => c !== "market").map(([, l]) => l)} />
            </div>
            <div style={grid2}>
              <TextField label="Ordered" type="date" value={o.orderDate} onChange={(v) => setO({ ...o, orderDate: v })} />
              <TextField label="Needed by" type="date" value={o.dueDate} onChange={(v) => setO({ ...o, dueDate: v })} />
            </div>
            <LinesEditor lines={o.lines} setLines={(lines) => setO({ ...o, lines })} settings={settings} customer={o.customer} channel={o.channel} />
            <Check label="Standing order — repeat every week" checked={o.repeatWeekly} onChange={(v) => setO({ ...o, repeatWeekly: v })} />
            <TextField label="Notes (delivery, PO number…)" value={o.notes} onChange={(v) => setO({ ...o, notes: v })} />
            <div style={ciderNote}>Total {money(cleanLines(o.lines).reduce((a, l) => a + l.count * (l.priceEach || 0), 0))} ex GST.</div>
            <button type="button" onClick={saveOrder} disabled={!o.customer.trim() || !cleanLines(o.lines).length} style={{ ...ciderBtn, opacity: o.customer.trim() && cleanLines(o.lines).length ? 1 : 0.5 }}>Save order</button>
          </div>
        </div>
      )}

      {mode === "market" && (
        <div style={ciderCard}>
          <div style={ciderHead}>Market day</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={grid2}>
              <TextField label="Market" value={m.customer} onChange={(v) => setM({ ...m, customer: v })} />
              <TextField label="Date" type="date" value={m.orderDate} onChange={(v) => setM({ ...m, orderDate: v })} />
            </div>
            <LinesEditor lines={m.lines} setLines={(lines) => setM({ ...m, lines })} settings={settings} customer="" channel="market" label="Sold" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <NumberField label="Cash taken" value={m.cash} onChange={(v) => setM({ ...m, cash: v })} suffix="$" />
              <NumberField label="Card taken" value={m.card} onChange={(v) => setM({ ...m, card: v })} suffix="$" />
              <NumberField label="Float" value={m.floatAmount} onChange={(v) => setM({ ...m, floatAmount: v })} suffix="$" />
            </div>
            <div style={ciderNote}>
              Sold {money(mTotal)} at your prices{taken ? ` · taken ${money(taken)} (cash after float ${money((Number(m.cash) || 0))})` : ""}
              {taken && Math.abs(taken - mTotal) >= 0.5 ? <span style={bad}> · {taken > mTotal ? "over" : "under"} by {money(Math.abs(taken - mTotal))}</span> : null}
              . Enter the cash you counted minus the float.
            </div>
            <TextField label="Notes" value={m.notes} onChange={(v) => setM({ ...m, notes: v })} />
            <button type="button" onClick={saveMarket} disabled={busy === "market" || !m.customer.trim() || !cleanLines(m.lines).length} style={{ ...ciderBtn, opacity: m.customer.trim() && cleanLines(m.lines).length ? 1 : 0.5 }}>{busy === "market" ? "Saving…" : "Save market day"}</button>
            <div style={ciderNote}>Saving takes what sold off your ready stock, oldest lots first, so every bottle stays traceable.</div>
          </div>
        </div>
      )}

      <div style={ciderCard}>
        <div style={ciderHead}>Open orders</div>
        {open.length === 0 && <div style={ciderNote}>No open orders.</div>}
        {open.map((x) => {
          const shortBy = x.lines.map((l) => ({ l, a: allocatePack(lots, l.format, l.count, settings) })).filter((y) => y.a.short > 0);
          const overdue = x.dueDate && x.dueDate < today();
          return (
            <div key={x.id} style={{ ...row, flexDirection: "column", gap: 6 }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span><b>{x.customer}</b> · {channelLabel(x.channel)}{x.repeatWeekly ? " · weekly" : ""}</span>
                <span style={overdue ? bad : undefined}>{x.dueDate ? `needed ${x.dueDate}` : ""}</span>
              </span>
              <span style={sub}>{x.lines.map((l) => `${l.count} × ${l.format}`).join(", ")} · {money(orderValue(x))}{x.notes ? ` · ${x.notes}` : ""}</span>
              {shortBy.length > 0 && <span style={{ ...sub, ...bad }}>Not enough ready: {shortBy.map((y) => `${y.l.format} short ${y.a.short}`).join(", ")}</span>}
              <span style={{ display: "flex", gap: 6 }}>
                <button type="button" disabled={busy === x.id || shortBy.length > 0} onClick={async () => { setBusy(x.id); await onDispatchOrder(x); setBusy(null); }} style={{ ...ciderBtn2, padding: "5px 10px", fontSize: 12, opacity: shortBy.length ? 0.5 : 1 }}>{busy === x.id ? "Dispatching…" : "Dispatch"}</button>
                <button type="button" onClick={() => onSaveOrder({ ...x, status: "cancelled" })} style={{ ...ciderBtn2, padding: "5px 10px", fontSize: 12 }}>Cancel</button>
              </span>
            </div>
          );
        })}
      </div>

      <div style={ciderCard}>
        <div style={ciderHead}>Done</div>
        {done.length === 0 && <div style={ciderNote}>Dispatched orders and market days show here.</div>}
        {done.map((x) => (
          <div key={x.id} style={row}>
            <span>
              {x.orderDate} · <b>{x.customer}</b> · {x.kind === "market" ? "Market day" : channelLabel(x.channel)} · {x.status}
              <span style={sub}>
                {x.lines.map((l) => `${l.count} × ${l.format}`).join(", ")} · {money(orderValue(x))}
                {x.kind === "market" && (x.cash != null || x.card != null) ? ` · cash ${money(x.cash || 0)}, card ${money(x.card || 0)}` : ""}
                {x.allocations?.length ? ` · lots ${[...new Set(x.allocations.map((a) => a.lotNumber))].join(", ")}` : ""}
              </span>
            </span>
            <span style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
              {isOwner && x.kind === "order" && x.status === "dispatched" && orderValue(x) > 0 && (x.xeroInvoiceId
                ? <span style={{ fontSize: 11, color: "#3E7A26" }}>Invoiced</span>
                : <button type="button" disabled={busy === `inv${x.id}`} onClick={async () => { setBusy(`inv${x.id}`); await onInvoiceOrder(x); setBusy(null); }} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 11.5 }}>{busy === `inv${x.id}` ? "Sending…" : "Invoice in Xero"}</button>)}
              {x.status === "cancelled" && <button type="button" onClick={() => onDeleteOrder(x.id)} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Customers ──────────────────────────────────────────────────────────────
function CustomersTab({ settings, lots, onSaveSettings }) {
  const st = juiceSettings(settings);
  const customers = juiceCustomers(settings);
  const blank = { id: null, name: "", channel: "wholesale", prices: {} };
  const [d, setD] = useState(blank);
  const [q, setQ] = useState("");
  const save = () => {
    if (!d.name.trim()) return;
    const clean = { ...d, id: d.id || uid(), name: d.name.trim(), prices: Object.fromEntries(Object.entries(d.prices).filter(([, v]) => v !== "" && Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)])) };
    onSaveSettings({ customers: d.id ? customers.map((c) => (c.id === d.id ? clean : c)) : [...customers, clean] });
    setD(blank);
  };
  const sales = (name) => lots.flatMap((l) => l.dispatches.filter((x) => x.customer.trim().toLowerCase() === name.trim().toLowerCase()));
  const shown = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <div style={ciderCard}>
        <div style={ciderHead}>{d.id ? `Edit ${d.name}` : "Add a customer"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={grid2}>
            <TextField label="Name (exactly as in Xero)" value={d.name} onChange={(v) => setD({ ...d, name: v })} />
            <SelectField label="Usually" value={channelLabel(d.channel)} onChange={(v) => setD({ ...d, channel: (DISPATCH_CHANNELS.find(([, l]) => l === v) || ["other"])[0] })} options={DISPATCH_CHANNELS.map(([, l]) => l)} />
          </div>
          <div style={ciderHead}>Their prices, ex GST (leave blank to use your default)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
            {st.packs.map((p) => (
              <NumberField key={p.id} label={p.kind === "bulk" ? `${p.name} per L` : p.name} value={d.prices[p.name] ?? ""} onChange={(v) => setD({ ...d, prices: { ...d.prices, [p.name]: v } })} suffix="$" />
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={save} disabled={!d.name.trim()} style={{ ...ciderBtn, flex: 1, opacity: d.name.trim() ? 1 : 0.5 }}>{d.id ? "Save customer" : "Add customer"}</button>
            {d.id && <button type="button" onClick={() => setD(blank)} style={ciderBtn2}>Cancel</button>}
          </div>
        </div>
      </div>
      <div style={ciderCard}>
        <div style={ciderHead}>Customers ({customers.length})</div>
        {customers.length > 6 && <div style={{ marginBottom: 8 }}><TextField label="Search" value={q} onChange={setQ} /></div>}
        {customers.length === 0 && <div style={ciderNote}>No customers yet. When you record a dispatch, start typing a name and saved customers come up with their prices.</div>}
        {shown.map((c) => {
          const s2 = sales(c.name);
          const total = s2.reduce((a, x) => a + dispatchValue(x), 0);
          const priced = Object.entries(c.prices || {}).map(([k, v]) => `${k} ${money(v)}`).join(" · ");
          return (
            <div key={c.id} style={row}>
              <span>
                <b>{c.name}</b> · {channelLabel(c.channel)}
                <span style={sub}>{priced || "default prices"}{s2.length ? ` · ${s2.length} dispatch${s2.length === 1 ? "" : "es"}, ${money(total)}` : ""}</span>
              </span>
              <span style={{ display: "flex", gap: 6 }}>
                <button type="button" onClick={() => setD({ ...c, prices: Object.fromEntries(Object.entries(c.prices || {}).map(([k, v]) => [k, String(v)])) })} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 11.5 }}>Edit</button>
                <button type="button" onClick={() => onSaveSettings({ customers: customers.filter((x) => x.id !== c.id) })} style={binBtn} aria-label="Delete"><Trash2 size={14} /></button>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ─── Finance ────────────────────────────────────────────────────────────────
function FinanceTab({ intakes, lots, orders = [], settings }) {
  const months = financeByMonth(intakes, lots, settings);
  const unbilled = intakes.filter((i) => i.bought && i.cost > 0 && !i.xeroBillId);
  const invoicedOrders = new Set(orders.filter((o) => o.xeroInvoiceId).map((o) => o.id));
  const uninvoiced = lots.flatMap((l) => l.dispatches.filter((d) => d.channel !== "market" && dispatchValue(d) > 0 && !d.xeroInvoiceId && !(d.orderId && invoicedOrders.has(d.orderId))).map((d) => ({ lot: l, d })));
  const marketMonths = {};
  orders.filter((o) => o.kind === "market").forEach((o) => {
    const k = String(o.orderDate).slice(0, 7);
    const r = (marketMonths[k] = marketMonths[k] || { days: 0, cash: 0, card: 0, sold: 0 });
    r.days += 1; r.cash += Number(o.cash) || 0; r.card += Number(o.card) || 0; r.sold += orderValue(o);
  });
  const th = { fontSize: 11, color: "#9BA88A", textAlign: "right", padding: "4px 6px", fontWeight: 400 };
  const td = { fontSize: 12.5, color: "#2A3324", textAlign: "right", padding: "6px 6px", borderTop: "1px solid #EEF0E2", whiteSpace: "nowrap" };
  return (
    <>
      {(unbilled.length > 0 || uninvoiced.length > 0) && (
        <div style={{ ...ciderWarn, marginBottom: 14 }}>
          {unbilled.length > 0 && <div>{unbilled.length} bought-in fruit {unbilled.length === 1 ? "delivery isn't" : "deliveries aren't"} in Xero yet ({unbilled.map((i) => i.code).join(", ")}). Send them from Fruit in.</div>}
          {uninvoiced.length > 0 && <div>{uninvoiced.length} wholesale or cider {uninvoiced.length === 1 ? "dispatch hasn't" : "dispatches haven't"} been invoiced ({[...new Set(uninvoiced.map((x) => x.lot.lotNumber))].join(", ")}). Invoice orders from Orders, and one-off dispatches from the lot.</div>}
        </div>
      )}
      <div style={ciderCard}>
        <div style={ciderHead}>By month (ex GST)</div>
        {months.length === 0 ? <div style={ciderNote}>Nothing recorded yet.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>Month</th><th style={th}>Fruit bought</th><th style={th}>Juice made</th><th style={th}>Cost to make</th><th style={th}>Sold</th><th style={th}>Sales</th></tr></thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <td style={{ ...td, textAlign: "left" }}>{monthLabelFromKey(m.month)}</td>
                    <td style={td}>{money(m.fruitBoughtCost)}{m.fruitKg ? <span style={sub}>{r1(m.fruitKg)} kg</span> : null}</td>
                    <td style={td}>{r1(m.pressedL)} L</td>
                    <td style={td}>{money(m.productionCost)}</td>
                    <td style={td}>{r1(m.sentL)} L</td>
                    <td style={td}>{money(m.revenue)}<span style={sub}>{Object.entries(m.byChannel).filter(([, v]) => v).map(([c, v]) => `${channelLabel(c)} ${money(v)}`).join(" · ")}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {Object.keys(marketMonths).length > 0 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Market days</div>
          {Object.entries(marketMonths).sort((a, b) => b[0].localeCompare(a[0])).map(([k, r]) => (
            <div key={k} style={row}>
              <span>{monthLabelFromKey(k)} · {r.days} market{r.days === 1 ? "" : "s"}<span style={sub}>cash {money(r.cash)} · card {money(r.card)} · at your prices {money(r.sold)}</span></span>
              <b>{money(r.cash + r.card)}</b>
            </div>
          ))}
        </div>
      )}
      <div style={ciderCard}>
        <div style={ciderHead}>By lot</div>
        {lots.length === 0 && <div style={ciderNote}>No lots yet.</div>}
        {lots.map((l) => {
          const m = lotMoney(l, intakes, lots, settings);
          return (
            <div key={l.id} style={row}>
              <span><b>{l.lotNumber}</b> · {l.product}<span style={sub}>cost {money(m.cost)} · {m.costPerL != null ? `${money(m.costPerL)}/L` : "—"} · sales {money(m.revenue)}</span></span>
              <span style={m.margin < 0 ? bad : ok}>{money(m.margin)}</span>
            </div>
          );
        })}
        <div style={{ ...ciderNote, marginTop: 8 }}>Margin is sales less the cost of the litres sold. Fruit cost comes from bought-in deliveries (and any cost you put on your own fruit), plus pack costs and other costs on each lot.</div>
      </div>
    </>
  );
}

export function JuicingView({ intakes, lots, orders = [], sprays = [], settings, userName, isOwner, companyName, initialTab = "lots", onSaveIntake, onDeleteIntake, onSaveLot, onDeleteLot, onSaveSettings, onSaveMockRecall, onSendBill, onInvoiceDispatch, onSaveOrder, onDeleteOrder, onInvoiceOrder, onSaveSpray, onDeleteSpray, onNotify }) {
  const [tab, setTab] = useState(initialTab);
  // Every settings change is a patch on top of what's saved, so saving one
  // part (e.g. stock) never wipes another (e.g. customers).
  const saveSettings = (patch, quiet) => onSaveSettings({ ...(settings || {}), ...patch }, quiet);
  const lowItems = lowStock(settings);

  // Dispatch an order or market day: take each line from the oldest lots,
  // record it on those lots (so it traces), then mark the order done. A
  // weekly standing order books next week's straight away.
  const dispatchOrder = async (order) => {
    const working = lots.map((l) => ({ ...l, dispatches: [...(l.dispatches || [])] }));
    const touched = new Set();
    const allocations = [];
    const orderId = order.id || uid();
    const date = order.kind === "market" ? order.orderDate || today() : today();
    for (const line of order.lines) {
      const { picks, short } = allocatePack(working, line.format, line.count, settings);
      if (short > 0) { onNotify && onNotify("error", `Not enough ${line.format} ready — short ${short}. Record a fill first.`); return false; }
      const litresEach = packFor(settings, line.format)?.sizeL ?? null;
      picks.forEach((p) => {
        const lot = working.find((l) => l.id === p.lotId);
        lot.dispatches.push({ id: uid(), orderId, date, channel: order.channel, customer: order.customer, format: line.format, count: p.count, priceEach: line.priceEach ?? "", litresEach, litres: fillLitres({ format: line.format, count: p.count, litresEach }) });
        touched.add(lot.id);
        allocations.push({ lotId: p.lotId, lotNumber: p.lotNumber, format: line.format, count: p.count });
      });
    }
    for (const id of touched) {
      const lot = working.find((l) => l.id === id);
      if ((await onSaveLot(lot)) === false) return false;
    }
    const saved = await onSaveOrder({ ...order, id: order.id, kind: order.kind || "order", status: "dispatched", allocations }, true, orderId);
    if (saved === false) return false;
    if (order.kind !== "market" && order.repeatWeekly) {
      const next = (d) => { const x = new Date(`${d || today()}T12:00:00`); x.setDate(x.getDate() + 7); return x.toISOString().slice(0, 10); };
      await onSaveOrder({ kind: "order", status: "open", customer: order.customer, channel: order.channel, orderDate: today(), dueDate: next(order.dueDate), repeatWeekly: true, lines: order.lines, notes: order.notes, createdBy: order.createdBy }, true);
    }
    onNotify && onNotify("success", order.kind === "market" ? "Market day saved." : `Dispatched to ${order.customer}.${order.repeatWeekly ? " Next week's order is booked." : ""}`);
    return true;
  };
  const [openLotId, setOpenLotId] = useState(null);
  const openLot = lots.find((l) => l.id === openLotId) || null;
  const attention = useMemo(() => lots.filter((l) => l.status !== "closed" && (lotSummary(l, settings).needsAction || (l.fills.length > 0 && l.pasteurisation.length === 0))), [lots, settings]);
  return (
    <div>
      <h1 style={{ fontFamily: "'Oswald', sans-serif", fontSize: 26, color: "#2A3324", margin: "0 0 4px", fontWeight: 500 }}>Juicing</h1>
      <div style={{ ...ciderNote, marginBottom: 16 }}>Fruit in → pressed lot → pasteurised → hot filled → dispatched. Every lot traces back to the orchard and forward to who got it.</div>
      {attention.length > 0 && (
        <div style={{ ...ciderWarn, marginBottom: 14, display: "flex", gap: 8 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>{attention.map((l) => l.lotNumber).join(", ")} {attention.length === 1 ? "has" : "have"} a reading below your limit without an action noted, or was filled with no pasteurising record.</span>
        </div>
      )}
      {lowItems.length > 0 && (
        <div style={{ ...ciderWarn, marginBottom: 14, display: "flex", gap: 8 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>Running low: {lowItems.map((i) => `${i.name} (${Math.round(Number(i.onHand) || 0)})`).join(", ")}.</span>
        </div>
      )}
      <Tabs tab={tab} setTab={setTab} tabs={[["fruit", "Fruit in"], ["lots", "Lots"], ["stock", "Stock"], ["orders", "Orders"], ["trace", "Trace"], ["customers", "Customers"], ...(isOwner ? [["finance", "Finance"]] : []), ["limits", "Settings"]]} />
      {tab === "fruit" && <FruitTab intakes={intakes} lots={lots} sprays={sprays} onSaveSpray={onSaveSpray} onDeleteSpray={onDeleteSpray} userName={userName} onSaveIntake={onSaveIntake} onDeleteIntake={onDeleteIntake} onSendBill={isOwner ? onSendBill : undefined} />}
      {tab === "lots" && (lots.length === 0 && intakes.length === 0
        ? <EmptyState icon={Apple} title="No fruit or juice yet" subtitle="Start by recording fruit in, then press it into a juice lot." action={{ label: "Record fruit in", onClick: () => setTab("fruit") }} />
        : <LotsTab intakes={intakes} lots={lots} settings={settings} userName={userName} onSaveLot={onSaveLot} onOpenLot={setOpenLotId} onSaveSettings={saveSettings} />)}
      {tab === "trace" && <TraceTab intakes={intakes} lots={lots} settings={settings} companyName={companyName} userName={userName} onSaveMockRecall={onSaveMockRecall} />}
      {tab === "stock" && <StockTab lots={lots} orders={orders} settings={settings} onSaveSettings={saveSettings} onOpenLot={setOpenLotId} />}
      {tab === "orders" && <OrdersTab lots={lots} orders={orders} settings={settings} userName={userName} isOwner={isOwner} onSaveOrder={onSaveOrder} onDeleteOrder={onDeleteOrder} onDispatchOrder={dispatchOrder} onInvoiceOrder={onInvoiceOrder} />}
      {tab === "customers" && <CustomersTab settings={settings} lots={lots} onSaveSettings={saveSettings} />}
      {tab === "finance" && isOwner && <FinanceTab intakes={intakes} lots={lots} orders={orders} settings={settings} />}
      {tab === "limits" && <LimitsTab settings={settings} onSaveSettings={saveSettings} isOwner={isOwner} />}
      {openLot && <LotDetail lot={openLot} intakes={intakes} lots={lots} onInvoiceDispatch={isOwner ? onInvoiceDispatch : undefined} showMoney={isOwner} onSaveSettings={saveSettings} settings={settings} userName={userName} onSaveLot={onSaveLot} onDeleteLot={onDeleteLot} onClose={() => setOpenLotId(null)} />}
      {tab !== "limits" && <div style={{ ...ciderNote, display: "flex", gap: 6, alignItems: "center" }}><CheckCircle2 size={13} /> Cleaning, pests, training, calibration and recalls are in Food Safety.</div>}
    </div>
  );
}

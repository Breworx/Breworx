import { useMemo, useState } from "react";
import { ciderCard, ciderHead, ciderNote, ciderWarn, ciderBtn, ciderBtn2 } from "./cider";
import { monthRecharge, rechargeMonths, rechargeSettings, xeroLinesFor, monthOf } from "../lib/ciderRecharge";

const money = (v) => (v == null ? "—" : `$${Number(v).toFixed(2)}`);
const monthName = (m) => {
  const [y, mo] = String(m).split("-").map(Number);
  if (!y || !mo) return m;
  return new Date(y, mo - 1, 1).toLocaleDateString("en-NZ", { month: "long", year: "numeric" });
};
const input = { background: "#F5F1E4", border: "1px solid #DDE0C8", borderRadius: 4, padding: "8px 9px", fontSize: 14, color: "#2A3324", width: "100%", boxSizing: "border-box" };
const cell = { padding: "5px 4px", fontSize: 12.5, color: "#2A3324", borderBottom: "1px solid #EEF0E2", verticalAlign: "top" };

// The monthly recharge to the cider company: juice comes from the partner,
// everything else Double Cone supplied is invoiced at cost.
export function CiderRechargeTab({ batches, inventory, consumables, costing, abvMethod, onSaveCosting, onSendToXero }) {
  const months = useMemo(() => {
    const list = rechargeMonths(batches);
    const now = monthOf(new Date().toISOString());
    return list.includes(now) ? list : [now, ...list];
  }, [batches]);
  const [month, setMonth] = useState(months[0]);
  const [editing, setEditing] = useState(null);
  const [sending, setSending] = useState(false);
  const settings = rechargeSettings(costing);
  const [contactName, setContactName] = useState(settings.contact?.name || "");

  const inv = useMemo(
    () => monthRecharge(month, { batches, inventory, consumables, costing, abvMethod }),
    [month, batches, inventory, consumables, costing, abvMethod]
  );
  const sent = settings.sent[month];
  const missing = inv.rows.some((r) => r.missing.length);

  const save = (patch) => {
    const cur = (costing && costing.ciderRecharge) || {};
    onSaveCosting({ ...(costing || {}), ciderRecharge: { ...cur, ...patch } });
  };
  const savePrice = (line, value) => {
    const v = Number(value);
    const prices = { ...settings.prices };
    if (value === "" || !Number.isFinite(v)) delete prices[line.key];
    else prices[line.key] = { price: v, unit: line.unit };
    save({ prices });
    setEditing(null);
  };
  const toggleBatch = (id, off) => save({ excluded: off ? [...new Set([...settings.excluded, id])] : settings.excluded.filter((x) => x !== id) });

  const send = async () => {
    const name = contactName.trim();
    if (!name) return;
    setSending(true);
    const result = await onSendToXero({
      contactName: name,
      contactId: settings.contact && settings.contact.name === name ? settings.contact.id : null,
      reference: `Cider recharge ${monthName(month)}`,
      lineItems: xeroLinesFor(inv),
    });
    setSending(false);
    if (result && !result.error) {
      save({ contact: { id: result.contactId || null, name }, sent: { ...settings.sent, [month]: { invoiceId: result.invoiceId || null, at: new Date().toISOString(), total: inv.total } } });
    }
  };

  return (
    <div>
      <div style={ciderCard}>
        <div style={ciderHead}>Cider co recharge</div>
        <div style={{ ...ciderNote, marginBottom: 10 }}>
          Everything Double Cone supplies for cider, at cost: ingredients and additions (not juice or water), cans, lids and cartons (not labels), keg hire, excise and levy, plus freight. Ingredients go on the month a batch is first packaged; cans, kegs and excise on the month of each run.
        </div>
        <select value={month} onChange={(e) => setMonth(e.target.value)} style={input}>
          {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
      </div>

      {!inv.rows.length && <div style={{ ...ciderCard, ...ciderNote }}>No cider was packaged in {monthName(month)}, so there's nothing to recharge yet.</div>}

      {inv.rows.map((r) => (
        <div key={r.batch.id} style={ciderCard}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
            <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 16, color: "#2A3324" }}>{r.batch.name}{r.batch.number ? ` #${r.batch.number}` : ""}</div>
            <div style={{ fontWeight: 600, color: "#2A3324" }}>{money(r.total)}</div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td style={cell}>
                    {l.name}
                    {l.kind === "ingredient" && <div style={{ color: "#9BA88A", fontSize: 11.5 }}>{l.qty} {l.unit}{l.source === "saved" ? " · your price" : ""}</div>}
                    {(l.kind === "packaging" || l.kind === "keg") && <div style={{ color: "#9BA88A", fontSize: 11.5 }}>{l.qty} × {money(l.unitPrice)}{l.date ? ` · ${l.date}` : ""}</div>}
                  </td>
                  <td style={{ ...cell, textAlign: "right", whiteSpace: "nowrap" }}>
                    {l.kind === "ingredient" && editing === `${r.batch.id}|${i}` ? (
                      <PriceEditor line={l} onSave={(v) => savePrice(l, v)} onCancel={() => setEditing(null)} />
                    ) : l.kind === "ingredient" ? (
                      <button type="button" onClick={() => setEditing(`${r.batch.id}|${i}`)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: l.missing ? "#B4532A" : "#2A3324", textDecoration: "underline dotted", fontSize: 12.5 }}>
                        {l.missing ? "Add price" : money(l.amount)}
                      </button>
                    ) : l.missing ? <span style={{ color: "#B4532A" }}>No price</span> : money(l.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.missing.length > 0 && <div style={{ ...ciderWarn, marginTop: 8 }}>Missing a price for {r.missing.join(", ")}. Tap "Add price" on an ingredient, or add the cost in stock, so the total is right.</div>}
          <button type="button" onClick={() => toggleBatch(r.batch.id, true)} style={{ ...ciderBtn2, marginTop: 8, fontSize: 12 }}>Leave this batch off the recharge</button>
        </div>
      ))}

      {inv.excludedBatches.length > 0 && (
        <div style={ciderCard}>
          <div style={ciderHead}>Not recharged</div>
          {inv.excludedBatches.map((b) => (
            <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "4px 0" }}>
              <span style={{ fontSize: 13 }}>{b.name}{b.number ? ` #${b.number}` : ""}</span>
              <button type="button" onClick={() => toggleBatch(b.id, false)} style={{ ...ciderBtn2, fontSize: 12 }}>Add back</button>
            </div>
          ))}
        </div>
      )}

      <div style={ciderCard}>
        <div style={ciderHead}>Freight and keg hire</div>
        <label style={{ ...ciderNote, display: "block", marginBottom: 4 }}>Freight for {monthName(month)} ($, ex GST)</label>
        <NumberField key={month} value={settings.freight[month] ?? ""}onCommit={(v) => { const freight = { ...settings.freight }; if (v === "") delete freight[month]; else freight[month] = Number(v); save({ freight }); }} />
        <label style={{ ...ciderNote, display: "block", margin: "10px 0 4px" }}>Keg hire per keg filled ($, any size)</label>
        <NumberField value={settings.kegHire} onCommit={(v) => save({ kegHire: v === "" ? 30 : Number(v) })} />
      </div>

      <div style={ciderCard}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#5C6B54" }}><span>Batches</span><span>{money(inv.subtotal)}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: "#5C6B54" }}><span>Freight</span><span>{money(inv.freight)}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'Oswald', sans-serif", fontSize: 18, color: "#2A3324", marginTop: 6 }}><span>To invoice (ex GST)</span><span>{money(inv.total)}</span></div>
      </div>

      <div style={ciderCard}>
        <div style={ciderHead}>Send to Xero</div>
        <label style={{ ...ciderNote, display: "block", marginBottom: 4 }}>Cider company (Xero contact name)</label>
        <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="e.g. Four Seasons Cider Co" style={input} />
        <div style={{ ...ciderNote, margin: "6px 0 10px" }}>If there's no Xero contact with this name yet, one is created. The invoice goes in as a draft so you can check it before approving.</div>
        {sent && <div style={{ ...ciderNote, marginBottom: 8, color: "#3C6E2A" }}>Sent as a draft on {new Date(sent.at).toLocaleDateString("en-NZ")} ({money(sent.total)}). Sending again makes a second draft.</div>}
        {missing && <div style={{ ...ciderWarn, marginBottom: 8 }}>Some prices are missing above, so this total is short.</div>}
        <button type="button" disabled={!contactName.trim() || !inv.total || sending || !onSendToXero} onClick={send} style={{ ...ciderBtn, width: "100%", opacity: !contactName.trim() || !inv.total || sending ? 0.5 : 1 }}>
          {sending ? "Sending…" : `Send ${money(inv.total)} to Xero as a draft`}
        </button>
      </div>
    </div>
  );
}

function PriceEditor({ line, onSave, onCancel }) {
  const start = line.source === "saved" || line.unitPrice != null ? String(Math.round(line.unitPrice * 1e6) / 1e6) : "";
  const [v, setV] = useState(start);
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <span style={{ fontSize: 11.5, color: "#5C6B54" }}>$ per {line.unit}</span>
      <input autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} style={{ ...input, width: 80, padding: "4px 6px", fontSize: 13 }} />
      <button type="button" onClick={() => onSave(v.trim())} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 12 }}>Save</button>
      <button type="button" onClick={onCancel} style={{ ...ciderBtn2, padding: "4px 8px", fontSize: 12 }}>×</button>
    </span>
  );
}

function NumberField({ value, onCommit }) {
  const [v, setV] = useState(value === "" || value == null ? "" : String(value));
  return <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onCommit(v.trim())} style={input} />;
}

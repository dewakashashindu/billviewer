"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PermissionGate } from "@/components/WebPermissions";

type Row = Record<string, unknown>;
type Combo = { ComboTypeCode: string; ComboType: string; Color?: string };
type TaxDefinition = { TaxVatCode: string; TaxVatName: string; RuleType: string; RateType?: string; Amount?: number; IsEnabled?: boolean | number; IsItemWise?: boolean | number };
type ApiData = { items?: Row[]; comboTypes?: Combo[]; taxDefinitions?: TaxDefinition[]; itemTaxSettings?: Array<{ TaxVatCode: string; TaxVatEnable: boolean | number }>; taxDefinitionsWarning?: string | null; error?: string };

const text = (v: unknown) => v == null ? "" : String(v).trim();
const bool = (v: unknown) => v === true || v === 1 || ["1", "true", "yes", "y"].includes(String(v ?? "").toLowerCase());
const moneyFields = ["SalesPrice", "SepecialSellingPrice", "CostPrice", "PromoPrice", "TaxRate", "RowCost", "CostMarkup", "SalesMargin", "RevisedPrice", "ItemDiscountPercentage"];
const numberFields = ["NofCallories", "PrepDuration", "ListingOrder"];
const flagFields: Array<[string, string]> = [
  ["Enable", "Enable item"], ["AskForPrice", "Ask for price"], ["TransferItem", "Transfer item"], ["SetMenu", "Set menu"],
  ["PromoItem", "Promotional item"], ["hasfreeitems", "Has free items"], ["ComboItem", "Combo item"], ["FastMoving", "Fast moving"],
  ["CocktailItem", "Cocktail item"], ["DisplayInFront", "Display in front"], ["FOCPromoItem", "FOC promotional item"],
  ["DiscountedItem", "Discounted item"], ["OtherVATCalItem", "Other VAT calculation item"], ["ItemNotAvailable", "Item not available"],
  ["KOTBOTEnable", "KOT/BOT enabled"], ["PrintKOTBOT", "Print KOT/BOT"], ["REvisedpriceApply", "Apply revised price"],
];

export default function BillingMenuItemSetup() {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [item, setItem] = useState<Row | null>(null);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [taxes, setTaxes] = useState<TaxDefinition[]>([]);
  const [taxEnabled, setTaxEnabled] = useState<Record<string, boolean>>({});
  const [taxWarning, setTaxWarning] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async (search = "") => {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/billing-control/menu-items?q=${encodeURIComponent(search)}`, { cache: "no-store" });
      const data = await response.json() as ApiData;
      if (!response.ok) throw new Error(data.error || "Could not load menu items.");
      setRows(data.items ?? []); setCombos(data.comboTypes ?? []); setTaxes(data.taxDefinitions ?? []); setTaxWarning(data.taxDefinitionsWarning ?? "");
      setItem(null); setTaxEnabled({});
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load menu items."); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/billing-control/menu-items?q=", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as ApiData;
        if (!response.ok) throw new Error(data.error || "Could not load menu items.");
        if (!cancelled) {
          setRows(data.items ?? []); setCombos(data.comboTypes ?? []); setTaxes(data.taxDefinitions ?? []); setTaxWarning(data.taxDefinitionsWarning ?? "");
        }
      })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not load menu items."); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, []);
  const selectedCode = text(item?.MenuItmId);
  const numeric = useMemo(() => new Set([...moneyFields, ...numberFields]), []);

  async function chooseItem(row: Row) {
    const code = text(row.MenuItmId);
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/billing-control/menu-items?id=${encodeURIComponent(code)}`, { cache: "no-store" });
      const data = await response.json() as ApiData;
      if (!response.ok || !data.items?.[0]) throw new Error(data.error || "Could not load this item.");
      setItem(data.items[0]); setTaxes(data.taxDefinitions ?? []); setTaxWarning(data.taxDefinitionsWarning ?? "");
      const enabled: Record<string, boolean> = {};
      for (const setting of data.itemTaxSettings ?? []) enabled[text(setting.TaxVatCode).toUpperCase()] = bool(setting.TaxVatEnable);
      setTaxEnabled(enabled);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load this item."); }
    finally { setBusy(false); }
  }

  async function saveTaxSettings() {
    if (!selectedCode) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/billing-control/menu-items", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemCode: selectedCode, taxSelections: taxes.map((tax) => ({ code: tax.TaxVatCode, enabled: !!taxEnabled[text(tax.TaxVatCode).toUpperCase()] })) }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save tax settings.");
      setMessage("Tax selections saved.");
      const refreshed = await fetch(`/api/billing-control/menu-items?id=${encodeURIComponent(selectedCode)}`, { cache: "no-store" });
      const refreshedData = await refreshed.json() as ApiData;
      if (refreshed.ok) {
        const enabled: Record<string, boolean> = {};
        for (const setting of refreshedData.itemTaxSettings ?? []) enabled[text(setting.TaxVatCode).toUpperCase()] = bool(setting.TaxVatEnable);
        setTaxEnabled(enabled);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save tax settings."); }
    finally { setBusy(false); }
  }

  function field(label: string, key: string, opts: { type?: string; readOnly?: boolean; max?: number; hint?: string } = {}) {
    const value = item?.[key];
    return <label className="bmis-field" key={key}><span>{label}</span>
      <input type={opts.type ?? (numeric.has(key) ? "number" : "text")} step={numeric.has(key) && !numberFields.includes(key) ? "any" : undefined}
        min={numeric.has(key) ? "0" : undefined} maxLength={opts.max} disabled={busy}
        value={value == null ? "" : String(value)} readOnly />
      {opts.hint && <small className="bmis-hint">{opts.hint}</small>}
    </label>;
  }

  return <main className="bmis-page">
    <div className="bmis-crumb">Billing Control <i>/</i> Reference <i>/</i> <b>Menu Item Setup</b></div>
    <header className="bmis-header"><div><span className="bmis-eyebrow">REFERENCE DATA · MENU ITEMS</span><h1>Finished Product Configuration</h1><p>Load and review existing menu items.</p></div><span className="bmis-badge">ITEM DETAILS · TAX SETTINGS</span></header>
    {error && <div className="bmis-alert" role="alert">{error}</div>}{message && <div className="bmis-success" role="status">{message}</div>}
    <div className="bmis-layout">
      <aside className="bmis-card bmis-search"><div className="bmis-card-head"><div><small>EXISTING RECORDS</small><h2>Find menu item</h2></div><span>{rows.length} shown</span></div>
        <form className="bmis-search-form" onSubmit={(e) => { e.preventDefault(); void load(query); }}><input value={query} maxLength={100} placeholder="Code or description…" onChange={(e) => setQuery(e.target.value)} /><button type="submit" disabled={busy}>Search</button></form>
        <div className="bmis-results">{busy && !rows.length ? <p>Loading…</p> : rows.length ? rows.map((row, index) => <button type="button" key={`${text(row.MenuItmId)}-${index}`} className={`bmis-result ${selectedCode === text(row.MenuItmId) ? "active" : ""}`} onClick={() => void chooseItem(row)}><b>{text(row.MenuItmId)}</b><span>{text(row.MenuItmDes) || "(no description)"}</span><small>{bool(row.Enable) ? "Enabled" : "Disabled"}</small></button>) : <p className="bmis-empty">No matching menu items.</p>}</div>
      </aside>
      <section className="bmis-main">
        {!item ? <div className="bmis-card bmis-placeholder"><span>⌕</span><h2>Select an existing item</h2><p>Search by menu-item code or description, then choose a row to review.</p></div> : <>
          <section className="bmis-card"><div className="bmis-card-head"><div><small>MENU ITEM INFORMATION</small><h2>{selectedCode} · {text(item.MenuItmDes)}</h2></div><span className="bmis-pill">Existing item</span></div>
            <div className="bmis-fields">
              {field("Item code", "MenuItmId", { readOnly: true })}
              {field("Item description", "MenuItmDes", { max: 100 })}
              {field("Print description", "PrintDes", { max: 50 })}
              {field("KOT/BOT description", "KOTBOTDES", { max: 50 })}
              {field("Category / group code", "Category", { max: 2 })}
              <label className="bmis-field"><span>Combo type</span><select value={text(item.ComboTypeCode)} disabled><option value="">Select combo type</option>{combos.map((c) => <option key={c.ComboTypeCode} value={c.ComboTypeCode}>{c.ComboTypeCode} — {c.ComboType}</option>)}</select></label>
              {field("Sales department code", "SalesDeptCode", { max: 10 })}
              {field("Listing order", "ListingOrder")}
            </div>
          </section>
          <section className="bmis-card"><div className="bmis-card-head"><div><small>PRICING & COST</small><h2>Prices and calculations</h2></div></div><div className="bmis-fields">
            {field("Sales price", "SalesPrice", { type: "number" })}{field("Special selling price", "SepecialSellingPrice", { type: "number" })}{field("Cost price", "CostPrice", { type: "number" })}{field("Promotional price", "PromoPrice", { type: "number" })}
            {field("Tax rate", "TaxRate", { type: "number" })}{field("Row cost", "RowCost", { type: "number" })}{field("Cost markup", "CostMarkup", { type: "number" })}{field("Sales margin", "SalesMargin", { type: "number" })}
            {field("Revised price", "RevisedPrice", { type: "number" })}{field("Item discount %", "ItemDiscountPercentage", { type: "number" })}{field("Calories", "NofCallories", { type: "number" })}{field("Prep duration", "PrepDuration", { type: "number" })}
          </div></section>
          <section className="bmis-card"><div className="bmis-card-head"><div><small>KITCHEN ROUTING</small><h2>Printer and ticket fields</h2></div></div><div className="bmis-fields">{field("KOT/BOT code", "KOTBOT", { max: 2 })}{field("Production printer 1", "ProdPrinter1", { max: 10 })}{field("Production printer 2", "ProdPrinter2", { max: 10 })}</div></section>
          <section className="bmis-card"><div className="bmis-card-head"><div><small>ITEM FLAGS</small><h2>Configuration options</h2></div></div><div className="bmis-flags">{flagFields.map(([key, label]) => <label key={key} className="bmis-check"><input type="checkbox" checked={bool(item[key])} disabled /><span>{label}</span></label>)}</div></section>
          <section className="bmis-card"><div className="bmis-card-head"><div><small>TAX, VAT &amp; CHARGES</small><h2>Per-item applicability</h2></div><span className="bmis-pill">{taxes.length} available</span></div>
            {taxWarning && <div className="bmis-tax-warning">{taxWarning}</div>}
            <div className="bmis-tax-list">{taxes.map((t) => { const code = text(t.TaxVatCode); return <label className="bmis-tax-row" key={code}><input type="checkbox" checked={!!taxEnabled[code.toUpperCase()]} disabled={busy} onChange={(e) => setTaxEnabled((current) => ({ ...current, [code.toUpperCase()]: e.target.checked }))} /><span><b>{text(t.TaxVatName)}</b><small>Enable</small></span></label>; })}{!taxes.length && !taxWarning && <p className="bmis-empty">No active tax, VAT, or charge options.</p>}</div>
          </section>
          <div className="bmis-savebar"><button type="button" disabled={busy} className="bmis-button" onClick={() => void load(query)}>Reload items</button><PermissionGate permission="items:SAVE"><button type="button" disabled={busy || !item} className="bmis-button primary" onClick={() => void saveTaxSettings()}>{busy ? "Saving…" : "Save tax settings"}</button></PermissionGate></div>
        </>}
      </section>
    </div>
  </main>;
}

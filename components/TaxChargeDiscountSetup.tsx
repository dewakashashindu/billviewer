"use client";

import { useEffect, useState } from "react";

type Mode = "DI" | "TA" | "DL" | "PU";
type Kind = "Tax" | "Charge";
type RateType = "Percentage" | "Fixed amount" | "Input";
type Rule = { id: string; name: string; code: string; kind: Kind; rateType: RateType; rate: string; enabled: boolean; modes: Mode[]; formula: string[]; order: number; itemWiseCalculation: boolean };
type GrossPart = { id: string; label: string; detail: string; enabled: boolean; sign: "+" | "−" };
type SettingsPayload = { grossParts: GrossPart[]; discountParts: GrossPart[]; rules: Rule[]; netFormula: string[] };

const modeOptions: { id: Mode; label: string }[] = [{ id: "DI", label: "Dining" }, { id: "TA", label: "Take away" }, { id: "DL", label: "Delivery" }, { id: "PU", label: "Pick up" }];
const initialGross: GrossPart[] = [{ id: "SV", label: "Sum of sales value", detail: "Sales price × quantity", enabled: true, sign: "+" }];
const initialAfterDiscount: GrossPart[] = [
  { id: "LID", label: "Line item discount", detail: "Discounted order lines", enabled: true, sign: "−" },
  { id: "BWD", label: "Bill-wise discount", detail: "Non-credit customer discount", enabled: true, sign: "−" },
  { id: "CUD", label: "Customer discount", detail: "Credit customer discount", enabled: true, sign: "−" },
];
const initialRules: Rule[] = [
  { id: "service-charge", name: "Service charge", code: "SC", kind: "Charge", rateType: "Percentage", rate: "10", enabled: true, modes: ["DI"], formula: ["Gross After Discount", "×", "Rate", "÷", "100"], order: 1, itemWiseCalculation: true },
  { id: "tdl", name: "TDL", code: "TDL", kind: "Tax", rateType: "Percentage", rate: "1", enabled: true, modes: ["DI", "TA", "DL", "PU"], formula: ["Gross After Discount", "×", "Rate", "÷", "100"], order: 2, itemWiseCalculation: true },
  { id: "other-vat", name: "Other VAT", code: "OVAT", kind: "Tax", rateType: "Percentage", rate: "0", enabled: true, modes: ["DI", "TA"], formula: ["(", "Gross After Discount", "+", "TDL", ")", "×", "Rate", "÷", "100"], order: 3, itemWiseCalculation: true },
  { id: "vat", name: "VAT", code: "VAT", kind: "Tax", rateType: "Percentage", rate: "18", enabled: true, modes: ["DI", "TA", "DL", "PU"], formula: ["(", "Gross After Discount", "+", "TDL", "+", "Other VAT", ")", "×", "Rate", "÷", "100"], order: 4, itemWiseCalculation: true },
  { id: "delivery-charge", name: "Delivery charge", code: "DELIVERY", kind: "Charge", rateType: "Input", rate: "0", enabled: true, modes: ["DL"], formula: ["Delivery amount"], order: 5, itemWiseCalculation: true },
  { id: "packing-charge", name: "Packing charge", code: "PACK", kind: "Charge", rateType: "Fixed amount", rate: "0", enabled: false, modes: ["TA", "DL"], formula: ["Fixed amount"], order: 6, itemWiseCalculation: true },
];
const formulaBaseTokens = ["Gross", "Gross After Discount", "Line item discount", "Bill-wise discount", "Customer discount", "Delivery amount", "Rate", "Fixed amount", "100"];
const formulaTokenLabel = (token: string, rule?: Rule) => token === "Rate" && rule ? `${rule.name.trim() || "Rule"} rate` : token;
const newRule = (order = 1): Rule => ({ id: `charge-${Date.now()}`, name: "New charge", code: `CHARGE_${Date.now()}`, kind: "Charge", rateType: "Percentage", rate: "", enabled: true, modes: ["DI"], formula: ["Gross After Discount", "×", "Rate", "÷", "100"], order, itemWiseCalculation: true });

export default function TaxChargeDiscountSetup() {
  const [calculationTab, setCalculationTab] = useState<"forward" | "backward">("forward");
  const [settingsStatus, setSettingsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [settingsError, setSettingsError] = useState("");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [grossParts, setGrossParts] = useState(initialGross);
  const [discountParts, setDiscountParts] = useState(initialAfterDiscount);
  const [rules, setRules] = useState(initialRules);
  const [netFormula, setNetFormula] = useState<string[]>(["Gross After Discount", "+", "Service charge", "+", "TDL", "+", "Other VAT", "+", "VAT", "+", "Delivery amount"]);
  const [formulaRuleId, setFormulaRuleId] = useState<string | null>(null);
  const [formulaNetOpen, setFormulaNetOpen] = useState(false);
  const editingRule = rules.find((rule) => rule.id === formulaRuleId) ?? null;
  const formulaEditorTokens = editingRule?.formula ?? netFormula;
  const formulaTitle = editingRule?.name ?? "Net Total";
  const fixedFormulaChoices = formulaBaseTokens.filter((token) => formulaNetOpen ? token !== "Rate" && token !== "Fixed amount" : true);
  const formulaChoices = [...new Map([...fixedFormulaChoices, ...grossParts.map((part) => part.label), ...discountParts.map((part) => part.label), ...rules.filter((rule) => rule.id !== editingRule?.id).map((rule) => rule.name)].map((token) => [token.toLocaleLowerCase(), token])).values()];

  const toggleGrossPart = (id: string, enabled: boolean) => setGrossParts((current) => current.map((part) => part.id === id ? { ...part, enabled } : part));
  const toggleDiscountPart = (id: string, enabled: boolean) => setDiscountParts((current) => current.map((part) => part.id === id ? { ...part, enabled } : part));
  const updateRule = (id: string, changes: Partial<Rule>) => setRules((current) => current.map((rule) => rule.id === id ? { ...rule, ...changes } : rule));
  const toggleMode = (rule: Rule, mode: Mode) => updateRule(rule.id, { modes: rule.modes.includes(mode) ? rule.modes.filter((value) => value !== mode) : [...rule.modes, mode] });
  const closeFormula = () => { setFormulaRuleId(null); setFormulaNetOpen(false); };
  const openRuleFormula = (id: string) => { setFormulaNetOpen(false); setFormulaRuleId(id); };
  const openNetFormula = () => { setFormulaRuleId(null); setFormulaNetOpen(true); };
  const addRule = () => { const nextOrder = Math.max(0, ...rules.map((rule) => rule.order)) + 1; const rule = newRule(nextOrder); setRules((current) => [...current, rule]); closeFormula(); };
  const updateFormula = (tokens: string[]) => {
    if (editingRule) updateRule(editingRule.id, { formula: tokens });
    else if (formulaNetOpen) setNetFormula(tokens);
  };
  const addFormulaToken = (token: string) => updateFormula([...formulaEditorTokens, token]);
  const removeFormulaToken = (index: number) => updateFormula(formulaEditorTokens.filter((_, tokenIndex) => tokenIndex !== index));
  const resetFormula = () => updateFormula([]);

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      setSettingsStatus("loading");
      setSettingsError("");
      try {
        const response = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
        if (!response.ok || !payload?.settings) throw new Error(payload?.error || "Could not load the saved billing settings.");
        if (!active) return;
        setGrossParts(payload.settings.grossParts);
        setDiscountParts(payload.settings.discountParts);
        setRules(payload.settings.rules);
        setNetFormula(payload.settings.netFormula);
        setSettingsStatus("ready");
      } catch (error) {
        if (!active) return;
        setSettingsError(error instanceof Error ? error.message : "Could not load the saved billing settings.");
        setSettingsStatus("error");
      }
    };
    void loadSettings();
    return () => { active = false; };
  }, []);

  const saveSettings = async () => {
    if (settingsStatus !== "ready" || settingsSaving) return;
    setSettingsSaving(true);
    setSettingsError("");
    setSettingsMessage("");
    try {
      const response = await fetch("/api/billing-control/tax-charge-discount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grossParts, discountParts, rules, netFormula }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; savedCount?: number; error?: string } | null;
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || "Could not save billing calculation settings.");
      const refreshed = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
      const refreshedPayload = await refreshed.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
      if (!refreshed.ok || !refreshedPayload?.settings) throw new Error(refreshedPayload?.error || "Settings saved, but the refreshed values could not be loaded.");
      setGrossParts(refreshedPayload.settings.grossParts);
      setDiscountParts(refreshedPayload.settings.discountParts);
      setRules(refreshedPayload.settings.rules);
      setNetFormula(refreshedPayload.settings.netFormula);
      setSettingsMessage(`${payload.savedCount ?? 0} settings saved to Tbl_TaxVatDefinitions.`);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Could not save billing calculation settings.");
    } finally {
      setSettingsSaving(false);
    }
  };

  const resetSettings = async () => {
    if (settingsStatus !== "ready" || settingsSaving) return;
    setSettingsError("");
    setSettingsMessage("");
    try {
      const response = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
      if (!response.ok || !payload?.settings) throw new Error(payload?.error || "Could not reload saved settings.");
      setGrossParts(payload.settings.grossParts);
      setDiscountParts(payload.settings.discountParts);
      setRules(payload.settings.rules);
      setNetFormula(payload.settings.netFormula);
      closeFormula();
      setSettingsMessage("Unsaved changes were discarded; saved settings reloaded.");
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Could not reload saved settings.");
    }
  };

  const renderFixedParts = (items: GrossPart[], onToggle: (id: string, enabled: boolean) => void, step: string, title: string, equation: string, description: string) => (
    <section className="tcd-stage">
      <header className="tcd-stage-heading"><span className="tcd-stage-number">{step}</span><div><span className="tcd-eyebrow">BILL CALCULATION · STEP {step}</span><h2>{title}</h2><p>{description}</p></div><strong className="tcd-stage-equation">{equation}</strong></header>
      <div className="tcd-part-list">{items.map((part) => <div className={`tcd-part ${!part.enabled ? "is-disabled" : ""}`} key={part.id}><span className={`tcd-static-operator ${part.sign === "−" ? "is-minus" : ""}`}>{part.sign}</span><div className="tcd-part-main"><strong>{part.label}</strong><small>{part.detail}</small></div><label className="tcd-part-switch" aria-label={`${part.label} enabled`}><input type="checkbox" checked={part.enabled} onChange={(event) => onToggle(part.id, event.target.checked)}/><i/></label></div>)}</div>
      <div className="tcd-stage-foot"><span>FORMULA ORDER</span><b>{items.filter((part) => part.enabled).map((part, index) => `${index ? part.sign + " " : ""}${part.label}`).join(" ")}</b></div>
    </section>
  );

  return (
    <main className="tcd-page">
      <div className="tcd-breadcrumb"><span>Billing Control</span><i>/</i><span>Reference</span><i>/</i><strong>Tax, Charges and Discount Setup</strong></div>
      <header className="tcd-header"><div><span className="tcd-eyebrow">BILLING CONTROL · REFERENCE</span><h1>Tax, Charges and Discount Setup</h1><p>Set the bill calculation order and control applicable taxes and charges.</p></div><button className="tcd-button tcd-button-primary" type="button" onClick={addRule}>＋ Add tax / charge</button></header>
      <div className="tcd-calculation-tabs" role="tablist" aria-label="Calculation method">
        <button className={`tcd-calculation-tab ${calculationTab === "forward" ? "is-active" : ""}`} type="button" role="tab" aria-selected={calculationTab === "forward"} onClick={() => setCalculationTab("forward")}><span>01</span>Forward Calculation</button>
        <button className={`tcd-calculation-tab ${calculationTab === "backward" ? "is-active" : ""}`} type="button" role="tab" aria-selected={calculationTab === "backward"} onClick={() => setCalculationTab("backward")}><span>02</span>Backward Calculation</button>
      </div>
      {settingsStatus === "loading" && <div className="tcd-settings-notice" role="status">Loading saved rules from the database…</div>}
      {settingsError && <div className="tcd-settings-notice is-error" role="alert">{settingsError}</div>}
      {settingsMessage && <div className="tcd-settings-notice is-success" role="status">{settingsMessage}</div>}
      <div className="tcd-settings-notice">Active database destination: <b>dbo.Tbl_TaxVatDefinitions</b>. System rows use fixed codes; the screen only exposes their approved fields.</div>
      {calculationTab === "forward" ? <div className="tcd-forward-calculation" role="tabpanel" aria-label="Forward Calculation">
      <div className="tcd-stage-stack">
        {renderFixedParts(grossParts, toggleGrossPart, "01", "Sum of sales value", "Σ sales value", "Sum the sales value of each bill item line (sales price × quantity).")}
        <div className="tcd-flow-connector"><span>SALES VALUE</span><b>↓</b><span>DISCOUNT SPECIFICATION</span></div>
        {renderFixedParts(discountParts, toggleDiscountPart, "02", "Discount Specification", "Sales value − enabled discounts", "Choose the discounts to subtract before calculating taxes or charges.")}
      </div>

      <section className="tcd-rule-section">
        <div className="tcd-section-title"><div><span className="tcd-eyebrow">STEP 03 · VAT &amp; TAX DEFINITIONS</span><h2>Taxes and charges</h2><p>Enable each definition, enter its rate, set order modes and choose its formula.</p></div><button className="tcd-button tcd-button-outline" type="button" onClick={addRule}>＋ Add definition</button></div>
        <div className="tcd-rule-list">{rules.map((rule, index) => <article className={`tcd-rule-card ${!rule.enabled ? "is-disabled" : ""}`} key={rule.id}>
          <div className="tcd-rule-number">{String(index + 1).padStart(2, "0")}</div>
          <label className="tcd-enabled-check" title={rule.enabled ? "Enabled" : "Disabled"}><input type="checkbox" checked={rule.enabled} onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}/><span className="tcd-check-box">✓</span></label>
          <label className="tcd-inline-field tcd-name-field"><small>Name</small><input aria-label={`${rule.name} name`} value={rule.name} onChange={(event) => updateRule(rule.id, { name: event.target.value })}/></label>
          <label className="tcd-inline-field tcd-code-field"><small>Code</small><input aria-label={`${rule.name} code`} value={rule.code} onChange={(event) => updateRule(rule.id, { code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })}/></label>
          <label className="tcd-inline-field tcd-kind-field"><small>Type</small><select aria-label={`${rule.name} type`} value={rule.kind} onChange={(event) => updateRule(rule.id, { kind: event.target.value as Kind })}><option>Tax</option><option>Charge</option></select></label>
          <label className="tcd-inline-field tcd-rate-type"><small>Rate type</small><select aria-label={`${rule.name} rate type`} value={rule.rateType} onChange={(event) => updateRule(rule.id, { rateType: event.target.value as RateType })}><option>Percentage</option><option>Fixed amount</option><option>Input</option></select></label>
          <label className="tcd-inline-field tcd-rate-field"><small>{rule.rateType === "Percentage" ? "Rate (%)" : rule.rateType === "Input" ? "Entered per bill" : "Amount"}</small><span><input aria-label={`${rule.name} rate`} type="number" min="0" step="0.01" value={rule.rate} disabled={rule.rateType === "Input"} onChange={(event) => updateRule(rule.id, { rate: event.target.value })}/>{rule.rateType === "Percentage" && <i>%</i>}</span></label>
          <fieldset className="tcd-mode-field"><legend>Applies to</legend><div>{modeOptions.map((mode) => <label key={mode.id} className={rule.modes.includes(mode.id) ? "is-on" : ""}><input type="checkbox" checked={rule.modes.includes(mode.id)} onChange={() => toggleMode(rule, mode.id)}/><span>{mode.label}</span></label>)}</div></fieldset>
          <fieldset className="tcd-calc-spec-field" aria-required="true"><legend>Calculation specification <b>*</b><small>Required · choose one method</small></legend><div className="tcd-calc-spec-options" role="radiogroup" aria-label={`${rule.name} calculation specification`}><label className={!rule.itemWiseCalculation ? "is-selected" : ""}><input type="radio" name={`calc-spec-${rule.id}`} value="normal" required checked={!rule.itemWiseCalculation} onChange={() => updateRule(rule.id, { itemWiseCalculation: false })}/><span className="tcd-calc-spec-radio" aria-hidden="true">✓</span><strong>Calculate normally</strong><small>Bill-level · BIT 0</small></label><label className={rule.itemWiseCalculation ? "is-selected" : ""}><input type="radio" name={`calc-spec-${rule.id}`} value="item-wise" required checked={rule.itemWiseCalculation} onChange={() => updateRule(rule.id, { itemWiseCalculation: true })}/><span className="tcd-calc-spec-radio" aria-hidden="true">✓</span><strong>Calculate for item wise</strong><small>Item-by-item · BIT 1</small></label></div></fieldset>
          <div className="tcd-formula-field"><small>Formula</small><div className="tcd-formula-display">{rule.formula.map((token, tokenIndex) => <span className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} key={`${token}-${tokenIndex}`}>{formulaTokenLabel(token, rule)}</span>)}</div><button type="button" className="tcd-edit-formula" onClick={() => openRuleFormula(rule.id)}>Build formula <span>↗</span></button></div>
          <label className="tcd-order-field"><small>Order</small><select aria-label={`${rule.name} calculation order`} value={rule.order} onChange={(event) => updateRule(rule.id, { order: Number(event.target.value) })}>{[...new Set([...rules.map((_, orderIndex) => orderIndex + 1), ...rules.map((item) => item.order)])].sort((a, b) => a - b).map((orderOption) => <option key={orderOption} value={orderOption}>{orderOption}</option>)}</select></label>
        </article>)}</div>
      </section>

      <div className="tcd-flow-connector tcd-net-connector"><span>ENABLED TAXES &amp; CHARGES</span><b>↓</b><span>FINAL BILL TOTAL</span></div>
      <section className="tcd-net-section">
        <header className="tcd-net-heading"><span className="tcd-stage-number">04</span><div><span className="tcd-eyebrow">FINAL BILL CALCULATION · STEP 04</span><h2>Net Total</h2><p>Net Total name and enabled state are fixed. Edit its formula only.</p></div><strong className="tcd-stage-equation">NT · Net Total · Enabled</strong></header>
        <div className="tcd-net-formula-editor"><div><span className="tcd-formula-preview-label">SAVED FORMULA</span><div className="tcd-formula-display">{netFormula.map((token, index) => <span className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} key={`${token}-${index}`}>{formulaTokenLabel(token)}</span>)}</div></div><button type="button" className="tcd-button tcd-button-outline" onClick={openNetFormula}>Edit Net Total formula <span>↗</span></button></div>
        <div className="tcd-net-equation"><span>NET TOTAL · NT</span><b>{netFormula.length ? netFormula.map((token) => formulaTokenLabel(token)).join(" ") : "Choose formula components"}</b></div>
      </section>
      <div className="tcd-page-actions"><button className="tcd-button tcd-button-outline" type="button" onClick={() => void resetSettings()} disabled={settingsStatus !== "ready" || settingsSaving}>Reset</button><button className="tcd-button tcd-button-primary" type="button" onClick={() => void saveSettings()} disabled={settingsStatus !== "ready" || settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}</button></div>

      {(editingRule || formulaNetOpen) && <div className="tcd-formula-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeFormula(); }}><section className="tcd-formula-modal" role="dialog" aria-modal="true" aria-labelledby="tcd-formula-title">
        <header><div><span className="tcd-eyebrow">FORMULA BUILDER</span><h2 id="tcd-formula-title">{formulaTitle} formula</h2><p>Choose components and operators to build the calculation.</p></div><button type="button" aria-label="Close formula builder" onClick={closeFormula}>×</button></header>
        <div className="tcd-formula-modal-body"><div className="tcd-formula-preview-label">FORMULA ORDER</div><div className="tcd-formula-canvas">{formulaEditorTokens.length ? formulaEditorTokens.map((token, index) => <button type="button" key={`${token}-${index}`} className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} title="Remove this formula part" onClick={() => removeFormulaToken(index)}>{formulaTokenLabel(token, editingRule ?? undefined)}<i>×</i></button>) : <span className="tcd-formula-placeholder">Select a component or operator below</span>}</div>
          <div className="tcd-formula-help"><span>01</span><p>Choose the amount or prior calculation the formula uses.</p></div><div className="tcd-formula-choices">{formulaChoices.map((token) => <button type="button" key={token} onClick={() => addFormulaToken(token)}>{formulaTokenLabel(token, editingRule ?? undefined)}</button>)}</div>
          <div className="tcd-formula-help"><span>02</span><p>Join the components with a calculation operator.</p></div><div className="tcd-formula-operators">{["+", "−", "×", "÷", "(", ")"].map((token) => <button type="button" key={token} onClick={() => addFormulaToken(token)}>{token}</button>)}</div>
        </div><footer><button className="tcd-button tcd-button-outline" type="button" onClick={resetFormula}>Clear formula</button><div><button className="tcd-button tcd-button-outline" type="button" onClick={closeFormula}>Cancel</button><button className="tcd-button tcd-button-primary" type="button" onClick={closeFormula}>Done</button></div></footer>
      </section></div>}
      </div> : <div className="tcd-backward-placeholder" role="tabpanel" aria-label="Backward Calculation" />}
    </main>
  );
}

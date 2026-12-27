"use client";

import { useEffect, useState } from "react";

type Mode = "DI" | "TA" | "DL" | "PU";
type Kind = "Tax" | "Charge";
type RateType = "Percentage" | "Fixed amount" | "Input";
type Rule = { id: string; name: string; code: string; kind: Kind | ""; rateType: RateType | ""; rate: string; enabled: boolean; modes: Mode[]; formula: string[]; order: number; itemWiseCalculation: boolean };
type NetTotal = { code: string; name: string; enabled: boolean; formula: string[] };
type SettingsPayload = { rules: Rule[]; netTotal: NetTotal };

const modeOptions: { id: Mode; label: string }[] = [{ id: "DI", label: "Dining" }, { id: "TA", label: "Take away" }, { id: "DL", label: "Delivery" }, { id: "PU", label: "Pick up" }];
const formulaBaseTokens = ["Sales amount", "Gross After Discount", "Delivery amount", "Rate", "Fixed amount", "100"];
const formulaTokenLabel = (token: string, rule?: Rule) => token === "Rate" && rule ? `${rule.name.trim() || "Rule"} rate` : token;
const newRule = (order = 1): Rule => ({ id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: "", code: "", kind: "", rateType: "", rate: "", enabled: true, modes: [], formula: [], order, itemWiseCalculation: true });
const emptyNetTotal: NetTotal = { code: "", name: "", enabled: true, formula: [] };

export default function TaxChargeDiscountSetup() {
  const [settingsStatus, setSettingsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [settingsError, setSettingsError] = useState("");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [rules, setRules] = useState<Rule[]>([]);
  const [netTotal, setNetTotal] = useState<NetTotal>(emptyNetTotal);
  const [formulaRuleId, setFormulaRuleId] = useState<string | null>(null);
  const [formulaNetOpen, setFormulaNetOpen] = useState(false);
  const editingRule = rules.find((rule) => rule.id === formulaRuleId) ?? null;
  const formulaEditorTokens = editingRule?.formula ?? netTotal.formula;
  const formulaTitle = editingRule?.name ?? "Net Total";
  const fixedFormulaChoices = formulaBaseTokens.filter((token) => formulaNetOpen ? token !== "Rate" && token !== "Fixed amount" : true);
  const formulaChoices = [...new Map([...fixedFormulaChoices, ...rules.filter((rule) => rule.id !== editingRule?.id && rule.name.trim()).map((rule) => rule.name.trim())].map((token) => [token.toLocaleLowerCase(), token])).values()];

  const updateRule = (id: string, changes: Partial<Rule>) => setRules((current) => current.map((rule) => rule.id === id ? { ...rule, ...changes } : rule));
  const toggleMode = (rule: Rule, mode: Mode) => updateRule(rule.id, { modes: rule.modes.includes(mode) ? rule.modes.filter((value) => value !== mode) : [...rule.modes, mode] });
  const closeFormula = () => { setFormulaRuleId(null); setFormulaNetOpen(false); };
  const openRuleFormula = (id: string) => { setFormulaNetOpen(false); setFormulaRuleId(id); };
  const openNetFormula = () => { setFormulaRuleId(null); setFormulaNetOpen(true); };
  const addRule = () => { const nextOrder = Math.max(0, ...rules.map((rule) => rule.order)) + 1; const rule = newRule(nextOrder); setRules((current) => [...current, rule]); closeFormula(); };
  const updateFormula = (tokens: string[]) => {
    if (editingRule) updateRule(editingRule.id, { formula: tokens });
    else if (formulaNetOpen) setNetTotal((current) => ({ ...current, formula: tokens }));
  };
  const addFormulaToken = (token: string) => updateFormula([...formulaEditorTokens, token]);
  const removeFormulaToken = (index: number) => updateFormula(formulaEditorTokens.filter((_, tokenIndex) => tokenIndex !== index));
  const resetFormula = () => updateFormula([]);

  const applyPayload = (settings: SettingsPayload) => {
    setRules(settings.rules);
    setNetTotal({ ...emptyNetTotal, ...settings.netTotal, enabled: true });
  };

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      setSettingsStatus("loading"); setSettingsError("");
      try {
        const response = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
        if (!response.ok || !payload?.settings) throw new Error(payload?.error || "Could not load the saved settings.");
        if (!active) return;
        applyPayload(payload.settings);
        setSettingsStatus("ready");
      } catch (error) {
        if (!active) return;
        setSettingsError(error instanceof Error ? error.message : "Could not load the saved settings.");
        setSettingsStatus("error");
      }
    };
    void loadSettings();
    return () => { active = false; };
  }, []);

  const saveSettings = async () => {
    if (settingsStatus !== "ready" || settingsSaving) return;
    setSettingsSaving(true); setSettingsError(""); setSettingsMessage("");
    try {
      const response = await fetch("/api/billing-control/tax-charge-discount", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules, netTotal: { ...netTotal, enabled: true } }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || "Could not save settings.");
      const refreshed = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
      const refreshedPayload = await refreshed.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
      if (!refreshed.ok || !refreshedPayload?.settings) throw new Error(refreshedPayload?.error || "Settings saved, but refreshed values could not be loaded.");
      applyPayload(refreshedPayload.settings);
      setSettingsMessage("Tax, charges, and Net Total saved.");
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Could not save settings.");
    } finally { setSettingsSaving(false); }
  };

  const resetSettings = async () => {
    if (settingsStatus !== "ready" || settingsSaving) return;
    setSettingsError(""); setSettingsMessage("");
    try {
      const response = await fetch("/api/billing-control/tax-charge-discount", { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { settings?: SettingsPayload; error?: string } | null;
      if (!response.ok || !payload?.settings) throw new Error(payload?.error || "Could not reload saved settings.");
      applyPayload(payload.settings); closeFormula(); setSettingsMessage("Unsaved changes were discarded.");
    } catch (error) { setSettingsError(error instanceof Error ? error.message : "Could not reload saved settings."); }
  };

  return <main className="tcd-page">
    <div className="tcd-breadcrumb"><span>Billing Control</span><i>/</i><span>Reference</span><i>/</i><strong>Tax and Charges Setup</strong></div>
    <header className="tcd-header"><div><span className="tcd-eyebrow">BILLING CONTROL · REFERENCE</span><h1>Tax and Charges Setup</h1><p>Gross and discounts follow the standard bill flow. Configure post-discount taxes, charges, and the final bill total here.</p></div><button className="tcd-button tcd-button-primary" type="button" onClick={addRule}>＋ Add tax / charge</button></header>
    {settingsStatus === "loading" && <div className="tcd-settings-notice" role="status">Loading saved settings…</div>}
    {settingsError && <div className="tcd-settings-notice is-error" role="alert">{settingsError}</div>}
    {settingsMessage && <div className="tcd-settings-notice is-success" role="status">{settingsMessage}</div>}
    <div className="tcd-forward-calculation">
      <section className="tcd-rule-section">
        <div className="tcd-section-title"><div><span className="tcd-eyebrow">TAXES &amp; CHARGES</span><h2>Taxes and charges</h2><p>Set each definition, applicable order modes, and its formula.</p></div></div>
        <div className="tcd-rule-list">{rules.map((rule, index) => <article className={`tcd-rule-card ${!rule.enabled ? "is-disabled" : ""}`} key={rule.id}>
          <div className="tcd-rule-number">{String(index + 1).padStart(2, "0")}</div>
          <label className="tcd-enabled-check" title={rule.enabled ? "Enabled" : "Disabled"}><input type="checkbox" checked={rule.enabled} onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}/><span className="tcd-check-box">✓</span></label>
          <label className="tcd-inline-field tcd-name-field"><small>Name</small><input aria-label={`${rule.name} name`} value={rule.name} onChange={(event) => updateRule(rule.id, { name: event.target.value })}/></label>
          <label className="tcd-inline-field tcd-code-field"><small>Code</small><input aria-label={`${rule.name} code`} value={rule.code} onChange={(event) => updateRule(rule.id, { code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })}/></label>
          <label className="tcd-inline-field tcd-kind-field"><small>Type</small><select aria-label={`${rule.name || "Tax or charge"} type`} value={rule.kind} onChange={(event) => updateRule(rule.id, { kind: event.target.value as Kind | "" })}><option value="">Select type</option><option value="Tax">Tax</option><option value="Charge">Charge</option></select></label>
          <label className="tcd-inline-field tcd-rate-type"><small>Rate type</small><select aria-label={`${rule.name || "Tax or charge"} rate type`} value={rule.rateType} onChange={(event) => updateRule(rule.id, { rateType: event.target.value as RateType | "" })}><option value="">Select rate type</option><option value="Percentage">Percentage</option><option value="Fixed amount">Fixed amount</option><option value="Input">Input</option></select></label>
          <label className="tcd-inline-field tcd-rate-field"><small>{rule.rateType === "Percentage" ? "Rate (%)" : rule.rateType === "Input" ? "Entered per bill" : "Amount"}</small><span><input aria-label={`${rule.name} rate`} type="number" min="0" step="0.01" value={rule.rate} disabled={rule.rateType === "Input"} onChange={(event) => updateRule(rule.id, { rate: event.target.value })}/>{rule.rateType === "Percentage" && <i>%</i>}</span></label>
          <fieldset className="tcd-mode-field"><legend>Applies to</legend><div>{modeOptions.map((mode) => <label key={mode.id} className={rule.modes.includes(mode.id) ? "is-on" : ""}><input type="checkbox" checked={rule.modes.includes(mode.id)} onChange={() => toggleMode(rule, mode.id)}/><span>{mode.label}</span></label>)}</div></fieldset>
          <fieldset className="tcd-calc-spec-field" aria-required="true"><legend>Calculation specification <b>*</b><small>Required · choose one method</small></legend><div className="tcd-calc-spec-options" role="radiogroup" aria-label={`${rule.name} calculation specification`}><label className={!rule.itemWiseCalculation ? "is-selected" : ""}><input type="radio" name={`calc-spec-${rule.id}`} value="normal" required checked={!rule.itemWiseCalculation} onChange={() => updateRule(rule.id, { itemWiseCalculation: false })}/><span className="tcd-calc-spec-radio" aria-hidden="true">✓</span><strong>Calculate normally</strong><small>Bill-level · BIT 0</small></label><label className={rule.itemWiseCalculation ? "is-selected" : ""}><input type="radio" name={`calc-spec-${rule.id}`} value="item-wise" required checked={rule.itemWiseCalculation} onChange={() => updateRule(rule.id, { itemWiseCalculation: true })}/><span className="tcd-calc-spec-radio" aria-hidden="true">✓</span><strong>Calculate for item wise</strong><small>Item-by-item · BIT 1</small></label></div></fieldset>
          <div className="tcd-formula-field"><small>Formula</small><div className="tcd-formula-display">{rule.formula.map((token, tokenIndex) => <span className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} key={`${token}-${tokenIndex}`}>{formulaTokenLabel(token, rule)}</span>)}</div><button type="button" className="tcd-edit-formula" onClick={() => openRuleFormula(rule.id)}>Build formula <span>↗</span></button></div>
          <label className="tcd-order-field"><small>Order</small><select aria-label={`${rule.name} calculation order`} value={rule.order} onChange={(event) => updateRule(rule.id, { order: Number(event.target.value) })}>{[...new Set([...rules.map((_, orderIndex) => orderIndex + 1), ...rules.map((item) => item.order)])].sort((a, b) => a - b).map((orderOption) => <option key={orderOption} value={orderOption}>{orderOption}</option>)}</select></label>
        </article>)}</div>
      </section>

      <div className="tcd-flow-connector tcd-net-connector"><span>ENABLED TAXES &amp; CHARGES</span><b>↓</b><span>FINAL BILL TOTAL</span></div>
      <section className="tcd-net-section">
        <header className="tcd-net-heading"><span className="tcd-stage-number">01</span><div><span className="tcd-eyebrow">FINAL BILL CALCULATION</span><h2>Net Total</h2><p>Set its name and code, then build the formula. Net Total stays enabled.</p></div></header>
        <div className="tcd-net-fields"><label><small>Name</small><input maxLength={100} value={netTotal.name} onChange={(event) => setNetTotal((current) => ({ ...current, name: event.target.value }))}/></label><label><small>Code</small><input maxLength={30} value={netTotal.code} onChange={(event) => setNetTotal((current) => ({ ...current, code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))}/></label><span className="tcd-net-enabled">✓ Enabled</span></div>
        <div className="tcd-net-formula-editor"><div><span className="tcd-formula-preview-label">SAVED FORMULA</span><div className="tcd-formula-display">{netTotal.formula.map((token, index) => <span className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} key={`${token}-${index}`}>{formulaTokenLabel(token)}</span>)}</div></div><button type="button" className="tcd-button tcd-button-outline" onClick={openNetFormula}>Edit Net Total formula <span>↗</span></button></div>
        
      </section>
      <div className="tcd-page-actions"><button className="tcd-button tcd-button-outline" type="button" onClick={() => void resetSettings()} disabled={settingsStatus !== "ready" || settingsSaving}>Reset</button><button className="tcd-button tcd-button-primary" type="button" onClick={() => void saveSettings()} disabled={settingsStatus !== "ready" || settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}</button></div>

      {(editingRule || formulaNetOpen) && <div className="tcd-formula-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeFormula(); }}><section className="tcd-formula-modal" role="dialog" aria-modal="true" aria-labelledby="tcd-formula-title">
        <header><div><span className="tcd-eyebrow">FORMULA BUILDER</span><h2 id="tcd-formula-title">{formulaTitle} formula</h2><p>Choose components and operators to build the calculation.</p></div><button type="button" aria-label="Close formula builder" onClick={closeFormula}>×</button></header>
        <div className="tcd-formula-modal-body"><div className="tcd-formula-preview-label">FORMULA ORDER</div><div className="tcd-formula-canvas">{formulaEditorTokens.length ? formulaEditorTokens.map((token, index) => <button type="button" key={`${token}-${index}`} className={"+-−×÷()".includes(token) ? "is-operator" : "is-operand"} title="Remove this formula part" onClick={() => removeFormulaToken(index)}>{formulaTokenLabel(token, editingRule ?? undefined)}<i>×</i></button>) : <span className="tcd-formula-placeholder">Select a component or operator below</span>}</div>
          <div className="tcd-formula-help"><span>01</span><p>Choose an amount or prior calculation used by the formula.</p></div><div className="tcd-formula-choices">{formulaChoices.map((token) => <button type="button" key={token} onClick={() => addFormulaToken(token)}>{formulaTokenLabel(token, editingRule ?? undefined)}</button>)}</div>
          <div className="tcd-formula-help"><span>02</span><p>Join the components with a calculation operator.</p></div><div className="tcd-formula-operators">{["+", "−", "×", "÷", "(", ")"].map((token) => <button type="button" key={token} onClick={() => addFormulaToken(token)}>{token}</button>)}</div>
        </div><footer><button className="tcd-button tcd-button-outline" type="button" onClick={resetFormula}>Clear formula</button><div><button className="tcd-button tcd-button-outline" type="button" onClick={closeFormula}>Cancel</button><button className="tcd-button tcd-button-primary" type="button" onClick={closeFormula}>Done</button></div></footer>
      </section></div>}
    </div>
  </main>;
}

// Run from the folder that holds pos-payment.css and PosWorkspace.tsx:  node fix-payment-layout.mjs
// Or pass the two paths:  node fix-payment-layout.mjs <css> <tsx>
import fs from "node:fs";
const [cssPath = "pos-payment.css", tsxPath = "PosWorkspace.tsx"] = process.argv.slice(2);
const MARK = "/* ===== PAYMENT LAYOUT v2 (container based) ===== */";
const LAYOUT = String.raw`
.pos-payment-pane { container: pay / inline-size; position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; background: #F2EDE7; color: #3F2A18; }
.pos-payment-pane, .pos-payment-pane * { box-sizing: border-box; font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif !important; }
.P button { min-height: 52px; border: 2px solid #E3D3C0; border-radius: 12px; background: #fff; color: #3F2A18; font-size: 17px; font-weight: 700; cursor: pointer; touch-action: manipulation; }
.P button:disabled { opacity: .5; cursor: not-allowed; }
.P input { min-width: 0; border: 2px solid #E3D3C0; border-radius: 12px; background: #fff; color: #3F2A18; font-size: 17px; padding: 0 12px; }
.P h2 { margin: 0; font-size: 26px; white-space: nowrap; }
.P p { margin: 0; }
.P .pos-payment-header { display: grid; grid-template-columns: minmax(0,1fr) auto; grid-template-areas: "title actions" "nav nav"; gap: 8px 12px; align-items: center; flex: none; padding: 10px 14px; background: #FFFDFB; }
.P .pos-payment-heading-copy { grid-area: title; min-width: 0; }
.P .pos-payment-heading-title-row { display: flex; align-items: center; gap: 10px; }
.P .pos-payment-heading-copy p { font-size: 16px; color: #6F5A45; }
.P .pos-payment-service-type { padding: 4px 10px; border: 1px solid #D2B48E; border-radius: 99px; background: #F5EBDD; font-size: 13px; font-weight: 700; }
.P .pos-payment-head-actions { grid-area: actions; display: flex; align-items: center; gap: 8px; }
.P .pos-payment-due-chip { display: none; }
.P .pos-payment-table-identifier { display: flex; align-items: baseline; gap: 6px; padding: 0 12px; white-space: nowrap; }
.P .pos-payment-table-identifier span { font-size: 13px; color: #6F5A45; }
.P .pos-payment-table-identifier strong { font-size: 24px; }
.P .pos-fs-button { width: 52px; height: 52px; background: #5A3B25; border-color: #5A3B25; color: #fff; }
.P .pos-payment-close { display: none; width: 52px; place-items: center; }
.P .pos-payment-order-nav { grid-area: nav; display: grid; grid-template-columns: 44px minmax(0,1fr) 44px; gap: 8px; align-items: center; min-width: 0; }
.P .pos-payment-order-nav-track { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; touch-action: pan-x; }
.P .pos-payment-order-card { flex: 0 0 auto; min-width: 84px; padding: 0 14px; }
.P .pos-payment-order-card.is-active { background: #5A3B25; border-color: #5A3B25; color: #fff; }
.P .pos-payment-order-nav-arrow { padding: 0; font-size: 24px; }
.P .pos-payment-tabs { display: none; }
.P .pos-payment-scroll { position: relative; flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.25fr); grid-template-rows: auto auto; grid-template-areas: "items entry" "summary entry"; align-content: start; align-items: start; gap: 12px; padding: 12px; overflow: auto; }
.P .pos-payment-main-grid { display: contents; }
.P .pos-payment-item-card, .P .pos-payment-summary-card, .P .pos-payment-entry-card { display: flex; flex-direction: column; min-width: 0; padding: 16px; border-radius: 16px; background: #fff; }
.P .pos-payment-scroll > section > *, .P .pos-payment-main-grid > section > * { flex: none; }
.P .pos-payment-item-card { grid-area: items; }
.P .pos-payment-summary-card { grid-area: summary; gap: 10px; }
.P .pos-payment-entry-card { grid-area: entry; gap: 10px; }
.P .pos-payment-section-heading { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding-bottom: 8px; }
.P .pos-payment-section-heading > div:first-child { display: flex; flex-direction: column; min-width: 0; }
.P .pos-payment-section-heading strong { font-size: 21px; }
.P .pos-payment-section-heading small { font-size: 15px; color: #6F5A45; }
.P .pos-payment-item-card .pos-payment-section-heading small, .P .pos-payment-summary-card .pos-payment-section-heading small, .P .pos-payment-item-heading-actions > b, .P .pos-payment-currency { display: none; }
.P .pos-payment-items-open { padding: 0 16px; white-space: nowrap; }
.P .pos-payment-cost-warning { margin-bottom: 8px; padding: 8px 10px; border-radius: 10px; background: #FFF4F0; color: #8D4134; }
.P .pos-payment-cost-missing { color: #A54135; font-weight: 700; }
.P .pos-payment-item-table { display: block; width: 100%; font-size: 16px; }
.P .pos-payment-item-table thead { display: none; }
.P .pos-payment-item-table tbody, .P .pos-payment-item-table tfoot { display: block; }
.P .pos-payment-item-table tbody tr { display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 4px 6px; align-items: center; margin-bottom: 8px; padding: 12px; border: 2px solid #EEE3D6; border-radius: 12px; }
.P .pos-payment-item-table td { display: block; padding: 0; color: #6F5A45; }
.P .pos-payment-item-table tbody td:nth-child(1) { grid-area: 1 / 1 / 2 / 3; font-size: 19px; font-weight: 700; color: #3F2A18; }
.P .pos-payment-item-table tbody td:nth-child(4) { grid-area: 1 / 3; justify-self: end; font-size: 19px; font-weight: 700; color: #3F2A18; white-space: nowrap; }
.P .pos-payment-item-table tbody td:nth-child(2) { grid-area: 2 / 1; }
.P .pos-payment-item-table tbody td:nth-child(3) { grid-area: 2 / 2; }
.P .pos-payment-item-table tbody td:nth-child(3)::before { content: "× "; }
.P .pos-payment-item-table tbody td:nth-child(5) { grid-area: 3 / 1 / 4 / 4; display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.P .pos-payment-item-table tbody td.is-none { display: none; }
.P .pos-payment-item-discount-edit { min-height: 48px; padding: 0 12px; }
.P .pos-payment-item-table tfoot { padding: 10px 12px; border-radius: 12px; background: #F8F3ED; }
.P .pos-payment-item-table tfoot tr { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; }
.P .pos-payment-item-table tfoot td { color: #3F2A18; font-size: 20px; font-weight: 700; }
.P .pos-payment-item-table tfoot tr + tr td { font-size: 16px; font-weight: 400; }
.P .pos-payment-billtypes, .P .pos-payment-credit-toggle, .P .pos-payment-guest-type > div { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.P .pos-payment-billtypes { grid-template-columns: repeat(3,minmax(0,1fr)); }
.P .pos-payment-billtypes::before, .P .pos-payment-credit-toggle::before { grid-column: 1 / -1; font-size: 15px; color: #6F5A45; }
.P .pos-payment-billtypes::before { content: "Bill type"; }
.P .pos-payment-credit-toggle::before { content: "Customer"; }
.P .pos-payment-billtypes button > span { display: none; }
.P .pos-payment-billtypes button, .P .pos-payment-credit-toggle button, .P .pos-payment-guest-type button { min-height: 58px; padding: 0 4px; overflow-wrap: anywhere; }
.P .pos-payment-summary-card button.is-active, .P .pos-payment-method-row.is-active .pos-payment-method-name { background: #F6E8D8; border-color: #8A5A35; }
.P .pos-payment-guest-type > span { display: block; margin-bottom: 6px; font-size: 15px; color: #6F5A45; }
.P .pos-payment-credit-values, .P .pos-payment-collapsed-summary, .P .pos-payment-breakdown-details { display: flex; flex-direction: column; gap: 8px; }
.P .pos-payment-credit-values span, .P .pos-payment-collapsed-summary > div, .P .pos-payment-breakdown-totals > div, .P .pos-payment-customer-discount, .P .pos-payment-discount { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.P .pos-payment-collapsed-summary { padding-top: 8px; border-top: 1px solid #E6DBCE; }
.P .pos-payment-collapsed-summary small, .P .pos-payment-collapsed-summary strong { font-size: 17px; }
.P .pos-payment-breakdown-toggle > span > span { display: none; }
.P .pos-payment-breakdown-toggle > small { display: none; }
.P .pos-payment-summary-discount { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.P .pos-payment-summary-discount > strong { grid-column: 1 / -1; }
.P .pos-payment-summary-discount input, .P .pos-payment-discount input { width: 100%; max-width: 140px; height: 48px; text-align: right; }
.P .pos-payment-breakdown-totals { display: block; margin: 0; }
.P .pos-payment-breakdown-totals > div { padding: 4px 0; border-bottom: 1px solid #F0E8DE; }
.P .pos-payment-breakdown-totals dd { margin: 0; font-weight: 700; white-space: nowrap; }
.P .pos-payment-balance-hero { order: -1; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; padding: 14px 18px; border-radius: 14px; background: #5A3B25; color: #fff; }
.P .pos-payment-balance-hero.is-paid, .P .pos-payment-balance-hero.is-change { background: #2F6B3C; }
.P .pos-payment-balance-main { display: flex; flex-direction: column; font-size: 17px; }
.P .pos-payment-balance-main > strong { font-size: clamp(30px, 7cqi, 46px); white-space: nowrap; }
.P .pos-payment-balance-side > div { display: flex; justify-content: space-between; gap: 14px; font-size: 17px; }
.P .pos-payment-tender-label, .P .pos-payment-table-head { display: none; }
.P .pos-payment-method-list { display: flex; flex-direction: column; gap: 8px; }
.P .pos-payment-method-row { display: grid; grid-template-columns: minmax(0,1.1fr) minmax(0,1.1fr) minmax(0,.9fr) 52px; gap: 8px; }
.P .pos-payment-method-row > * { min-height: 58px; }
.P .pos-payment-method-name { overflow-wrap: anywhere; padding: 0 8px; }
.P .pos-payment-method-name > span { display: none; }
.P .pos-payment-amount-field { display: flex; align-items: center; gap: 6px; padding: 0 10px; border: 2px solid #E3D3C0; border-radius: 12px; }
.P .pos-payment-amount-field input { flex: 1; width: 0; padding: 0; border: 0; text-align: right; font-size: 24px; font-weight: 700; background: transparent; }
.P .pos-payment-method-remove { padding: 0; color: #A23B2D; font-size: 26px; }
.P .pos-payment-available-heading { margin-bottom: 6px; color: #6F5A45; font-size: 15px; }
.P .pos-payment-available-heading small { display: none; }
.P .pos-payment-mode-strip { display: flex; flex-wrap: wrap; gap: 8px; }
.P .pos-payment-mode-strip button { padding: 0 14px; }
.P .pos-payment-mode-strip button > span { margin-right: 4px; }
.P .pos-payment-entry-actions { position: sticky; bottom: -16px; display: grid; grid-template-columns: 1fr 1fr 1.6fr; gap: 8px; margin: 0 -16px -16px; padding: 10px 16px 16px; border-radius: 0 0 16px 16px; background: #fff; }
.P .pos-payment-entry-actions button.is-primary { background: #5A3B25; border-color: #5A3B25; color: #fff; font-size: 19px; }
.P .pos-payment-actions { display: flex; flex: none; align-items: center; gap: 10px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px)); background: #FFFDFB; }
.P .pos-payment-settlement-status { order: 0; margin-right: auto; font-size: 17px; color: #6F5A45; }
.P .pos-payment-actions button { display: flex; flex: 0 0 170px; justify-content: center; align-items: center; gap: 8px; min-height: 60px; font-size: 20px; }
.P .pos-payment-actions button.is-cancel { order: 1; color: #A23B2D; border-color: #E6BDB5; }
.P .pos-payment-actions button.is-slip { order: 2; color: #1F5566; border-color: #A9CBD5; }
.P .pos-payment-actions button.is-settle { order: 3; flex-basis: 260px; color: #fff; background: #2F6B3C; border-color: #2F6B3C; }
.P .pos-payment-empty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; }
.P .pos-payment-column-grip { display: none; }
@container pay (min-width: 1100px) {
  .P .pos-payment-header { grid-template-columns: auto minmax(0,1fr) auto; grid-template-areas: "title nav actions"; }
  .P .pos-payment-scroll { grid-template-columns: minmax(0,1fr) minmax(0,1fr) minmax(0,1.45fr); grid-template-rows: minmax(0,1fr); grid-template-areas: "items summary entry"; align-content: stretch; align-items: stretch; overflow: hidden; }
  .P .pos-payment-item-card, .P .pos-payment-summary-card, .P .pos-payment-entry-card { height: 100%; min-height: 0; overflow: auto; }
  .P .pos-payment-collapsed-summary { margin-top: auto; }
}
@container pay (min-width: 1200px) {
  .P .pos-payment-column-grip { display: grid; place-items: center; position: absolute; top: 50%; z-index: 5; width: 24px; height: 48px; transform: translate(-50%,-50%); border: 1px solid #D9C5AA; border-radius: 10px; background: #fff; cursor: col-resize; touch-action: none; }
}
@container pay (max-width: 1199px) {
  .P .pos-payment-scroll[style] { grid-template-columns: minmax(0,1fr) minmax(0,1.25fr) !important; }
}
@container pay (min-width: 1100px) and (max-width: 1199px) {
  .P .pos-payment-scroll[style] { grid-template-columns: minmax(0,1fr) minmax(0,1fr) minmax(0,1.45fr) !important; }
}
@container pay (min-width: 700px) and (max-width: 1099px) {
  .P .pos-payment-item-table-wrap { max-height: 360px; overflow: auto; }
}
@container pay (max-width: 699px) {
  .P h2 { font-size: 20px; }
  .P .pos-payment-header { padding: 8px 10px; }
  .P .pos-payment-heading-copy p, .P .pos-payment-service-type, .P .pos-payment-table-identifier, .P .pos-fs-button { display: none; }
  .P .pos-payment-close { display: grid; }
  .P .pos-payment-tabs { display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; flex: none; padding: 8px 10px 0; }
  .P .pos-payment-tabs button.is-active { background: #5A3B25; border-color: #5A3B25; color: #fff; }
  .P .pos-payment-scroll, .P .pos-payment-scroll[style] { display: block; padding: 8px 10px; }
  .P .pos-payment-item-card, .P .pos-payment-summary-card, .P .pos-payment-entry-card { display: none; }
  .P .pos-payment-scroll[data-tab="items"] .pos-payment-item-card, .P .pos-payment-scroll[data-tab="bill"] .pos-payment-summary-card, .P .pos-payment-scroll[data-tab="pay"] .pos-payment-entry-card { display: flex; }
  .P .pos-payment-method-row { grid-template-columns: minmax(0,1fr) minmax(0,1.3fr) 48px; }
  .P .pos-payment-method-row input.pos-payment-remark-input { grid-row: 2; grid-column: 1 / -1; min-height: 48px; }
  .P .pos-payment-method-remove { grid-row: 1; grid-column: 3; }
  .P .pos-payment-entry-actions { bottom: -8px; }
  .P .pos-payment-settlement-status { display: none; }
  .P .pos-payment-actions { gap: 6px; padding: 8px; }
  .P .pos-payment-actions button, .P .pos-payment-actions button.is-settle { flex: 1 1 0; min-width: 0; padding: 0 4px; font-size: 17px; }
  .P .pos-payment-actions button > span:first-child { display: none; }
}
`;

let css = fs.readFileSync(cssPath, "utf8");
let tsx = fs.readFileSync(tsxPath, "utf8");
if (css.includes(MARK) || tsx.includes("pos-payment-tabs")) { console.log("Already applied. Nothing changed."); process.exit(0); }

const eol = tsx.includes("\r\n") ? "\r\n" : "\n";
const swap = (from, to) => {
  if (tsx.split(from).length !== 2) { console.error("Stopped, nothing changed. Expected exactly one: " + from); process.exit(1); }
  tsx = tsx.replace(from, () => to);
};
const state = "const [paymentItemsModalOpen, setPaymentItemsModalOpen] = useState(false);";
swap(state, state + eol + '  const [paymentTab, setPaymentTab] = useState<"items" | "bill" | "pay">("pay");');
swap('<div className="pos-payment-scroll">', [
  '<div className="pos-payment-tabs" role="tablist" aria-label="Payment sections">',
  '                  {([["items", "Items"], ["bill", "Bill"], ["pay", "Payment"]] as const).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={paymentTab === key} className={paymentTab === key ? "is-active" : ""} onClick={() => setPaymentTab(key)}>{label}</button>)}',
  '                </div>',
  '                <div className="pos-payment-scroll" data-tab={paymentTab}>',
].join(eol));
tsx = tsx.replace("<small>Tap a method to pay the balance</small>", "<small>Select a method, then enter the amount</small>");

// Remove the old rules that style the inside of the payment pane.
const OLD = /\.pos-payment-(pane|header|heading|head-actions|due-chip|close|scroll|item-card|entry-card|summary-card|section-heading|currency|item-table|item-discount(?!-edit)|item-heading|items-open|main-grid|balance|tender-label|method|table-head|amount|remark|available|mode-strip|no-modes|entry-actions|billtypes|credit-toggle|credit-values|guest-type|collapsed-summary|breakdown|summary-discount|discount|totals|total-box|pinned|customer-discount|actions|settlement-status|empty|order-nav|order-card|service-type|table-identifier|column-grip|cost-|tax-inline)/;
const keep = (s) => !OLD.test(s) || (s.includes(".pos-orders-payment-layout") && /\.pos-payment-pane$/.test(s));
const splitSelectors = (s) => { const out = []; let depth = 0, cur = ""; for (const c of s) { if (c === "(") depth++; if (c === ")") depth--; if (c === "," && !depth) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out.map((x) => x.trim()).filter(Boolean); };
const clean = (src) => {
  let out = "", i = 0;
  while (i < src.length) {
    if (/\s/.test(src[i])) { out += src[i++]; continue; }
    if (src.startsWith("/*", i)) { const end = src.indexOf("*/", i + 2) + 2; out += src.slice(i, end); i = end; continue; }
    const open = src.indexOf("{", i), semi = src.indexOf(";", i);
    if (open < 0) { out += src.slice(i); break; }
    if (src[i] === "@" && semi >= 0 && semi < open) { out += src.slice(i, semi + 1); i = semi + 1; continue; }
    let depth = 1, j = open + 1;
    for (; depth && j < src.length; j++) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; }
    const head = src.slice(i, open).trim(), body = src.slice(open + 1, j - 1);
    if (/^@(media|supports|container)/.test(head)) { const inner = clean(body); if (inner.replace(/\/\*[\s\S]*?\*\//g, "").trim()) out += head + " {" + inner + "}"; }
    else if (head.startsWith("@")) out += src.slice(i, j);
    else { const kept = splitSelectors(head).filter(keep); if (kept.length) out += kept.join(", ") + " {" + body + "}"; }
    i = j;
  }
  return out;
};
fs.writeFileSync(cssPath + ".bak", css);
fs.writeFileSync(tsxPath + ".bak", fs.readFileSync(tsxPath));
fs.writeFileSync(cssPath, clean(css).trimEnd() + "\n\n" + MARK + "\n" + LAYOUT.replace(/\.P /g, ".pos-payment-pane.pos-payment-pane ") + "@media print { .pos-payment-pane { display: none; } }\n");
fs.writeFileSync(tsxPath, tsx);
console.log("Done. Backups: " + cssPath + ".bak and " + tsxPath + ".bak");

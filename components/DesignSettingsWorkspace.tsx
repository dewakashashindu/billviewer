"use client";

import { useState, type ChangeEvent } from "react";
import styles from "./DesignSettingsWorkspace.module.css";

type DesignSection = "theme-colors" | "fonts-text" | "dining-table-colors" | "pos-header" | "receipt-kot-print" | "other-documents";
type ApplyScope = "entire" | "registration" | "orders-payment";
type TableStatus = "available" | "occupied" | "reserved";

const sectionInfo: Record<DesignSection, { title: string; subtitle: string }> = {
  "theme-colors": { title: "Theme & colors", subtitle: "Choose a visual theme and adjust the colors used across the POS." },
  "fonts-text": { title: "Fonts & text", subtitle: "Set the font family and text scale for POS screens and printed documents." },
  "dining-table-colors": { title: "Dining table colors", subtitle: "Choose the colors used for table status across Dining and floor-plan views." },
  "pos-header": { title: "POS header", subtitle: "Arrange the restaurant name, logo, branch details, and header actions." },
  "receipt-kot-print": { title: "Receipt & KOT print", subtitle: "Set paper size and the information shown on customer receipts and kitchen tickets." },
  "other-documents": { title: "Other documents", subtitle: "Control the appearance of invoices, slips, and other POS documents." },
};

const themes = [
  { name: "Current brown", primary: "#684830", accent: "#B8946D", surface: "#FFFFFF" },
  { name: "Cocoa", primary: "#523B2E", accent: "#A98262", surface: "#F8F2EC" },
  { name: "Caramel", primary: "#765235", accent: "#C7985F", surface: "#FFFCF7" },
  { name: "Espresso", primary: "#493629", accent: "#9D8065", surface: "#F5F1EC" },
] as const;

const scopeOptions: Array<{ value: ApplyScope; title: string; detail: string }> = [
  { value: "entire", title: "Entire POS system", detail: "Use the design across all POS screens." },
  { value: "registration", title: "Registration only", detail: "Apply the design to Registration and menu screens." },
  { value: "orders-payment", title: "Orders & payment only", detail: "Apply the design to Orders and payment screens." },
];

const initialTableColors: Record<TableStatus, string> = { available: "#4B8064", occupied: "#A94F4B", reserved: "#C58B3D" };

export default function DesignSettingsWorkspace({ activeSection }: { activeSection: DesignSection }) {
  const [applyScope, setApplyScope] = useState<ApplyScope>("entire");
  const [selectedTheme, setSelectedTheme] = useState<string>(themes[0].name);
  const [primaryColor, setPrimaryColor] = useState<string>(themes[0].primary);
  const [accentColor, setAccentColor] = useState<string>(themes[0].accent);
  const [panelColor, setPanelColor] = useState<string>(themes[0].surface);
  const [fontFamily, setFontFamily] = useState("Inter");
  const [textScale, setTextScale] = useState("Normal");
  const [headingWeight, setHeadingWeight] = useState("Bold");
  const [tableColors, setTableColors] = useState(initialTableColors);
  const [restaurantName, setRestaurantName] = useState("Mila Mirissa");
  const [headerSubtitle, setHeaderSubtitle] = useState("Point of Sale");
  const [branchLabel, setBranchLabel] = useState("Counter");
  const [showRestaurant, setShowRestaurant] = useState(true);
  const [showBranch, setShowBranch] = useState(true);
  const [showUserLocation, setShowUserLocation] = useState(true);
  const [compactHeader, setCompactHeader] = useState(false);
  const [logoData, setLogoData] = useState("");
  const [documentType, setDocumentType] = useState("Customer receipt");
  const [paperSize, setPaperSize] = useState("80mm thermal");
  const [printDensity, setPrintDensity] = useState("Normal");
  const [receiptFields, setReceiptFields] = useState({ logo: true, table: true, tax: true, itemCode: false, thanks: true, guests: false });
  const [otherDocument, setOtherDocument] = useState("Customer slip");
  const [otherPaperSize, setOtherPaperSize] = useState("A4");
  const [otherTemplate, setOtherTemplate] = useState("Current brown");
  const [otherFields, setOtherFields] = useState({ logo: true, address: true, tax: true, signature: false });
  const activeInfo = sectionInfo[activeSection] ?? sectionInfo["theme-colors"];
  const scopeTitle = scopeOptions.find((option) => option.value === applyScope)?.title ?? scopeOptions[0].title;
  const scaleFactor = textScale === "Compact" ? 0.9 : textScale === "Large" ? 1.12 : textScale === "Extra large" ? 1.24 : 1;

  const chooseTheme = (theme: typeof themes[number]) => {
    setSelectedTheme(theme.name);
    setPrimaryColor(theme.primary);
    setAccentColor(theme.accent);
    setPanelColor(theme.surface);
  };
  const chooseColor = (key: "primary" | "accent" | "surface", value: string) => {
    setSelectedTheme("Custom palette");
    if (key === "primary") setPrimaryColor(value);
    else if (key === "accent") setAccentColor(value);
    else setPanelColor(value);
  };
  const updateReceiptField = (key: keyof typeof receiptFields, checked: boolean) => setReceiptFields((current) => ({ ...current, [key]: checked }));
  const updateOtherField = (key: keyof typeof otherFields, checked: boolean) => setOtherFields((current) => ({ ...current, [key]: checked }));
  const updateTableColor = (key: TableStatus, value: string) => setTableColors((current) => ({ ...current, [key]: value }));
  const handleLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoData(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <div className={styles.breadcrumb}>System Settings <span>›</span> Design Settings</div>
          <h1>Design Settings</h1>
          <p>Customize the look of the POS and its printed documents.</p>
        </div>
      </header>

      <section className={styles.scopeCard} aria-labelledby="design-scope-title">
        <div className={styles.scopeHeading}>
          <span className={styles.scopeIcon}>◎</span>
          <div><h2 id="design-scope-title">Apply design to</h2><p>Choose which part of the POS this design will cover.</p></div>
        </div>
        <div className={styles.scopeOptions} role="radiogroup" aria-label="Apply design to">
          {scopeOptions.map((option) => (
            <button key={option.value} type="button" role="radio" aria-checked={applyScope === option.value} className={`${styles.scopeOption} ${applyScope === option.value ? styles.scopeSelected : ""}`} onClick={() => setApplyScope(option.value)}>
              <span className={styles.radioDot} /><span><strong>{option.title}</strong><small>{option.detail}</small></span>
            </button>
          ))}
        </div>
      </section>

      <div className={styles.contentGrid}>
        <main className={styles.editor}>
          <header className={styles.editorHeader}>
            <div><span className={styles.kicker}>DESIGN EDITOR</span><h2>{activeInfo.title}</h2><p>{activeInfo.subtitle}</p></div>
            <span className={styles.brownPill}>Preview theme · {selectedTheme}</span>
          </header>

          {activeSection === "theme-colors" && <>
            <section className={styles.block}>
              <div className={styles.blockTitle}><strong>Theme presets</strong><small>Choose a starting palette</small></div>
              <div className={styles.themeGrid}>
                {themes.map((theme) => <button key={theme.name} type="button" onClick={() => chooseTheme(theme)} className={`${styles.themeTile} ${selectedTheme === theme.name ? styles.themeTileSelected : ""}`} aria-pressed={selectedTheme === theme.name}>
                  <span className={styles.themeSwatches}><i style={{ background: theme.primary }} /><i style={{ background: theme.accent }} /><i style={{ background: theme.surface }} /></span>
                  <strong>{theme.name}</strong><small>{selectedTheme === theme.name ? "Selected" : "Preview preset"}</small>
                </button>)}
              </div>
            </section>
            <section className={styles.block}>
              <div className={styles.blockTitle}><strong>Brand colors</strong><small>Changes show in the preview</small></div>
              <div className={styles.colorGrid}>
                <label><span>Primary / buttons</span><input type="color" value={primaryColor} onChange={(event) => chooseColor("primary", event.target.value)} /></label>
                <label><span>Accent / highlight</span><input type="color" value={accentColor} onChange={(event) => chooseColor("accent", event.target.value)} /></label>
                <label><span>Panel surface</span><input type="color" value={panelColor} onChange={(event) => chooseColor("surface", event.target.value)} /></label>
              </div>
            </section>
          </>}

          {activeSection === "fonts-text" && <section className={styles.block}>
            <div className={styles.blockTitle}><strong>Typography</strong><small>Screen and print text</small></div>
            <div className={styles.formGrid}>
              <label>Font family<select value={fontFamily} onChange={(event) => setFontFamily(event.target.value)}><option>Inter</option><option>Arial</option><option>Segoe UI</option><option>Georgia</option><option>Trebuchet MS</option></select></label>
              <label>Text scale<select value={textScale} onChange={(event) => setTextScale(event.target.value)}><option>Compact</option><option>Normal</option><option>Large</option><option>Extra large</option></select></label>
              <label>Heading weight<select value={headingWeight} onChange={(event) => setHeadingWeight(event.target.value)}><option>Medium</option><option>Bold</option><option>Extra bold</option></select></label>
            </div>
            <div className={styles.typeSample} style={{ fontFamily, fontSize: `${scaleFactor}em`, background: panelColor }}><span>LIVE TEXT PREVIEW</span><strong style={{ fontWeight: headingWeight === "Medium" ? 500 : headingWeight === "Extra bold" ? 800 : 700 }}>Menu Items · New Order</strong><p>Sample text reflects your font and size choices.</p><small>Category label · Rs. 2,850.00</small></div>
          </section>}

          {activeSection === "dining-table-colors" && <section className={styles.block}>
            <div className={styles.blockTitle}><strong>Dining table statuses</strong><small>Change a color to preview it live</small></div>
            <div className={styles.statusGrid}>
              {(["available", "occupied", "reserved"] as TableStatus[]).map((status) => <label className={styles.statusRow} key={status}>
                <span className={styles.statusDot} style={{ background: tableColors[status] }} />
                <span><strong>{status[0].toUpperCase() + status.slice(1)}</strong><small>{status === "available" ? "Free to select" : status === "occupied" ? "Has an active order" : "Reserved for guests"}</small></span>
                <input type="color" value={tableColors[status]} onChange={(event) => updateTableColor(status, event.target.value)} />
              </label>)}
            </div>
            <div className={styles.tableSamples}>{(["available", "occupied", "reserved"] as TableStatus[]).map((status, index) => <span className={styles.tableSample} key={status}><i style={{ background: tableColors[status] }} />Table 0{index + 1} · {status[0].toUpperCase() + status.slice(1)}</span>)}</div>
          </section>}

          {activeSection === "pos-header" && <section className={styles.block}>
            <div className={styles.blockTitle}><strong>Header layout</strong><small>Restaurant identity shown at the top of POS screens</small></div>
            <div className={styles.formGrid}>
              <label>Display name<input value={restaurantName} onChange={(event) => setRestaurantName(event.target.value)} /></label>
              <label>Subtitle<input value={headerSubtitle} onChange={(event) => setHeaderSubtitle(event.target.value)} /></label>
              <label>Branch label<input value={branchLabel} onChange={(event) => setBranchLabel(event.target.value)} /></label>
            </div>
            <div className={styles.logoUpload}><span className={styles.logoMark}>{logoData ? <img src={logoData} alt="Logo preview" /> : restaurantName.trim().charAt(0).toUpperCase() || "M"}</span><span><strong>Restaurant logo</strong><small>Choose an image to see it in the preview.</small></span><label className={styles.secondaryButton}>Choose logo<input type="file" accept="image/*" onChange={handleLogo} hidden /></label></div>
            <div className={styles.checkGrid}>
              <label><input type="checkbox" checked={showRestaurant} onChange={(event) => setShowRestaurant(event.target.checked)} /> Show restaurant name</label>
              <label><input type="checkbox" checked={showBranch} onChange={(event) => setShowBranch(event.target.checked)} /> Show branch name</label>
              <label><input type="checkbox" checked={showUserLocation} onChange={(event) => setShowUserLocation(event.target.checked)} /> Show user / location</label>
              <label><input type="checkbox" checked={compactHeader} onChange={(event) => setCompactHeader(event.target.checked)} /> Compact header</label>
            </div>
          </section>}

          {activeSection === "receipt-kot-print" && <section className={styles.block}>
            <div className={styles.blockTitle}><strong>Receipt &amp; KOT print layout</strong><small>Choose the paper and fields for each printout.</small></div>
            <div className={styles.formGrid}>
              <label>Document<select value={documentType} onChange={(event) => setDocumentType(event.target.value)}><option>Customer receipt</option><option>KOT</option><option>BOT</option></select></label>
              <label>Paper size<select value={paperSize} onChange={(event) => setPaperSize(event.target.value)}><option>80mm thermal</option><option>58mm thermal</option><option>A4</option></select></label>
              <label>Print density<select value={printDensity} onChange={(event) => setPrintDensity(event.target.value)}><option>Light</option><option>Normal</option><option>Dark</option></select></label>
            </div>
            <div className={styles.checkGrid}>
              <label><input type="checkbox" checked={receiptFields.logo} onChange={(event) => updateReceiptField("logo", event.target.checked)} /> Restaurant logo</label>
              <label><input type="checkbox" checked={receiptFields.table} onChange={(event) => updateReceiptField("table", event.target.checked)} /> Table / order number</label>
              <label><input type="checkbox" checked={receiptFields.tax} onChange={(event) => updateReceiptField("tax", event.target.checked)} /> Tax &amp; VAT breakdown</label>
              <label><input type="checkbox" checked={receiptFields.itemCode} onChange={(event) => updateReceiptField("itemCode", event.target.checked)} /> Item code</label>
              <label><input type="checkbox" checked={receiptFields.thanks} onChange={(event) => updateReceiptField("thanks", event.target.checked)} /> Thank-you message</label>
              <label><input type="checkbox" checked={receiptFields.guests} onChange={(event) => updateReceiptField("guests", event.target.checked)} /> Guest count</label>
            </div>
          </section>}

          {activeSection === "other-documents" && <section className={styles.block}>
            <div className={styles.blockTitle}><strong>Other documents</strong><small>Set shared styles for other printed POS documents.</small></div>
            <div className={styles.formGrid}>
              <label>Document type<select value={otherDocument} onChange={(event) => setOtherDocument(event.target.value)}><option>Customer slip</option><option>Invoice</option><option>Settlement summary</option><option>Order copy</option></select></label>
              <label>Paper size<select value={otherPaperSize} onChange={(event) => setOtherPaperSize(event.target.value)}><option>A4</option><option>80mm thermal</option><option>58mm thermal</option></select></label>
              <label>Template<select value={otherTemplate} onChange={(event) => setOtherTemplate(event.target.value)}><option>Current brown</option><option>Compact</option><option>Detailed</option></select></label>
            </div>
            <div className={styles.checkGrid}>
              <label><input type="checkbox" checked={otherFields.logo} onChange={(event) => updateOtherField("logo", event.target.checked)} /> Restaurant logo</label>
              <label><input type="checkbox" checked={otherFields.address} onChange={(event) => updateOtherField("address", event.target.checked)} /> Address &amp; contact details</label>
              <label><input type="checkbox" checked={otherFields.tax} onChange={(event) => updateOtherField("tax", event.target.checked)} /> Tax breakdown</label>
              <label><input type="checkbox" checked={otherFields.signature} onChange={(event) => updateOtherField("signature", event.target.checked)} /> Signature line</label>
            </div>
          </section>}

          <footer className={styles.footer}><button type="button" disabled>Save &amp; apply</button></footer>
        </main>

        <aside className={styles.preview}>
          <div className={styles.previewHeader}><div><strong>{selectedTheme} preview</strong><small>Applies to · {scopeTitle}</small></div><span className={styles.previewDot} style={{ background: accentColor }} /></div>
          <div className={styles.posMock} style={{ fontFamily, zoom: scaleFactor, background: panelColor }}>
            <div className={styles.mockTop} style={{ background: primaryColor, minHeight: compactHeader ? 38 : 48 }}>
              <span className={styles.mockLogo}>{logoData ? <img src={logoData} alt="" /> : restaurantName.trim().charAt(0).toUpperCase() || "M"}</span>
              <strong>{showRestaurant ? restaurantName || "Restaurant name" : ""}{showRestaurant && headerSubtitle && <small>{headerSubtitle}</small>}{showBranch && <small>{branchLabel || "Branch"}</small>}</strong>
              {showUserLocation && <span className={styles.mockUser}>A&nbsp; {branchLabel || "USER"}</span>}
            </div>
            <div className={styles.mockTabs}><span className={styles.mockActive} style={{ color: primaryColor, borderColor: primaryColor }}>Registration</span><span>Orders</span></div>
            <div className={styles.mockBody}>
              <div className={styles.mockMenu}><strong>Menu Items</strong><div className={styles.mockFilters}><i style={{ background: primaryColor }}>All Items</i><i>Beverage</i><i>Food</i></div><div className={styles.mockCards}>{Array.from({ length: 6 }, (_, index) => <i key={index}><b /><small /></i>)}</div></div>
              <div className={styles.mockOrder}><strong>New Order</strong><small>Registration</small><div className={styles.mockEmpty}>No items yet</div><div className={styles.mockTotal}>Net Total <b>Rs. 0.00</b></div><button style={{ background: primaryColor }}>KOT / BOT</button></div>
            </div>
          </div>

          {activeSection === "dining-table-colors" && <div className={styles.livePreviewCard}>
            <strong>Dining table colors</strong><div className={styles.liveTableGrid}>{(["available", "occupied", "reserved"] as TableStatus[]).map((status, index) => <span key={status} style={{ borderColor: tableColors[status], background: `${tableColors[status]}18` }}><i style={{ background: tableColors[status] }} />Table 0{index + 1}<small>{status[0].toUpperCase() + status.slice(1)}</small></span>)}</div>
          </div>}

          {activeSection === "fonts-text" && <div className={styles.livePreviewCard} style={{ fontFamily, zoom: scaleFactor }}>
            <strong style={{ fontWeight: headingWeight === "Medium" ? 500 : headingWeight === "Extra bold" ? 800 : 700 }}>Typography sample</strong><p>Menu Items · New Order</p><small>{fontFamily} · {textScale} · {headingWeight}</small>
          </div>}

          {activeSection === "receipt-kot-print" && <div className={`${styles.printPreview} ${styles.livePrintPreview}`} style={{ borderStyle: printDensity === "Light" ? "dotted" : "dashed", background: panelColor, fontFamily }}>
            {receiptFields.logo && <div className={styles.printBrand}>{restaurantName.toUpperCase()}<small>{documentType} · {paperSize}</small></div>}
            {receiptFields.table && <div className={styles.printMeta}><span>Table FF</span><span>21 Dec · 5:34 PM</span></div>}
            {receiptFields.guests && <div className={styles.printLine}><span>Guests</span><span>2</span></div>}
            <div className={styles.printLine}><span>Chicken &amp; Avocado Melt</span><b>1 × 2,800.00</b></div>
            <div className={styles.printLine}><span>Tea Coast</span><b>2 × 3,000.00</b></div>
            {receiptFields.itemCode && <div className={styles.printLine}><span>Item code</span><b>ITM-024</b></div>}
            {receiptFields.tax && <div className={styles.printLine}><span>Tax &amp; VAT</span><b>Rs. 800.00</b></div>}
            <div className={styles.printTotal}><strong>{documentType === "KOT" ? "Kitchen ticket" : "Net Total"}</strong><strong>Rs. 8,800.00</strong></div>
            {receiptFields.thanks && <div className={styles.printThanks}>Thank you · Come again</div>}
          </div>}

          {activeSection === "other-documents" && <div className={`${styles.printPreview} ${styles.livePrintPreview}`} style={{ background: panelColor, fontFamily }}>
            {otherFields.logo && <div className={styles.printBrand}>{restaurantName.toUpperCase()}<small>{otherDocument} · {otherPaperSize}</small></div>}
            {otherFields.address && <div className={styles.printMeta}><span>Kandy, Sri Lanka</span><span>Tel. 081 000 0000</span></div>}
            <div className={styles.printLine}><span>{otherDocument}</span><b>{otherTemplate}</b></div>
            {otherFields.tax && <div className={styles.printLine}><span>Tax details</span><b>Included</b></div>}
            {otherFields.signature && <div className={styles.signatureLine}>Authorized signature</div>}
            <div className={styles.printTotal}><strong>Net Total</strong><strong>Rs. 8,800.00</strong></div>
          </div>}

          <p className={styles.previewCaption}>Illustrative preview · {selectedTheme} · {scopeTitle}</p>
        </aside>
      </div>
    </div>
  );
}

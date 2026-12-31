"use client";

// ============================================================
// AppShell — reporting side eke sidebar + mobile bottom nav
// (Bill viewer pages meka ain — /bill, / me shell eken wenaskai)
// ============================================================
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import InventoryEnterNavigation from "./InventoryEnterNavigation";
import {WebPermissionsContext} from './WebPermissions';
import {ReportPermissionsContext} from "./ReportPermissionsContext";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import DateRangeModal, { type DateRangeFilterSpec } from "./DateRangeModal";
import { REPORTS_CONFIG } from "@/config/reports.config";

declare global { interface Window { __inventoryCanLeave?: (message?: string) => boolean | Promise<boolean> } }

const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

function requestPointOfSaleBrowserFullscreen() {
  if (typeof document === "undefined") return false;
  if (document.fullscreenElement || !document.documentElement.requestFullscreen) return false;
  try {
    const request = document.documentElement.requestFullscreen();
    request.catch(() => {
      // Continue with the POS route even if the browser blocks fullscreen.
    });
    return true;
  } catch {
    return false;
  }
}

function exitPointOfSaleBrowserFullscreen() {
  if (typeof document === "undefined" || !document.fullscreenElement || !document.exitFullscreen) return;
  const request = document.exitFullscreen();
  request.catch(() => {});
}

function PoweredByEChef({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`sh-powered-by${compact ? " is-compact" : ""}`} aria-label="Powered by EChef">
      <Image src="/echef-powered-by-v2.png" alt="" aria-hidden="true" width={74} height={42} />
      <span className="sh-powered-by-copy">
        <span>POWERED BY</span>
        <span>EChef.</span>
      </span>
    </div>
  );
}

/* ── Icons ── */
function IGrid() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}
function IAssistant() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14zM5 14l.6 1.7L7.3 16.3l-1.7.6L5 18.6l-.6-1.7-1.7-.6 1.7-.6L5 14z"/></svg>;
}
function IChart() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
      <line x1="2" y1="20" x2="22" y2="20" />
    </svg>
  );
}
function IBillingControl() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3z" />
      <path d="M8 8h8M8 12h8M8 16h4" />
    </svg>
  );
}
function IQr() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M21 21v.01M18 18h.01" />
    </svg>
  );
}
function IUserPlus() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
    </svg>
  );
}
function IChevRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}
function IChevDown() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function IInventory() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7h18v13H3z" /><path d="M3 7l2-4h14l2 4M8 11h8M8 15h5" />
    </svg>
  );
}

function IPickMe() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18.5" cy="17.5" r="3.5" />
      <circle cx="5.5" cy="17.5" r="3.5" />
      <path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h3" />
    </svg>
  );
}

function IPointOfSale() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="7" rx="2" />
      <path d="M5 11v9h14v-9M8 15h8M8 18h3" />
      <path d="M7 7h.01M11 7h.01M15 7h2" />
    </svg>
  );
}

/* ── Nav types ── */
interface ReportLeaf {
  key: string;
  label: string;
  reportId?: string; // undefined = coming soon
  path?: string;
}
interface Category {
  key: string;
  label: string;
  children: ReportLeaf[];
}
interface NavItem {
  key: string;
  label: string;
  icon: React.ReactElement;
  path?: string;
  children?: Category[];
  adminOnly?: boolean;
}

export interface ShellUserInfo {
  userId: string;
  loginName: string;
  userName: string;
  groupId?: string;
  isAdmin: boolean;
  defaultLocation?: string;
  defaultLocationName?: string;
}

const NAV: NavItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: <IGrid />,
    path: "/dashboard",
  },
  {
    key: "point-of-sale",
    label: "Point of Sale",
    icon: <IPointOfSale />,
    path: "/pos",
  },
  {
    key: "ai-assistant",
    label: "AI Assistant",
    icon: <IAssistant />,
    path: "/ai-assistant",
  },
  {
    key: "reports",
    label: "Reports",
    icon: <IChart />,
    children: [
      {
        // Performance Report (POS Crystal Report)
        key: "cat-performance",
        label: "Performance Report",
        children: [
          {
            key: "r-perf-report",
            label: "Performance Report",
            reportId: "performance-report",
          },
        ],
      },
      {
        // 1.1 – 1.5 Sales
        key: "cat-sales",
        label: "Sales Reports",
        children: [
          {
            key: "r-ss-om",
            label: "Sales Summary – Order Mode Wise",
            reportId: "sales-summary-order-mode",
          },
          {
            key: "r-ss-bt",
            label: "Sales Summary – Bill Type Wise",
            reportId: "sales-summary-bill-type",
          },
          {
            key: "r-ss-all",
            label: "Sales Summary – ALL",
            reportId: "sales-summary",
          },
          {
            key: "r-sd-bt",
            label: "Sales Detail – Bill Type Wise",
            reportId: "sales-details-bill-type",
          },
          {
            key: "r-sd-om",
            label: "Sales Detail – Order Mode Wise",
            reportId: "sales-details-order-mode",
          },
          {
            key: "r-sd-all",
            label: "Sales Detail – All",
            reportId: "sales-details",
          },
          { key: "r-sbc-s", label: "Sales By Category – Summary", reportId: "sales-category-summary" },
          { key: "r-sbc-d", label: "Sales By Category – Detail", reportId: "sales-category-detail" },
          { key: "r-hourly", label: "Hourly Sales", reportId: "hourly-sales" },
        ],
      },
      {
        // 2.x Payment Mode
        key: "cat-payment",
        label: "Payment Mode",
        children: [
          { key: "r-pay-summary", label: "Payment Summary", reportId: "payment-summary" },
          { key: "r-pay-mode", label: "Pay Mode Wise", reportId: "payment-summary-wise" },
          { key: "r-pay-daily", label: "Sales By Pay Types", reportId: "payment-daily-modes" },
          { key: "r-pay-grid", label: "Bill Pay Mode Wise Grid", reportId: "payment-bill-paymode-grid" },
          { key: "r-pay-billtype", label: "Bill Type Wise", reportId: "payment-billtype" },
        ],
      },
      {
        // 3.x Cashier Collection
        key: "cat-cashier",
        label: "Cashier Collection",
        children: [
          { key: "r-cc-cashier", label: "Cashier Wise Sales", reportId: "cashier-collection" },
          { key: "r-cc-pbd", label: "Payment Break Down", reportId: "cashier-payment-breakdown" },
          { key: "r-cc-pbd-grid", label: "Payment Break Down – Grid", reportId: "cashier-breakdown-grid" },
        ],
      },
      {
        // 4.x Menu Item Issue
        key: "cat-menu-issue",
        label: "Menu Item Issue",
        children: [
          { key: "r-mii-item", label: "Item Issue", reportId: "menu-item-issue" },
          { key: "r-mii-date", label: "Menu Item Issue By Date", reportId: "menu-item-issue-date" },
        ],
      },
      {
        // 5.1 Item Movement
        key: "cat-item-move",
        label: "Item Movement",
        children: [{ key: "r-im", label: "Item Movement", reportId: "item-movement" }],
      },
      {
        // 6.1 Table Management
        key: "cat-table",
        label: "Table Management",
        children: [{ key: "r-tm-steward", label: "Steward Wise", reportId: "steward-wise" }],
      },
      {
        // 7.1 Transaction reports
        key: "cat-txn",
        label: "Transaction Reports",
        children: [
          {
            key: "r-trans-summary",
            label: "Transaction Summary",
            reportId: "transaction-summary",
          },
        ],
      },
      {
        // 8.x Taxes and Service Charge
        key: "cat-tax",
        label: "Taxes & Service Charge",
        children: [
          { key: "r-tsc-sc", label: "Service Charge", reportId: "service-charge" },
          { key: "r-tsc-vat", label: "Tax & VAT Report", reportId: "tax-vat" },
        ],
      },
      {
        // 9 Complimentary Cost
        key: "cat-comp",
        label: "Complimentary Cost",
        children: [{ key: "r-comp", label: "Complimentary Cost", reportId: "complimentary-cost" }],
      },
      {
        // 10 Void
        key: "cat-void",
        label: "Void Reports",
        children: [{ key: "r-void", label: "Void Summary and Detail", reportId: "void-report" }],
      },
      {
        // 11 Pax Count
        key: "cat-pax",
        label: "Pax Count",
        children: [{ key: "r-pax", label: "Pax Count", reportId: "pax-count" }],
      },
      {
        // 12 Cash In/Out
        key: "cat-cash-io",
        label: "Cash In/Out",
        children: [{ key: "r-cio", label: "Cash In/Out Report", reportId: "cash-inout" }],
      },
      {
        // 14 Open tables
        key: "cat-open",
        label: "Open Tables",
        children: [{ key: "r-open", label: "Open (On-Going) Tables", reportId: "open-tables" }],
      },
      {
        // 15.x Tracing
        key: "cat-trace",
        label: "Tracing",
        children: [
          { key: "r-trace-slip", label: "Slip Trace", reportId: "slip-trace" },
          { key: "r-trace-inv", label: "Invoice Trace", reportId: "invoice-trace" },
        ],
      },
      {
        // 16 KOT/BOT
        key: "cat-kotbot",
        label: "KOT/BOT Tracing",
        children: [{ key: "r-kotbot", label: "KOT/BOT Tracing", reportId: "kot-bot" }],
      },
      {
        // 21.x Credit Settlement
        key: "cat-credit",
        label: "Credit Settlement",
        children: [
          { key: "r-cred-ccs", label: "Current Credit Summary", reportId: "credit-summary" },
          { key: "r-cred-history", label: "Credit History", reportId: "credit-history" },
          { key: "r-cred-pay", label: "Payment History", reportId: "credit-pay-history" },
          { key: "r-cred-account", label: "Account Detail", reportId: "credit-account-detail" },
        ],
      },
      {
        // Transaction Log (Vw_TxnLog) — POS audit trail
        key: "cat-txnlog",
        label: "Transaction Log",
        children: [{ key: "r-txnlog", label: "Transaction Log", reportId: "transaction-log" }],
      },
    ],
  },
  {
    key: "billing-control",
    label: "Billing Control",
    icon: <IBillingControl />,
    children: [{ key: "billing-reference", label: "Reference", children: [{ key: "menu-item-setup", label: "Menu Item Setup", path: "/billing-control/menu-item-setup" }, { key: "tax-charge-discount", label: "Tax and Charges Setup", path: "/billing-control/tax-charge-discount" }] }, { key: "billing-actions", label: "Billing Control", children: [{ key: "void-approval", label: "Void Approval", path: "/billing-control/void-approval" }] }],
  },
  {
    key: "inventory",
    label: "Inventory",
    icon: <IInventory />,
    children: [
      {
        key: "inventory-reference",
        label: "Reference",
        children: [
          { key: "inv-locations", label: "Location Master", path: "/inventory/locations" },
          { key: "inv-categories", label: "Categories", path: "/inventory/categories" },
          { key: "inv-items", label: "Item Master", path: "/inventory/items" },
          { key: "inv-units", label: "Unit Master", path: "/inventory/units" },
          { key: "inv-suppliers", label: "Supplier Master", path: "/inventory/suppliers" },
        ],
      },
      {
        key: "inventory-transactions",
        label: "Transactions",
        children: [
          { key: "inv-po", label: "Purchase Orders", path: "/inventory/po" },
          { key: "inv-grn", label: "GRN / DGRN", path: "/inventory/grn" },
          { key: "inv-srn", label: "Supplier Return Note", path: "/inventory/srn" },
          { key: "inv-damage", label: "Damage Note", path: "/inventory/damage" },
          { key: "inv-transfer-requisition", label: "Transfer · Requisition", path: "/inventory/transfer-requisition" },
          { key: "inv-transfer-note", label: "Transfer · Note", path: "/inventory/transfer-note" },
          { key: "inv-transfer-return", label: "Transfer · Return", path: "/inventory/transfer-return" },
          { key: "inv-issue-requisition", label: "Issue · Requisition", path: "/inventory/issue-requisition" },
          { key: "inv-issue-note", label: "Issue · Note", path: "/inventory/issue-note" },
          { key: "inv-stock-reconciliation", label: "Stock Reconciliation", path: "/inventory/stock-reconciliation" },
        ],
      },
    ],
  },
  {
    key: "pickme",
    label: "PickMe",
    icon: <IPickMe />,
    children: [
      {
        key: "pickme-orders",
        label: "Orders",
        children: [
          { key: "pm-live-orders", label: "Live Orders", path: "/pickme/live-orders" },
          { key: "pm-order-history", label: "Order History", path: "/pickme/order-history" },
        ],
      },
      {
        key: "pickme-menu-sku",
        label: "Menu & SKU",
        children: [
          { key: "pm-menu", label: "Menu & Categories", path: "/pickme/menu" },
          { key: "pm-sku", label: "SKU Availability & Price", path: "/pickme/sku-management" },
        ],
      },
      {
        key: "pickme-outlet-setup",
        label: "Outlet & Setup",
        children: [
          { key: "pm-outlet", label: "Outlet Status", path: "/pickme/outlet-status" },
          { key: "pm-settings", label: "Webhook & API Settings", path: "/pickme/settings" },
        ],
      },
    ],
  },
  {
    key: "administration",
    label: "Administration",
    icon: <IUserPlus />,
    children: [{
      key: "administration-user-creation",
      label: "User Creation",
      children: [
        { key: "admin-user-groups", label: "User Groups", path: "/settings/user-groups" },
        { key: "admin-users", label: "Users", path: "/user-creation" },
      ],
    }],
  },
  {
    key: "system-settings",
    label: "System Settings",
    icon: <IUserPlus />,
    children: [
      { key: "system-user-settings", label: "User Settings", children: [
        { key: "settings-access-profiles", label: "Access Profile Creation", path: "/settings/access-profiles" },
        { key: "settings-assign-profiles", label: "Assign Profiles", path: "/settings/assign-profiles" },
      ] },
      { key: "system-design-settings", label: "Design Settings", children: [
        { key: "design-theme-colors", label: "◈ Theme & colors", path: "/settings/design-settings/theme-colors" },
        { key: "design-fonts-text", label: "Aa Fonts & text", path: "/settings/design-settings/fonts-text" },
        { key: "design-dining-colors", label: "▦ Dining table colors", path: "/settings/design-settings/dining-table-colors" },
        { key: "design-pos-header", label: "▤ POS header", path: "/settings/design-settings/pos-header" },
        { key: "design-receipt-print", label: "▧ Receipt & KOT print", path: "/settings/design-settings/receipt-kot-print" },
        { key: "design-other-documents", label: "◉ Other documents", path: "/settings/design-settings/other-documents" },
      ] },
    ],
  },
  {
    // Last sidebar item — Table QR generator page
    key: "table-qr",
    label: "Table QR Codes",
    icon: <IQr />,
    path: "/table-qr",
  },
];

// Applies only while the AI Assistant route is active; other screens keep their existing theme.
const ASSISTANT_SHELL_CSS = `
  /* Persistent shell elements interpolate when the assistant theme is toggled. */
  .sh-shell, .sh-shell .sh-main-body, .sh-shell .sh-desktop, .sh-shell .sh-mob-drawer,
  .sh-shell .sh-user-bar, .sh-shell .sh-user-name, .sh-shell .sh-user-role,
  .sh-shell .sh-user-location, .sh-shell .sh-user-logout, .sh-shell .sh-mob-hamburger,
  .sh-shell .sh-mobile-drawer-head, .sh-shell .sh-mobile-drawer-head button,
  .sh-shell .sh-group-btn, .sh-shell .sh-cat-btn, .sh-shell .sh-leaf-btn {
    transition-property: background-color, background, color, border-color, box-shadow;
    transition-duration: 400ms; transition-timing-function: ease;
  }
  .sh-shell .sh-desktop img, .sh-shell .sh-mobile-drawer-head img { transition:filter 400ms ease; }
  .sh-shell .sh-mob-drawer { transition: transform .25s cubic-bezier(.22,1,.36,1), background-color 400ms ease, border-color 400ms ease; }
  .sh-theme-fade { position:fixed; inset:0; z-index:200; background:#110c09; pointer-events:none; animation:sh-theme-fade-out 420ms ease-out forwards; }
  @keyframes sh-theme-fade-out { from { opacity:.65; } to { opacity:0; } }
  @media(prefers-reduced-motion:reduce) {
    .sh-shell, .sh-shell .sh-main-body, .sh-shell .sh-desktop, .sh-shell .sh-mob-drawer,
    .sh-shell .sh-user-bar, .sh-shell .sh-user-name, .sh-shell .sh-user-role,
    .sh-shell .sh-user-location, .sh-shell .sh-user-logout, .sh-shell .sh-mob-hamburger,
    .sh-shell .sh-mobile-drawer-head, .sh-shell .sh-mobile-drawer-head button,
    .sh-shell .sh-group-btn, .sh-shell .sh-cat-btn, .sh-shell .sh-leaf-btn,
    .sh-shell .sh-desktop img, .sh-shell .sh-mobile-drawer-head img { transition-duration:0s; }
    .sh-shell .sh-desktop { transition:none !important; }
    .sh-theme-fade { display:none; }
  }
  .assistant-shell, .assistant-shell .sh-main-body { background:#110c09 !important; color:#f6ece1 !important; }
  .assistant-shell .sh-desktop, .assistant-shell .sh-mob-drawer { background:#19110c !important; border-color:rgba(255,200,140,.18) !important; }
  .assistant-shell .sh-desktop img, .assistant-shell .sh-mobile-drawer-head img { filter:invert(.9) sepia(.25); }
  .assistant-shell .sh-group-btn.row-mode, .assistant-shell .sh-group-btn.icon-mode { background:rgba(255,240,225,.045); color:#ead9c9; border-color:rgba(255,200,140,.18); }
  .assistant-shell .sh-group-btn.row-mode:hover, .assistant-shell .sh-group-btn.icon-mode:hover { background:rgba(255,180,90,.12); color:#fff3e5; border-color:rgba(255,180,90,.42); }
  .assistant-shell .sh-group-btn.row-mode.active, .assistant-shell .sh-group-btn.icon-mode.active { background:rgba(224,122,58,.19); color:#ffbf73; border-color:rgba(255,180,90,.48); box-shadow:inset 3px 0 0 #ffb45a; }
  .assistant-shell .sh-lvl2-list, .assistant-shell .sh-lvl3-list { border-color:rgba(255,200,140,.2); }
  .assistant-shell .sh-cat-btn, .assistant-shell .sh-leaf-btn { color:#d7c2b0; border-color:rgba(255,200,140,.14); }
  .assistant-shell .sh-cat-btn:hover, .assistant-shell .sh-cat-btn.has-active, .assistant-shell .sh-leaf-btn:hover, .assistant-shell .sh-leaf-btn.active { color:#ffbe70; }
  .assistant-shell .sh-cat-chev, .assistant-shell .sh-cat-btn.has-active .sh-cat-chev { color:#d5a779; }
  .assistant-shell .sh-leaf-btn::before { background:rgba(255,200,140,.3); }
  .assistant-shell .sh-grip { background:linear-gradient(#754e31,#422719); border-color:rgba(255,180,90,.25); }
  .assistant-shell .sh-nav-scroll::-webkit-scrollbar-thumb { background:rgba(255,180,90,.35); }
  .assistant-shell .sh-user-bar { background:#110c09; padding-bottom:8px !important; border-bottom:1px solid rgba(255,200,140,.12); }
  .assistant-shell .sh-user-name { color:#ead9c9 !important; }
  .assistant-shell .sh-user-role, .assistant-shell .sh-user-location { background:rgba(255,180,90,.1) !important; color:#e6c4a4 !important; border-color:rgba(255,200,140,.22) !important; }
  .assistant-shell .sh-user-logout, .assistant-shell .sh-mob-hamburger, .assistant-shell .sh-mobile-drawer-head button { background:#271a12 !important; color:#f2ddca !important; border-color:rgba(255,200,140,.25) !important; }
  .assistant-shell .sh-mobile-drawer-head { border-color:rgba(255,200,140,.18) !important; }
`;

const SHELL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');

  .sh-nav-scroll::-webkit-scrollbar { width:4px; }
  .sh-nav-scroll::-webkit-scrollbar-track { background:transparent; }
  .sh-nav-scroll::-webkit-scrollbar-thumb { background:rgba(104,72,48,0.28); border-radius:4px; }

  .sh-grip {
    position:absolute; right:-13px; top:50%; transform:translateY(-50%);
    width:13px; height:48px;
    background:linear-gradient(180deg,#684830 0%,#45301D 100%);
    border:1px solid rgba(69,48,29,0.25); border-left:none;
    border-radius:0 8px 8px 0;
    display:flex; flex-direction:column;
    align-items:center; justify-content:center; gap:3px;
    cursor:pointer; z-index:50;
    transition:background 0.18s,width 0.15s;
  }
  .sh-grip:hover { background:linear-gradient(180deg,#907860 0%,#45301D 100%); width:15px; }
  .sh-grip-line { width:5px; height:1.5px; border-radius:99px; background:rgba(255,255,255,0.5); }

  /* Level 1 — Main Topics (Light Brown Highlighted!) */
  .sh-group-btn {
    width:100%; cursor:pointer;
    font-family:'Inter',sans-serif;
    display:flex; align-items:center;
    border-radius:9px;
    transition:background 0.15s ease,border-color 0.15s ease,color 0.15s ease;
  }
  .sh-group-btn.icon-mode {
    width:44px; height:44px; justify-content:center; padding:0;
    border:1px solid #DECBB0; background:#F1E5D4; color:#45301D;
  }
  .sh-group-btn.icon-mode:hover { background:#EAD9C2; border-color:#CEB696; }
  .sh-group-btn.icon-mode.active {
    background:#E6D3B8; border-color:#C5AA87; color:#352211;
    box-shadow:inset 3px 0 0 #684830;
  }
  .sh-group-btn.row-mode {
    height:39px; padding:0 12px; gap:10px;
    border:1px solid #DECBB0;
    background:#F1E5D4;
    color:#45301D;
    font-weight:700;
  }
  .sh-group-btn.row-mode:hover {
    background:#EAD9C2;
    border-color:#CEB696;
    color:#352211;
  }
  .sh-group-btn.row-mode.active {
    background:#E6D3B8;
    border-color:#C5AA87;
    color:#352211;
    box-shadow:inset 3.5px 0 0 #684830;
  }

  /* Level 2 — Sub Topics (NO background highlight — indented tree + bold text) */
  .sh-lvl2-list {
    margin:4px 0 4px 14px;
    padding-left:10px;
    border-left:1.5px solid #DFCEB7;
    display:flex; flex-direction:column; gap:2px;
  }
  .sh-cat-btn {
    width:100%;
    border:none;
    border-bottom:1px dashed rgba(196,173,143,0.45);
    background:transparent;
    cursor:pointer;
    font-family:'Inter',sans-serif; font-size:12px; font-weight:700;
    display:flex; align-items:center; gap:6px;
    min-height:31px; padding:5px 6px 5px 2px;
    color:#5C422B;
    transition:color 0.13s ease;
    text-align:left;
  }
  .sh-cat-btn span { line-height:1.35; }
  .sh-cat-btn:hover { color:#2E1E0F; }
  .sh-cat-btn.has-active { color:#352211; }
  .sh-cat-chev {
    width:14px; display:inline-flex; align-items:center; justify-content:center;
    color:#8A6E53; flex-shrink:0;
  }
  .sh-cat-btn.has-active .sh-cat-chev { color:#45301D; }

  /* Level 3 — Report Names (NO background highlight — tree branch tick + regular text) */
  .sh-lvl3-list {
    margin:2px 0 6px 7px;
    padding-left:13px;
    border-left:1.5px solid #E7DAC7;
    display:flex; flex-direction:column; gap:1px;
  }
  .sh-leaf-btn {
    position:relative;
    width:100%; border:none; background:transparent; cursor:pointer;
    font-family:'Inter',sans-serif; font-size:11.5px; font-weight:400;
    display:flex; align-items:center; gap:5px;
    padding:5.5px 6px;
    color:#7D654E;
    transition:color 0.13s ease;
    text-align:left;
    line-height:1.3;
  }
  .sh-leaf-btn::before {
    content:"";
    position:absolute;
    left:-13px;
    top:50%;
    width:10px;
    height:1.5px;
    background:#E7DAC7;
  }
  .sh-leaf-btn:hover { color:#352211; }
  .sh-leaf-btn.active {
    color:#352211;
    font-weight:700;
  }
  .sh-leaf-btn.active::before {
    background:#684830;
    height:2px;
  }

  .sh-children { overflow:hidden; transition:max-height 0.28s cubic-bezier(.4,0,.2,1), opacity 0.22s ease; }

  .sh-desktop { display:flex; flex-direction:column; }
  .sh-powered-by {
    display:flex; min-width:0; min-height:58px; align-items:center; justify-content:center; gap:8px;
    margin: auto 10px 12px; padding:0; background:transparent;
  }
  .sh-powered-by > img { display:block; width:66px; height:40px; flex:0 0 auto; object-fit:contain; }
  .sh-powered-by-copy { display:inline-flex; min-width:0; align-items:baseline; gap:5px; color:#000; white-space:nowrap; }
  .sh-powered-by-copy > span { color:#000; font-size:11px; font-weight:400; }
  .sh-powered-by-copy > span + span { font-size:16px; }
  .sh-powered-by.is-compact { width:48px; min-height:48px; margin: auto auto 10px; padding:0; }
  .sh-powered-by.is-compact > img { width:38px; height:28px; }
  .sh-powered-by.is-compact .sh-powered-by-copy { display:none; }
  .sh-mob-drawer .sh-powered-by { margin: auto 14px 14px; min-height:58px; }

  /* Mobile Top 3-Bars Hamburger Button (hidden on desktop) */
  .sh-mob-hamburger {
    display:none;
    width:36px; height:36px;
    border-radius:9px;
    border:1px solid #DECBB0;
    background:#ffffff;
    color:#45301D;
    align-items:center; justify-content:center;
    cursor:pointer;
    flex-shrink:0;
  }
  .sh-mob-hamburger:hover { background:#F4EAD9; }

  /* Mobile Slide-Out Sidebar Drawer (NO bottom bar!) */
  .sh-mob-backdrop {
    display:none;
    position:fixed; inset:0; z-index:110;
    background:rgba(44,30,18,0.46);
    opacity:0; pointer-events:none;
    transition:opacity 0.22s ease;
  }
  .sh-mob-backdrop.open { opacity:1; pointer-events:auto; }

  .sh-mob-drawer {
    display:none;
    position:fixed; top:0; left:0; bottom:0; z-index:120;
    width:82vw; max-width:300px;
    background:#FCF7F3;
    border-right:1px solid #E4D6BF;
    box-shadow:10px 0 32px rgba(44,30,18,0.22);
    flex-direction:column;
    transform:translateX(-102%);
    transition:transform 0.25s cubic-bezier(0.22,1,0.36,1);
  }
  .sh-mob-drawer.open { transform:translateX(0); }

  @media(max-width:767px) {
    .sh-desktop { display:none !important; }
    .sh-mob-hamburger { display:inline-flex !important; }
    .sh-mob-backdrop { display:block !important; }
    .sh-mob-drawer { display:flex !important; }
  }
`;

/* ── UserBar — mobile 3-bars button on left + logged-in user & sign-out on right ── */
function UserBar({
  user,
  onOpenMobileMenu,
  showPosTitle = false,
}: {
  user: ShellUserInfo | null;
  onOpenMobileMenu: () => void;
  showPosTitle?: boolean;
}) {
  const router = useRouter();
  const name = user?.userName || user?.loginName || "";

  async function logout() {
    if (typeof window !== "undefined" && window.__inventoryCanLeave && !(await window.__inventoryCanLeave("Leave without saving?"))) return;
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      router.replace("/login");
    } catch {
      window.dispatchEvent(new CustomEvent("app-feedback-popup", { detail: { kind: "error", message: "Unable to sign out. Please check your connection and try again." } }));
    }
  }

  return (
    <div
      className="sh-user-bar"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        padding: "10px 18px 0",
        flexShrink: 0,
      }}
    >
      <div className="sh-user-bar-left">
        <button
          type="button"
          className="sh-mob-hamburger"
          onClick={onOpenMobileMenu}
          title="Open menu"
          aria-label="Open menu"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        {showPosTitle && <div className="sh-pos-page-title" role="heading" aria-level={1}><span><small>MILA MIRISSA · COUNTER</small><strong>Point of Sale</strong></span></div>}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, minWidth: 0 }}>
        {name && (
          <span className="sh-user-identity" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                background: "linear-gradient(135deg,#684830 0%,#45301D 100%)",
                color: "#fff",
                fontSize: 11,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textTransform: "uppercase",
              }}
            >
              {name.trim().charAt(0) || "U"}
            </span>
            <span className="sh-user-name" style={{ fontSize: 12.5, fontWeight: 600, color: "#684830" }}>
              {name}
            </span>
            {user && (
              <span
                className="sh-user-role"
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "2px 7px",
                  borderRadius: 999,
                  background: user.isAdmin ? "#F0E8D8" : "#F8F4EE",
                  border: "1px solid #E4D6BF",
                  color: user.isAdmin ? "#45301D" : "#6B543E",
                  textTransform: "uppercase",
                  letterSpacing: 0.3,
                }}
              >
                {user.isAdmin ? "Admin" : "User"}
              </span>
            )}
          </span>
        )}
        {user?.defaultLocation && (
          <span className="sh-user-location" title={`Default location: ${user.defaultLocationName || user.defaultLocation} (${user.defaultLocation})`}
            aria-label={`Default location: ${user.defaultLocationName || user.defaultLocation}, ${user.defaultLocation}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 600,
              color: "#684830", background: "#F8F4EE", border: "1px solid #E4D6BF", borderRadius: 8,
              padding: "5px 8px", maxWidth: 220, minWidth: 0 }}>
            <span aria-hidden="true">⌖</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {user.defaultLocationName || user.defaultLocation}
            </span>
          </span>
        )}
        <button
          onClick={logout}
          className="sh-user-logout"
          title="Sign out"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 30,
            height: 30,
            border: "1px solid #E4D6BF",
            borderRadius: 8,
            background: "#fff",
            color: "#6B543E",
            cursor: "pointer",
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function PosSidebarRail({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(true);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    hideTimer.current = window.setTimeout(() => {
      setIsOpen(false);
      hideTimer.current = null;
    }, 950);
    return () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    };
  }, []);

  const toggleSidebar = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setIsOpen((current) => !current);
  };

  return (
    <>
      <aside
        id="pos-navigation-rail"
        className={`sh-desktop sh-pos-sidebar ${isOpen ? "is-open" : "is-hidden"}`}
        aria-label="POS navigation"
        style={{
          position: "sticky",
          top: 0,
          alignSelf: "flex-start",
          background: "transparent",
          border: 0,
          flexShrink: 0,
          overflow: "visible",
          zIndex: 20,
          transition: "flex-basis .78s cubic-bezier(.22,.8,.22,1), width .78s cubic-bezier(.22,.8,.22,1), min-width .78s cubic-bezier(.22,.8,.22,1)",
        }}
      >
        <div
          className={`sh-pos-rail-surface ${isOpen ? "is-open" : "is-hidden"}`}
          aria-hidden={!isOpen}
          inert={!isOpen}
        >
          {children}
        </div>
      </aside>
      <button
        className={`sh-pos-brand-toggle ${isOpen ? "is-open" : "is-hidden"}`}
        type="button"
        onClick={toggleSidebar}
        aria-label={isOpen ? "Hide navigation" : "Show navigation"}
        aria-expanded={isOpen}
        aria-controls="pos-navigation-rail"
        title={isOpen ? "Tap the logo to hide navigation" : "Tap the logo to show navigation"}
      >
        <Image src="/millamirissa.png" alt="Mila Mirissa" width={160} height={160} priority />
        <span className="sh-pos-brand-dot" aria-hidden="true" />
      </button>
    </>
  );
}

export default function AppShell({
  children,
  currentUser,
  canViewDashboard = false,
  reportPermissions = [],
  webPermissions = [],
}: {
  children: ReactNode;
  currentUser?: ShellUserInfo;
  canViewDashboard?: boolean;
  reportPermissions?: string[];
  webPermissions?: string[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const previousPath = useRef(pathname);
  const [themeFade, setThemeFade] = useState(0);
  useLayoutEffect(() => {
    const wasAssistant = previousPath.current === "/ai-assistant";
    const isAssistant = pathname === "/ai-assistant";
    previousPath.current = pathname;
    if (wasAssistant !== isAssistant) setThemeFade(value => value + 1);
  }, [pathname]);
  const [userInfo, setUserInfo] = useState<ShellUserInfo | null>(
    currentUser ?? null
  );
  const [open, setOpen] = useState(true);
  const [mobOpen, setMobOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<{
    title: string;
    reportId?: string;
    filter?: DateRangeFilterSpec;
  } | null>(null);

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setMobOpen(false);
    if (pathname.startsWith("/billing-control/")) {
      setExpanded((current) => ({
        ...current,
        "billing-control": true,
        ...(["/billing-control/tax-charge-discount", "/billing-control/menu-item-setup"].includes(pathname)
          ? { "billing-reference": true }
          : { "billing-actions": true }),
      }));
    }
    if (pathname.startsWith("/settings/design-settings")) {
      setExpanded((current) => ({ ...current, "system-settings": true, "system-design-settings": true }));
    }
  }, [pathname]);

  useEffect(() => {
    if (currentUser) {
      setUserInfo(currentUser);
      return;
    }
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        const u = d.user || d.data;
        if (alive && d.success && u) {
          setUserInfo({
            userId: String(u.userId ?? ""),
            loginName: String(u.loginName ?? ""),
            userName: String(u.userName ?? u.loginName ?? ""),
            groupId: String(u.groupId ?? ""),
            isAdmin: Boolean(u.isAdmin),
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [currentUser]);

  useEffect(() => {
    if (!userInfo) return;

    let lastActivity = Date.now();
    let loggingOut = false;
    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "mousemove",
      "touchstart",
      "scroll",
    ];

    const markActivity = () => {
      lastActivity = Date.now();
    };

    const logoutForInactivity = async () => {
      if (loggingOut) return;
      loggingOut = true;
      try {
        const response = await fetch("/api/auth/logout", { method: "POST" });
        if (!response.ok) throw new Error("Logout failed");
        router.replace("/login");
      } catch {
        loggingOut = false;
        lastActivity = Date.now();
        window.dispatchEvent(new CustomEvent("app-feedback-popup", { detail: { kind: "error", message: "Automatic sign out failed. Please sign out manually or try again." } }));
      }
    };

    const checkActivity = () => {
      if (Date.now() - lastActivity >= IDLE_TIMEOUT_MS) {
        void logoutForInactivity();
      }
    };

    activityEvents.forEach((event) => window.addEventListener(event, markActivity));
    const interval = window.setInterval(checkActivity, 15_000);

    return () => {
      activityEvents.forEach((event) => window.removeEventListener(event, markActivity));
      window.clearInterval(interval);
    };
  }, [router, userInfo]);

  const pathPermissions:Record<string,string>={
    '/ai-assistant':'ai-assistant:VIEW','/pos':'pos:VIEW',
    '/inventory/locations':'locations:VIEW','/inventory/categories':'categories:VIEW','/inventory/items':'items:VIEW','/inventory/units':'units:VIEW','/inventory/suppliers':'suppliers:VIEW',
    '/inventory/po':'po:VIEW','/inventory/grn':'grn:VIEW','/inventory/srn':'srn:VIEW','/inventory/damage':'damage:VIEW','/inventory/transfer-requisition':'trq:VIEW','/inventory/transfer-note':'tn:VIEW','/inventory/transfer-return':'tr:VIEW','/inventory/issue-requisition':'irq:VIEW','/inventory/issue-note':'inn:VIEW','/inventory/stock-reconciliation':'recon:VIEW',
    '/pickme/live-orders':'pickme-live-orders:VIEW','/pickme/order-history':'pickme-order-history:VIEW','/pickme/menu':'pickme-menu:VIEW','/pickme/sku-management':'pickme-sku:VIEW','/pickme/outlet-status':'pickme-outlet:VIEW','/pickme/settings':'pickme-settings:VIEW',
    '/billing-control/void-approval':'void-approval:VIEW','/billing-control/tax-charge-discount':'void-approval:VIEW','/settings/user-groups':'groups:VIEW','/user-creation':'users:VIEW','/settings/access-profiles':'profiles:VIEW','/settings/assign-profiles':'assign:VIEW','/table-qr':'tableqr:VIEW'};
  const visibleNav = NAV.filter(item => (item.key !== 'dashboard' || canViewDashboard) && (!item.path || !pathPermissions[item.path] || webPermissions.includes(pathPermissions[item.path])))
    .map(item=>!item.children?item:{...item,children:item.children.map(cat=>({...cat,children:cat.children.filter(leaf=>leaf.reportId?reportPermissions.includes(`report-${leaf.reportId}:VIEW`):leaf.path&&pathPermissions[leaf.path]?webPermissions.includes(pathPermissions[leaf.path]):true)})).filter(cat=>cat.children.length>0)})
    .filter(item=>!item.children || item.children.length>0);

  function toggle(key: string) {
    setExpanded((p) => ({ ...p, [key]: !p[key] }));
  }

  function openReport(label: string, reportId?: string) {
    setMobOpen(false);
    if (!reportId) {
      setModal({ title: label }); // coming-soon mode
      return;
    }
    setModal({
      title: label,
      reportId,
      filter: REPORTS_CONFIG[reportId]?.filter,
    });
  }

  /* ─────────── SHARED 3-LEVEL TREE RENDERER (Desktop + Mobile Drawer) ─────────── */
  function renderNavTree(fullMode: boolean) {
    return (
      <div
        className="sh-nav-scroll"
        style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          padding: fullMode ? "12px 10px 26px" : "10px 0",
          display: "flex",
          flexDirection: "column",
          alignItems: fullMode ? "stretch" : "center",
          gap: 7,
        }}
      >
        {visibleNav.map((item) => {
          const isDirect = !item.children;
          const activeItem = isDirect
            ? pathname.startsWith(item.path ?? "#")
            : item.key === "reports"
              ? pathname.startsWith("/reports")
              : item.key === "billing-control"
                ? pathname.startsWith("/billing-control")
              : item.key === "inventory"
                ? pathname.startsWith("/inventory")
                : item.key === "system-settings"
                  ? pathname === "/settings/access-profiles" || pathname === "/settings/assign-profiles"
                : item.key === "administration"
                  ? pathname === "/settings/user-groups" || pathname === "/user-creation"
                  : pathname.startsWith("/reports");
          const isExpanded = !!expanded[item.key];

          if (!fullMode) {
            return (
              <button
                key={item.key}
                title={item.label}
                className={`sh-group-btn icon-mode ${activeItem ? "active" : ""}`}
                onClick={async () => {
                  if (isDirect && item.path) {
                    const requestedFullscreen = item.path === "/pos" && requestPointOfSaleBrowserFullscreen();
                    if (window.__inventoryCanLeave && !(await window.__inventoryCanLeave("Leave page without saving?"))) {
                      if (requestedFullscreen) exitPointOfSaleBrowserFullscreen();
                      return;
                    }
                    router.push(item.path);
                  } else {
                    setOpen(true);
                    setExpanded((p) => ({ ...p, [item.key]: true }));
                  }
                }}
              >
                {item.icon}
              </button>
            );
          }

          return (
            <div key={item.key}>
              {/* Level 1 — Main Topic (Light Brown Highlighted!) */}
              <button
                className={`sh-group-btn row-mode ${activeItem ? "active" : ""}`}
                onClick={async () => {
                  if (isDirect && item.path) {
                    setMobOpen(false);
                    const requestedFullscreen = item.path === "/pos" && requestPointOfSaleBrowserFullscreen();
                    if (window.__inventoryCanLeave && !(await window.__inventoryCanLeave("Leave page without saving?"))) {
                      if (requestedFullscreen) exitPointOfSaleBrowserFullscreen();
                      return;
                    }
                    router.push(item.path);
                  } else {
                    toggle(item.key);
                  }
                }}
                style={{ justifyContent: "space-between" }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      width: 18,
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {item.icon}
                  </span>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.label}
                  </span>
                </span>
                {!isDirect && (
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      opacity: 0.72,
                    }}
                  >
                    {isExpanded ? <IChevDown /> : <IChevRight />}
                  </span>
                )}
              </button>

              {/* Level 2 — Sub Topics (NO background highlight — indented tree + bold text) */}
              {!isDirect && item.children && (
                <div
                  className="sh-children"
                  style={{
                    maxHeight: isExpanded
                      ? `${item.children.reduce((height, cat) => height + 60 + cat.children.length * 76, 20)}px`
                      : "0px",
                    opacity: isExpanded ? 1 : 0,
                  }}
                >
                  <div className="sh-lvl2-list">
                    {item.children.map((cat: Category) => {
                      const catExpanded = !!expanded[cat.key];
                      const hasActiveLeaf = cat.children.some(
                        (leaf) => leaf.path
                          ? pathname === leaf.path
                          : leaf.reportId != null && pathname === `/reports/${leaf.reportId}`
                      );
                      return (
                        <div key={cat.key}>
                          <button
                            className={`sh-cat-btn ${hasActiveLeaf ? "has-active" : ""}`}
                            onClick={() => toggle(cat.key)}
                          >
                            <span className="sh-cat-chev">
                              {catExpanded ? <IChevDown /> : <IChevRight />}
                            </span>
                            <span
                              style={{
                                whiteSpace: "normal",
                                overflowWrap: "anywhere",
                                minWidth: 0,
                              }}
                            >
                              {cat.label}
                            </span>
                          </button>

                          {/* Level 3 — Report Names (NO background highlight — tree branch tick + regular text) */}
                          <div
                            className="sh-children"
                            style={{
                              maxHeight: catExpanded
                                ? `${cat.children.length * 76 + 12}px`
                                : "0px",
                              opacity: catExpanded ? 1 : 0,
                            }}
                          >
                            <div className="sh-lvl3-list">
                              {cat.children.map((leaf) => {
                                const active = leaf.path
                                  ? pathname === leaf.path
                                  : leaf.reportId != null && pathname === `/reports/${leaf.reportId}`;
                                return (
                                  <button
                                    key={leaf.key}
                                    className={`sh-leaf-btn ${active ? "active" : ""}`}
                                    onClick={async () => {
                                      if (leaf.path) {
                                        setMobOpen(false);
                                        if (window.__inventoryCanLeave && !(await window.__inventoryCanLeave("Leave page without saving?"))) return;
                                        router.push(leaf.path);
                                      } else {
                                        openReport(leaf.label, leaf.reportId);
                                      }
                                    }}
                                    title={
                                      leaf.path || leaf.reportId
                                        ? leaf.label
                                        : `${leaf.label} (coming soon)`
                                    }
                                  >
                                    {active && (
                                      <span
                                        style={{
                                          color: "#684830",
                                          fontWeight: 900,
                                          fontSize: 12,
                                          lineHeight: 1,
                                          flexShrink: 0,
                                        }}
                                      >
                                        ›
                                      </span>
                                    )}
                                    <span
                                      style={{
                                        whiteSpace: "normal",
                                        overflowWrap: "anywhere",
                                        minWidth: 0,
                                      }}
                                    >
                                      {leaf.label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  /* ─────────── DESKTOP SIDEBAR ─────────── */
  const desktopExpanded = open && pathname !== "/pos";
  const W = desktopExpanded ? 248 : 64;

  const sidebar = pathname === "/pos" ? (
    <PosSidebarRail>{renderNavTree(false)}</PosSidebarRail>
  ) : (
    <aside
      className="sh-desktop"
      style={{
        width: W,
        minWidth: W,
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
        height: "100vh",
        background: "#FCF7F3",
        borderRight: "1px solid #E4D6BF",
        flexShrink: 0,
        overflow: "visible",
        zIndex: 20,
        transition:
          "width 0.24s cubic-bezier(.4,0,.2,1),min-width 0.24s cubic-bezier(.4,0,.2,1),background-color 0.4s ease,border-color 0.4s ease",
      }}
    >
      {/* Logo */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          padding: desktopExpanded ? "14px 14px 4px" : "14px 0 4px",
          flexShrink: 0,
        }}
      >
        <Image
          src="/millamirissa.png"
          alt="Mila Mirissa"
          width={160}
          height={160}
          priority
          style={{
            objectFit: "contain",
            width: desktopExpanded ? 108 : 38,
            height: "auto",
          }}
        />
      </div>

      {renderNavTree(desktopExpanded)}
      <PoweredByEChef compact={!desktopExpanded} />

      {/* Grip is hidden on POS to keep the desktop rail icon-only there. */}
      {pathname !== "/pos" && (
        <div className="sh-grip" onClick={() => setOpen((o) => !o)}>
          <div className="sh-grip-line" />
          <div className="sh-grip-line" />
          <div className="sh-grip-line" />
        </div>
      )}
    </aside>
  );

  /* ─────────── MOBILE SLIDE-OUT DRAWER (Top 3-Bars Trigger ONLY — NO Bottom Bar!) ─────────── */
  const mobileDrawer = (
    <>
      <div
        className={`sh-mob-backdrop ${mobOpen ? "open" : ""}`}
        onClick={() => setMobOpen(false)}
      />
      <aside className={`sh-mob-drawer ${mobOpen ? "open" : ""}`}>
        <div
          className="sh-mobile-drawer-head"
          style={{
            padding: "12px 14px 10px",
            borderBottom: "1px solid #E4D6BF",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <Image
            src="/millamirissa.png"
            alt="Mila Mirissa"
            width={120}
            height={120}
            style={{ objectFit: "contain", width: 88, height: "auto" }}
          />
          <button
            type="button"
            onClick={() => setMobOpen(false)}
            aria-label="Close menu"
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              border: "1px solid #E4D6BF",
              background: "#ffffff",
              color: "#45301D",
              fontSize: 15,
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ✕
          </button>
        </div>

        {renderNavTree(true)}
        <PoweredByEChef />
      </aside>
    </>
  );

  return (
    <div className={`sh-shell${pathname === "/ai-assistant" ? " assistant-shell" : ""}${pathname === "/pos" ? " pos-shell" : ""}`} style={{ display: "flex", minHeight: "100vh", background: "#FCF7F3" }}>
      <style>{SHELL_CSS}</style>
      <style>{ASSISTANT_SHELL_CSS}</style>
      <style>{`@media screen {
        .sh-main-body :where(button,input,select,textarea,a):focus-visible, .sh-desktop :where(button,a):focus-visible, .sh-mobile :where(button,a):focus-visible { outline: 3px solid #b37e4c; outline-offset: 2px; }
        .sh-main-body :where(button):disabled { cursor: not-allowed; }
        .sh-main-body :where(table) { font-variant-numeric: tabular-nums; }
        .sh-main-body :where(button,input,select,textarea) { font-family: inherit; }
        .sh-main-body :where(input:not([type=checkbox]):not([type=radio]),select,textarea) { max-width: 100%; box-sizing: border-box; }
      }`}</style>
      <InventoryEnterNavigation/>
      {themeFade > 0 && <div key={themeFade} className="sh-theme-fade" aria-hidden="true" />}

      {sidebar}
      {mobileDrawer}

      {/* Main content area */}
      <main
        className={`sh-main-body${pathname === "/pos" ? " pos-main-body" : ""}`}
        style={{
          flex: 1,
          minWidth: 0,
          background: "#FCF7F3",
          color: "#45301D",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <UserBar user={userInfo} onOpenMobileMenu={() => setMobOpen(true)} showPosTitle={pathname === "/pos"} />
        <WebPermissionsContext.Provider value={webPermissions}><ReportPermissionsContext.Provider value={reportPermissions}>{children}</ReportPermissionsContext.Provider></WebPermissionsContext.Provider>
      </main>

      {/* Date range modal */}
      <DateRangeModal
        open={modal != null}
        title={modal?.title ?? ""}
        linked={modal?.reportId != null}
        filter={modal?.filter}
        onClose={() => setModal(null)}
        onApply={async (from, to, loc, extra) => {
          if (window.__inventoryCanLeave && !(await window.__inventoryCanLeave("Leave page without saving?"))) return;
          const id = modal?.reportId;
          setModal(null);
          if (id)
            router.push(
              `/reports/${id}?from=${from}&to=${to}${
                loc ? `&loc=${encodeURIComponent(loc)}` : ""
              }${
                extra && extra.value
                  ? `&${extra.param}=${encodeURIComponent(extra.value)}`
                  : ""
              }`
            );
        }}
      />
    </div>
  );
}

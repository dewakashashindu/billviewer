"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { getPosTableConfigurationDataAction, type PosTableConfigurationGroup, type PosTableConfigurationRecord } from "@/app/actions/posTableConfiguration";
import { getPosPaymentModesAction } from "@/app/actions/posPaymentModes";
import type { MenuLevelNode, PosComboType, PosMenuItem } from "@/lib/menuTypes";
import { calculateForwardTotal, type ForwardCalculationConfig, type ForwardCalculationResult } from "@/lib/forwardCalculation";
import type { LiveOrder } from "@/lib/orderService";
import OrderNotepad from "@/components/pos/notepad/OrderNotepad";
import DiningSetupScreen from "@/components/pos/notepad/DiningSetupScreen";
import PosReprintWorkflow from "@/components/pos/PosReprintWorkflow";
import {
  createEmptyNotepadRow,
  isEmptyNotepadRow,
  type DiningSetupDraft,
  type NotepadFocus,
  type NotepadRow,
  type NotepadView,
} from "@/components/pos/notepad/types";

type ServiceType = "Take Away" | "Dining" | "Pick Up" | "Delivery";
const serviceModeCode: Record<ServiceType, string> = { Dining: "DI", "Take Away": "TA", Delivery: "DL", "Pick Up": "PU" };
type PaymentMethod = string;
type PaymentModeOption = { code: PaymentMethod; label: string; isCash: boolean; defLoad: boolean; oneOff: boolean; complimentary: boolean; remarksNeed: boolean };
type PaymentAmounts = Record<PaymentMethod, number>;
type PaymentBillType = "Standard" | "Cost" | "Complimentary";
type PaymentGuestType = "Standard Guest" | "VAT Free";
type PaymentCustomerMode = "credit" | "non-credit";
type PaymentCreditCustomer = { cusCode: string; cusName: string; address: string; phone: string; email: string; disPre: number; creditValue: number | null; usedCredit: number | null };
type PaymentItemDiscountOverride = { percentage: number; remark: string };
type PaymentItemDiscountEdit = { orderId: string; lineId: string; itemName: string; basePercentage: number; percentage: string; remark: string };
type PaymentKeypadTarget = { kind: "payment"; method: PaymentMethod } | { kind: "discount-value" } | { kind: "discount-percent" };
type SettlementSuccess = { billNo: string; amount: number; reference: string; isClosing: boolean };
type PrintDocumentKind = "customer" | "settlement" | null;
type SettlementPrintData = {
  billNo: string;
  order: PosOrder;
  billType: PaymentBillType;
  locationName: string;
  cashierName: string;
  gross: number;
  itemDiscountTotal: number;
  billDiscount: number;
  itemDiscounts: Array<{ lineId: string; amount: number; unitPrice: number; gross: number }>;
  discount: number;
  netTotal: number;
  deliveryCharge: number;
  taxes: Array<{ name: string; amount: number }>;
  payments: Array<{ label: string; amount: number }>;
};
type ModalName = "quantity" | "open-item" | "set-menu" | "tables" | "customer" | "stewards" | "pax" | "qr-orders" | null;
type PosSection = "registration" | "orders";
type OrderPanelTab = "current" | "previous";
type OrderStatus = "Preparing" | "Ready" | "Completed";
type Product = PosMenuItem;
type ComboSelection = {
  plate: number;
  comboTypeCode: string;
  comboTypeName: string;
  itemId: string;
  itemName: string;
  price: number;
};
type ComboRemark = { plate: number; remark: string };
type ComboTypeGroup = PosComboType & { items: Product[] };
type CartLineOptions = {
  unitPrice?: number;
  openItm?: "Y";
  openItemDes?: string;
  isSetMenu?: boolean;
  comboSelections?: ComboSelection[];
  comboRmks?: ComboRemark[];
  people?: string[];
};

type CartLine = {
  id: string;
  product: Product;
  qty: number;
  unitPrice: number;
  remark: string;
  openItm?: "Y";
  openItemDes?: string;
  isSetMenu?: boolean;
  comboSelections?: ComboSelection[];
  comboRmks?: ComboRemark[];
  people?: string[];
};

const distinctCartItemCount = (lines: CartLine[]) => new Set(lines.map((line) =>
  line.openItm === "Y"
    ? `OPEN:${(line.openItemDes || line.product.name || line.id).trim().toLocaleUpperCase()}`
    : line.product.id.trim().toLocaleUpperCase(),
)).size;

const forwardLinesFromCart = (lines: CartLine[], menuItems: Product[]) => lines.map((line) => {
  const item = menuItems.find((candidate) => candidate.id.trim().toUpperCase() === line.product.id.trim().toUpperCase());
  const discountedItem = item?.discountedItem ?? line.product.discountedItem ?? false;
  const percentage = discountedItem ? Math.min(100, Math.max(0, Number(item?.itemDiscountPercentage ?? line.product.itemDiscountPercentage ?? 0) || 0)) : 0;
  const gross = Math.max(0, line.qty * line.unitPrice);
  const discount = percentage > 0 ? Math.round(Number((gross * percentage / 100 * 100).toPrecision(15))) / 100 : 0;
  return {
    itemCode: line.product.id,
    gross,
    discount,
    exclSerChg: item?.exclSerChg ?? line.product.exclSerChg ?? false,
  };
});

type CustomerDetails = {
  phone: string;
  name: string;
  address: string;
  remarks: string;
  time: string;
  customerRemarks: string;
  behaviour: number;
};

type PaxDraft = { local: string; foreign: string };
type TableCapacityApproval = { tableContext: string; paxCount: number; capacity: number };
type PendingUndersizedTable = { areaName: string; table: TableLayoutPoint; capacity: number; paxCount: number };

type TouchKeyboardField = HTMLInputElement | HTMLTextAreaElement;
type TouchKeyboardMode = "text" | "numeric" | "decimal" | "tel";

type Steward = {
  id: string;
  name: string;
  picture: string | null;
};

type HoldUpsSourceGroup = { tableNo: string; orderDay: string; cutoff: string };

type PosOrder = {
  id: string;
  splitGroupId?: string;
  holdUpsSources?: HoldUpsSourceGroup[];
  traceNo?: number;
  slipRefNo?: number;
  reference: string;
  serviceType: ServiceType;
  time: string;
  steward: Steward;
  lines: CartLine[];
  total: number;
  items: number;
  status: OrderStatus;
  tableContext: string;
  tableGroupId?: string;
  localPax: number;
  foreignPax: number;
  paxNames: Record<string, string>;
  paxColors: Record<string, number>;
  paxPhotos: Record<string, string>;
  capacityOverride: TableCapacityApproval | null;
  customer: CustomerDetails;
};

type ServiceSwitchSnapshot = {
  serviceType: ServiceType;
  areaName: string;
  selectedTable: string;
  localPaxCount: number;
  foreignPaxCount: number;
  paxNames: Record<string, string>;
  paxColors: Record<string, number>;
  paxPhotos: Record<string, string>;
  capacityOverride: TableCapacityApproval | null;
  paxDraft: PaxDraft;
  diningSetupInProgress: boolean;
  selectedMapTable: string;
  steward: string;
  customer: CustomerDetails;
  customerDraft: CustomerDetails;
  cart: CartLine[];
  selectedLineId: string | null;
  addedQrOrderKeys: Set<string>;
  orderStatus: string;
  activeSection: PosSection;
  orderPanelTab: OrderPanelTab;
  orderPanelOpen: boolean;
  editingOrderId: string | null;
  editingReference: string;
  itemRemark: string;
};

const EMPTY_CUSTOMER: CustomerDetails = {
  phone: "",
  name: "",
  address: "",
  remarks: "",
  time: "",
  customerRemarks: "",
  behaviour: 0,
};

const CATEGORY_FILTERS = [
  { value: "All", label: "All Items" },
  { value: "Beverage", label: "Beverage" },
  { value: "FastMoving", label: "Fast Moving Items" },
  { value: "Food", label: "Food" },
  { value: "Other", label: "Other" },
  { value: "Siga", label: "Siga" },
] as const;
type CategoryFilter = (typeof CATEGORY_FILTERS)[number]["value"];

const POS_OPTION_GROUPS = [
  {
    title: "Order tools",
    tone: "order",
    actions: [
      { label: "Merge", icon: "⧉", description: "Join tables or bills" },
      { label: "Split", icon: "⫮", description: "Divide a bill" },
      { label: "Table Transfer", icon: "⇄", description: "Move an order to another table" },
      { label: "Steward Transfer", icon: "♙", description: "Hand an order to another steward" },
      { label: "Void Items/Bill", icon: "⌫", description: "Cancel items or a whole bill" },
      { label: "Reprint", icon: "▤", description: "Print a bill again" },
      { label: "Change Order Mode", icon: "⇆", description: "Dine-in, takeaway or delivery" },
      { label: "PDR Reservation", icon: "▣", description: "Private dining reservation" },
    ],
  },
  {
    title: "Cash and payments",
    tone: "payments",
    actions: [
      { label: "Sign Off Slip", icon: "✓", description: "Close out a slip" },
      { label: "Cash IN/OUT", icon: "¤", description: "Record cash movements" },
      { label: "Advance Payment", icon: "▣", description: "Take a deposit" },
    ],
  },
  {
    title: "Reports and setup",
    tone: "setup",
    actions: [
      { label: "Performance Report", icon: "▥", description: "Sales and staff numbers" },
      { label: "Table Configuration", icon: "▦", description: "Edit the floor layout" },
      { label: "Printer Registration", icon: "▧", description: "Connect a printer" },
      { label: "Clear Driver Printing", icon: "⊘", description: "Reset the print queue" },
    ],
  },
] as const;

const POS_OPTION_ACTION_COUNT = POS_OPTION_GROUPS.reduce((total, group) => total + group.actions.length, 0);

type MenuCategoryBucket = Exclude<CategoryFilter, "All" | "FastMoving">;

const getCategoryBucket = (category: string): MenuCategoryBucket => {
  const value = category.trim().toLocaleUpperCase().replace(/[^A-Z0-9]/g, "");
  if (["F", "FOOD", "FOODS"].includes(value)) return "Food";
  if (["B", "BEVERAGE", "BEVERAGES", "DRINK", "DRINKS"].includes(value)) return "Beverage";
  if (["S", "SIGA"].includes(value)) return "Siga";
  return "Other";
};

const getCategoryLabel = (category: CategoryFilter) =>
  CATEGORY_FILTERS.find((filter) => filter.value === category)?.label ?? "All Items";

const compareMenuNames = (left: string, right: string) =>
  left.localeCompare(right, undefined, { sensitivity: "base", numeric: true });

type TableShape = "round" | "square" | "rect" | "long";
type TableLayoutPoint = {
  tableNo: string;
  x: number;
  y: number;
  shape: TableShape;
  chairs: number;
  vacant: boolean;
  reserved: boolean;
};
type DiningArea = {
  groupId: string;
  name: string;
  count: number;
  outline: "room";
  fixture: string;
  autoGrid: boolean;
  boardHeight: number;
  layout: readonly TableLayoutPoint[];
};

const SAMPLE_HISTORY = [
  { invoice: "INV-1042", amount: 6450, date: "02 Dec 2026", visits: 4 },
  { invoice: "INV-0988", amount: 2550, date: "20 Nov 2026", visits: 3 },
];

const CASH_DENOMINATIONS = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, .5, .25] as const;
const EMPTY_PAYMENT_AMOUNTS: PaymentAmounts = {};

const getPaymentModeDisplay = (code: PaymentMethod, modes: readonly PaymentModeOption[]) =>
  modes.find((mode) => mode.code === code)
  ?? { code, label: code || "Payment mode", isCash: false, defLoad: false, oneOff: false, complimentary: false, remarksNeed: false };

const paymentModeGlyph = (mode: PaymentModeOption) => {
  if (mode.isCash) return "¤";
  const initials = mode.label.trim().split(/\s+/).filter(Boolean).map((word) => word[0]).join("");
  return (initials || mode.label.slice(0, 2)).toLocaleUpperCase().slice(0, 2);
};

const money = (value: number) =>
  `Rs. ${Number(value || 0).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const cartLineName = (line: CartLine) =>
  line.openItm === "Y" ? line.openItemDes || line.product.name : line.product.name;

const cartLineAmount = (line: CartLine) =>
  line.unitPrice * line.qty + (line.comboSelections ?? []).reduce((sum, selection) => sum + selection.price, 0);

const cloneCartLine = (line: CartLine): CartLine => ({
  ...line,
  product: { ...line.product, levels: line.product.levels.map((level) => ({ ...level })) },
  ...(line.comboSelections ? { comboSelections: line.comboSelections.map((selection) => ({ ...selection })) } : {}),
  ...(line.comboRmks ? { comboRmks: line.comboRmks.map((entry) => ({ ...entry })) } : {}),
  ...(line.people ? { people: [...line.people] } : {}),
});

const cartLineMergeKey = (line: CartLine) => JSON.stringify([
  line.product.id.trim().toLocaleUpperCase(),
  Number(line.unitPrice.toFixed(2)),
  line.remark.trim().toLocaleLowerCase(),
  line.isSetMenu === true,
  (line.comboSelections ?? []).map((selection) => [
    selection.plate,
    selection.comboTypeCode,
    selection.itemId,
    Number(selection.price.toFixed(2)),
  ]),
  (line.comboRmks ?? []).map((entry) => [entry.plate, entry.remark.trim().toLocaleLowerCase()]),
  (line.people ?? []).map((person) => person.trim().toLocaleUpperCase()).sort(),
]);

const regularCartLineId = (productId: string, remark: string, people: string[] = []) =>
  `${productId}::${remark.trim().toLocaleLowerCase() || "no-remark"}${people.length ? `::${people.slice().sort().join("-")}` : ""}`;

const previousOrderLineMergeKey = (line: CartLine) => JSON.stringify([
  cartLineMergeKey(line),
  line.openItm === "Y",
  (line.openItemDes ?? "").trim().toLocaleLowerCase(),
]);

const sentLineMergeKey = (line: CartLine): string | null =>
  line.openItm === "Y" ? null : cartLineMergeKey(line);

const maxPersonNumber = (people: string[]) => people.reduce((maximum, person) => {
  const match = person.trim().match(/^P(\d+)$/i);
  return Math.max(maximum, match ? Number(match[1]) || 0 : 0);
}, 0);

const maxAssignedPersonNumber = (lines: CartLine[]) => lines.reduce(
  (maximum, line) => Math.max(maximum, maxPersonNumber(line.people ?? [])),
  0,
);

const paxToneClass = (person: string) => {
  const number = Number(person.match(/^P(\d+)$/i)?.[1] ?? 1);
  return `pos-pax-tone-${((Math.max(1, number) - 1) % 8) + 1}`;
};

const paxDisplayLabel = (person: string, names: Record<string, string> = {}) => {
  const name = names[person]?.trim();
  return name ? `${person} · ${name}` : person;
};

const mergeTicketLines = (previous: CartLine[], additions: CartLine[]): CartLine[] => {
  const merged = previous.map(cloneCartLine);
  additions.forEach((addition) => {
    const key = sentLineMergeKey(addition);
    const matchIndex = key === null ? -1 : merged.findIndex((line) => sentLineMergeKey(line) === key);
    if (matchIndex >= 0) {
      merged[matchIndex] = { ...merged[matchIndex], qty: merged[matchIndex].qty + addition.qty };
    } else {
      merged.push(cloneCartLine(addition));
    }
  });
  return merged;
};

// ── Orders loaded from dbo.Tbl_HoldUps (GET /api/pos/holdups) ──────────────
type HoldUpsOrderLineDto = {
  itemCode: string;
  itemDes: string;
  qty: number;
  unitPrice: number;
  itmCost: number;
  kotBot: string;
  openItm: string;
  openItemDes: string;
  setMenu: number;
  people: string[];
};

type HoldUpsOrderDto = {
  id: string;
  reference: string;
  serviceType: string;
  time: string;
  stewardId: string;
  stewardName: string;
  tableContext: string;
  tableGroupId: string;
  localPax: number;
  foreignPax: number;
  paxAssignments: Record<string, string>;
  paxColors: Record<string, number>;
  paxImages: Record<string, string>;
  total: number;
  items: number;
  sourceGroups: HoldUpsSourceGroup[];
  traceNo: number;
  slipRefNo: number;
  lines: HoldUpsOrderLineDto[];
};

/** Fetch open tickets from HoldUps and map them into PosOrder cards. */
async function fetchHoldUpsOrders(): Promise<PosOrder[] | null> {
  try {
    const response = await fetch("/api/pos/holdups");
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload?.ok || !Array.isArray(payload.orders)) return null;
    return (payload.orders as HoldUpsOrderDto[]).map((dto): PosOrder => {
      const rawLines: CartLine[] = dto.lines.map((line, index) => ({
        id: `${dto.id}-${index}`,
        product: {
          id: line.itemCode,
          name: line.itemDes,
          price: line.unitPrice,
          cost: line.itmCost,
          kotBot: line.kotBot,
          category: "O",
          levels: [],
          description: "",
          available: true,
          fastMoving: false,
          imageUrl: null,
          listOrder: 0,
          askForPrice: false,
          setMenu: line.setMenu === 1,
          comboItem: false,
          comboTypeCode: "",
        },
        qty: line.qty,
        unitPrice: line.unitPrice,
        remark: "",
        openItm: line.openItm === "Y" ? "Y" : undefined,
        openItemDes: line.openItemDes || undefined,
        isSetMenu: line.setMenu === 1 || undefined,
        people: Array.isArray(line.people) ? line.people : [],
      }));
      return {
        id: dto.id,
        reference: dto.reference,
        serviceType: dto.serviceType as ServiceType,
        time: dto.time,
        steward: { id: dto.stewardId, name: dto.stewardName, picture: null },
        lines: mergeTicketLines([], rawLines),
        total: dto.total,
        items: distinctCartItemCount(mergeTicketLines([], rawLines)),
        status: "Preparing",
        tableContext: dto.tableContext,
        tableGroupId: dto.tableGroupId,
        holdUpsSources: Array.isArray(dto.sourceGroups) ? dto.sourceGroups : [],
        traceNo: Number(dto.traceNo) || 0,
        slipRefNo: Number(dto.slipRefNo) || 0,
        localPax: dto.localPax,
        foreignPax: dto.foreignPax,
        paxNames: dto.paxAssignments,
        paxColors: dto.paxColors,
        paxPhotos: dto.paxImages,
        capacityOverride: null,
        customer: { ...EMPTY_CUSTOMER },
      };
    });
  } catch {
    return null;
  }
}

/**
 * HoldUps is the source of truth for what is still open. In-session copies
 * win by reference so customer/pax/steward details collected in this session
 * survive the merge; anything the database no longer returns disappears.
 */
/** Day part of an order's identity: holdup ids end with YYYY-MM-DD; session orders are today's. */
const holdUpsOrderDay = (order: PosOrder): string => {
  const suffix = order.id.slice(-10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(suffix)) return suffix;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function mergeHoldUpsOrders(current: PosOrder[], loaded: PosOrder[], sessionKeptOrderIds: ReadonlySet<string> = new Set()): PosOrder[] {
  // Match per reference + day: the same TableNo (or TA/PU/DL number) can be
  // open on different days, and mapping two loaded orders onto one session
  // copy would duplicate React keys.
  const byKey = new Map<string, PosOrder>();
  for (const order of current) {
    if (order.reference) {
      const key = `${order.reference}::${holdUpsOrderDay(order)}`;
      if (!byKey.has(key)) byKey.set(key, order);
    }
  }
  const merged = loaded.map((order) => {
    const currentOrder = byKey.get(`${order.reference}::${holdUpsOrderDay(order)}`);
    return currentOrder ? { ...currentOrder, holdUpsSources: order.holdUpsSources } : order;
  });
  const mergedIds = new Set(merged.map((order) => order.id));
  const sessionOnlyOrders = current.filter((order) => (order.splitGroupId || sessionKeptOrderIds.has(order.id)) && !mergedIds.has(order.id));
  return [...merged, ...sessionOnlyOrders];
}

/** Highest numeric suffix of `PREFIX00001`-style references (e.g. PU, DL, TA). */
const maxReferenceSequence = (orders: PosOrder[], prefix: string): number => {
  let maximum = 0;
  for (const order of orders) {
    const match = order.reference.match(new RegExp(`^${prefix}(\\d{1,7})$`));
    if (match) maximum = Math.max(maximum, Number(match[1]) || 0);
  }
  return maximum;
};

const comboDraftKey = (plate: number, comboTypeCode: string) => `${plate}::${comboTypeCode}`;

const toggleRemarkSuggestion = (current: string, suggestion: string) => {
  const notes = current.split(";").map((note) => note.trim()).filter(Boolean);
  const match = notes.findIndex((note) => note.toLocaleLowerCase() === suggestion.toLocaleLowerCase());
  if (match >= 0) notes.splice(match, 1);
  else notes.push(suggestion);
  return notes.join("; ");
};

const hasRemarkSuggestion = (current: string, suggestion: string) =>
  current.split(";").some((note) => note.trim().toLocaleLowerCase() === suggestion.toLocaleLowerCase());

const tableLabel = (tableNo: string) => tableNo.trim();

const normalizedTableNo = (value: string) => {
  const compact = value.trim().toLocaleUpperCase().replace(/^TABLE\s*/, "").replace(/[^A-Z0-9]/g, "");
  const withoutPrefix = compact.startsWith("T") ? compact.slice(1) : compact;
  return withoutPrefix.replace(/^0+(?=\d)/, "") || withoutPrefix;
};

const normalizedTableGroup = (value: string) => value.trim().toLocaleUpperCase().replace(/[^A-Z0-9]/g, "");

const tableSeatCapacity = (
  tableContext: string,
  records: PosTableConfigurationRecord[],
  layoutFallback: number,
) => {
  const [tableNo = "", groupLabel = ""] = tableContext.split(" · ");
  const tableKey = normalizedTableNo(tableNo);
  const matches = records.filter((record) => normalizedTableNo(record.tableNo) === tableKey);
  const groupIdHint = groupLabel.match(/\[([^\]]+)\]\s*$/)?.[1] ?? "";
  const groupName = groupIdHint ? groupLabel.replace(/\s*\[[^\]]+\]\s*$/, "").trim() : groupLabel;
  const normalizedGroup = normalizedTableGroup(groupName);
  const normalizedGroupId = normalizedTableGroup(groupIdHint);
  const record = matches.find((candidate) => groupIdHint
    ? normalizedTableGroup(candidate.groupId) === normalizedGroupId
    : [candidate.groupName, candidate.tableGroup, candidate.groupId]
      .some((group) => group && normalizedTableGroup(group) === normalizedGroup),
  ) ?? (matches.length === 1 ? matches[0] : undefined);
  const databaseCapacity = record?.seatingCapacity;
  if (databaseCapacity !== null && databaseCapacity !== undefined && Number.isFinite(databaseCapacity) && databaseCapacity >= 0) {
    return Math.floor(databaseCapacity);
  }
  return Math.max(0, Math.floor(layoutFallback || 0));
};

const qrOrderKey = (order: LiveOrder) =>
  `${order.locCode ?? ""}|${order.invoiceNo}|${order.orderNo ?? ""}`;

function timeSince(iso: string): string {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return "Time unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  return `${Math.floor(hours / 24)} day${Math.floor(hours / 24) === 1 ? "" : "s"} ago`;
}

function Icon({
  name,
  size = 18,
}: {
  name: "plate" | "search" | "plus" | "minus" | "trash" | "close" | "cart" | "arrow" | "table" | "refresh" | "check" | "clock" | "home";
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  const paths: Record<typeof name, ReactNode> = {
    plate: <><path d="M3 12h18M5 12a7 7 0 0 0 14 0" /><path d="M7 8h.01M12 6h.01M17 8h.01M6 19h12" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    minus: <path d="M5 12h14" />,
    trash: <><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14" /><path d="M9 7V4h6v3" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    cart: <><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 8H6" /><circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>,
    arrow: <><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></>,
    table: <><rect x="3" y="4" width="18" height="8" rx="2" /><path d="M5 12v8m14-8v8M8 8h.01M12 8h.01M16 8h.01" /></>,
    refresh: <><path d="M20 7v5h-5" /><path d="M4.8 9A7.5 7.5 0 0 1 18 6l2 2M4 17v-5h5" /><path d="M19.2 15A7.5 7.5 0 0 1 6 18l-2-2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  };

  return <svg {...common}>{paths[name]}</svg>;
}

function StewardAvatar({ person }: { person: Steward | null }) {
  return (
    <span className={`pos-person-avatar ${person?.picture ? "has-photo" : "is-placeholder"}`} aria-hidden="true">
      {person?.picture ? (
        <Image src={person.picture} alt="" width={48} height={48} unoptimized />
      ) : (
        <svg viewBox="0 0 48 48" focusable="false">
          <circle cx="24" cy="24" r="23" fill="#E7E9EC" />
          <circle cx="24" cy="18" r="8" fill="#9BA2AA" />
          <path d="M8.5 43c1.8-8.2 7.7-13 15.5-13s13.7 4.8 15.5 13" fill="#9BA2AA" />
        </svg>
      )}
    </span>
  );
}

function ModalFrame({
  title,
  description,
  onClose,
  className = "",
  fullScreen = false,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  className?: string;
  fullScreen?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`pos-modal-backdrop ${fullScreen ? "is-fullscreen" : ""}`}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        className={`pos-modal ${className} ${fullScreen ? "pos-modal-fullscreen" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pos-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="pos-modal-header">
          <div>
            <h2 id="pos-modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button className="pos-icon-button" type="button" onClick={onClose} aria-label="Close dialog">
            <Icon name="close" size={16} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

const TOUCH_KEYBOARD_PREFERENCE = "mila-pos-on-screen-keyboard";

const isTouchKeyboardField = (target: EventTarget | null): target is TouchKeyboardField => {
  if (target instanceof HTMLTextAreaElement) return !target.disabled && !target.readOnly;
  if (!(target instanceof HTMLInputElement)) return false;
  return !target.disabled && !target.readOnly && ["text", "search", "tel", "number", "email", "url", "password"].includes(target.type.toLowerCase());
};

const getTouchKeyboardMode = (field: TouchKeyboardField): TouchKeyboardMode => {
  const type = field instanceof HTMLInputElement ? field.type.toLowerCase() : "text";
  const inputMode = (field.dataset.posOriginalInputMode ?? field.getAttribute("inputmode") ?? "").toLowerCase();
  if (type === "tel" || inputMode === "tel") return "tel";
  if (inputMode === "numeric") return "numeric";
  if (type === "number" || inputMode === "decimal") return "decimal";
  return "text";
};

function TouchKeyboard({
  mode,
  multiline,
  fieldLabel,
  shifted,
  symbols,
  onKey,
  onClose,
}: {
  mode: TouchKeyboardMode;
  multiline: boolean;
  fieldLabel: string;
  shifted: boolean;
  symbols: boolean;
  onKey: (key: string) => void;
  onClose: () => void;
}) {
  const alphaRows = symbols
    ? ["!@#$%^&*()", "_+-=/:;'\"", "[]{}<>?\\|"]
    : ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
  const numberKeys = mode === "tel"
    ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", "+", "0", "Backspace"]
    : mode === "decimal"
      ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "0", ".", "Backspace"]
      : ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "Backspace"];
  const modeLabel = mode === "text" ? "QWERTY + number pad" : mode === "tel" ? "phone number pad" : "number pad";
  const renderKey = (label: string, action: string, extraClass = "") => (
    <button
      key={`${action}-${label}`}
      className={`pos-touch-key ${extraClass}`}
      type="button"
      aria-label={action === "Backspace" ? "Backspace" : action === "Space" ? "Space" : action === "Done" ? "Done" : action === "Enter" ? "New line" : label}
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => onKey(action)}
    >{label}</button>
  );

  return (
    <section className={`pos-touch-keyboard ${mode === "text" ? "" : "is-numeric-only"}`} role="group" aria-label={`On-screen keyboard for ${fieldLabel}`}>
      <header className="pos-touch-keyboard-header">
        <div><strong>POS Split Keyboard</strong><small>{fieldLabel} · {modeLabel}</small></div>
        <button className="pos-touch-keyboard-close" type="button" onPointerDown={(event) => event.preventDefault()} onClick={onClose} aria-label="Hide on-screen keyboard">Hide <span aria-hidden="true">×</span></button>
      </header>
      <div className="pos-touch-layout">
        {mode === "text" && (
          <div className="pos-touch-alpha" aria-label="Letter keys">
            <div className="pos-touch-key-row pos-touch-number-row">
              {Array.from("1234567890").map((key) => renderKey(key, key, "is-number"))}
            </div>
            {alphaRows.map((row, rowIndex) => (
              <div className={`pos-touch-key-row ${rowIndex === 1 ? "is-indent" : rowIndex === 2 ? "is-indent-wide" : ""}`} key={`alpha-row-${rowIndex}`}>
                {rowIndex === 2 && renderKey("⇧", "Shift", "is-utility is-wide")}
                {Array.from(row).map((key) => {
                  const value = symbols ? key : shifted ? key : key.toLowerCase();
                  return renderKey(value, value, "is-letter");
                })}
                {rowIndex === 2 && renderKey("⌫", "Backspace", "is-utility is-wide")}
              </div>
            ))}
            <div className="pos-touch-key-row pos-touch-bottom-row">
              {renderKey(symbols ? "ABC" : "?123", "Symbols", "is-utility is-wide")}
              {renderKey(",", ",", "is-small")}
              {renderKey("Space", "Space", "is-space")}
              {multiline ? renderKey("↵", "Enter", "is-small is-utility") : renderKey(".", ".", "is-small")}
              {renderKey("Done", "Done", "is-done")}
            </div>
          </div>
        )}
        <div className="pos-touch-pad" aria-label="Number and action keys">
          {numberKeys.map((key) => renderKey(key === "Backspace" ? "⌫" : key, key, key === "Backspace" ? "is-utility" : "is-number"))}
          {renderKey("Clear", "Clear", "is-clear")}
          {renderKey("Done", "Done", "is-done")}
        </div>
      </div>
    </section>
  );
}

export default function PosWorkspace() {
  const router = useRouter();
  const [category, setCategory] = useState<CategoryFilter>("All");
  const [search, setSearch] = useState("");
  const [menuSearchOpen, setMenuSearchOpen] = useState(false);
  const [activeMenuSuggestion, setActiveMenuSuggestion] = useState(0);
  const menuSearchInputRef = useRef<HTMLInputElement | null>(null);
  const menuSearchToggleRef = useRef<HTMLButtonElement | null>(null);
  const [selectedLevels, setSelectedLevels] = useState<MenuLevelNode[]>([]);
  const [selectedLevelNumber, setSelectedLevelNumber] = useState(1);
  const [menuItems, setMenuItems] = useState<Product[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState(false);
  const [menuReload, setMenuReload] = useState(0);
  const [qrOrders, setQrOrders] = useState<LiveOrder[]>([]);
  const [qrOrdersLoading, setQrOrdersLoading] = useState(true);
  const [qrOrdersError, setQrOrdersError] = useState("");
  const [addedQrOrderKeys, setAddedQrOrderKeys] = useState<Set<string>>(() => new Set());
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [itemRemark, setItemRemark] = useState("");
  const [diningPersonDraft, setDiningPersonDraft] = useState<string[]>([]);
  const [editingCartLineId, setEditingCartLineId] = useState<string | null>(null);
  const [openCartActionsLineId, setOpenCartActionsLineId] = useState<string | null>(null);
  const [openItemNameDraft, setOpenItemNameDraft] = useState("");
  const [openItemPriceDraft, setOpenItemPriceDraft] = useState("");
  const [comboTypes, setComboTypes] = useState<PosComboType[]>([]);
  const [comboTypesLoaded, setComboTypesLoaded] = useState(false);
  const [comboTypesError, setComboTypesError] = useState("");
  const [remarkSuggestions, setRemarkSuggestions] = useState<{ openItem: string[]; combo: string[] }>({ openItem: [], combo: [] });
  const [remarkSuggestionsLoading, setRemarkSuggestionsLoading] = useState(true);
  const [remarkSuggestionsError, setRemarkSuggestionsError] = useState("");
  const [remarkPickerOpen, setRemarkPickerOpen] = useState(false);
  const [remarkSearch, setRemarkSearch] = useState("");
  const itemRemarkInputRef = useRef<HTMLTextAreaElement | null>(null);
  const remarkPickerPanelRef = useRef<HTMLElement | null>(null);
  const remarkPickerToggleRef = useRef<HTMLButtonElement | null>(null);
  const [comboSelectionDraft, setComboSelectionDraft] = useState<Record<string, string>>({});
  const [comboRmksDraft, setComboRmksDraft] = useState<Record<number, string>>({});
  const [panelsReversed, setPanelsReversed] = useState(false);
  const [paymentPanelsReversed, setPaymentPanelsReversed] = useState(false);
  const [orderCardFullscreen, setOrderCardFullscreen] = useState(false);
  const [paymentFullscreen, setPaymentFullscreen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const regGripRef = useRef<HTMLDivElement | null>(null);
  const ordersLayoutRef = useRef<HTMLDivElement | null>(null);
  const ordGripRef = useRef<HTMLDivElement | null>(null);
  const paymentItemsGripRef = useRef<HTMLDivElement | null>(null);
  const paymentSummaryGripRef = useRef<HTMLDivElement | null>(null);
  const [serviceType, setServiceType] = useState<ServiceType>("Take Away");
  const [pendingServiceType, setPendingServiceType] = useState<ServiceType | null>(null);
  const serviceSwitchSnapshotRef = useRef<ServiceSwitchSnapshot | null>(null);
  const [areaName, setAreaName] = useState<string>("");
  const [selectedTable, setSelectedTable] = useState("");
  const [tableGroups, setTableGroups] = useState<PosTableConfigurationGroup[]>([]);
  const [tableRecords, setTableRecords] = useState<PosTableConfigurationRecord[]>([]);
  const [tableConfigurationError, setTableConfigurationError] = useState("");
  const [tableConfigurationLoading, setTableConfigurationLoading] = useState(true);
  const [tableConfigurationReload, setTableConfigurationReload] = useState(0);
  const [localPaxCount, setLocalPaxCount] = useState(1);
  const [foreignPaxCount, setForeignPaxCount] = useState(0);
  const [paxDraft, setPaxDraft] = useState<PaxDraft>({ local: "1", foreign: "0" });
  const [paxNames, setPaxNames] = useState<Record<string, string>>({});
  const [paxColors, setPaxColors] = useState<Record<string, number>>({});
  const [capacityOverride, setCapacityOverride] = useState<TableCapacityApproval | null>(null);
  const [pendingUndersizedTable, setPendingUndersizedTable] = useState<PendingUndersizedTable | null>(null);
  const [floorPaxKeypadTarget, setFloorPaxKeypadTarget] = useState<"local" | "foreign" | null>(null);
  const [floorPaxKeypadValue, setFloorPaxKeypadValue] = useState("");
  const [paxManagerOpen, setPaxManagerOpen] = useState(false);
  const [paxCameraTarget, setPaxCameraTarget] = useState<string | null>(null);
  const [pendingPaxCapture, setPendingPaxCapture] = useState<{ person: string; dataUrl: string } | null>(null);
  const [paxCameraError, setPaxCameraError] = useState("");
  const paxCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const paxCameraStreamRef = useRef<MediaStream | null>(null);
  const [paxNameDrafts, setPaxNameDrafts] = useState<Record<string, string>>({});
  const [paxColorDrafts, setPaxColorDrafts] = useState<Record<string, number | null>>({});
  const [paxPhotoDrafts, setPaxPhotoDrafts] = useState<Record<string, string>>({});
  const [paxPhotos, setPaxPhotos] = useState<Record<string, string>>({});
  const [diningSetupInProgress, setDiningSetupInProgress] = useState(false);
  const [selectedMapTable, setSelectedMapTable] = useState("");
  const [stewards, setStewards] = useState<Steward[]>([]);
  const [stewardsLoading, setStewardsLoading] = useState(true);
  const [stewardsError, setStewardsError] = useState("");
  const [stewardReload, setStewardReload] = useState(0);
  const [steward, setSteward] = useState("");
  const [stewardSearch, setStewardSearch] = useState("");
  const [customer, setCustomer] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [customerDraft, setCustomerDraft] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [takeawaySequence, setTakeawaySequence] = useState(23);
  const [pickupSequence, setPickupSequence] = useState(1);
  const [deliverySequence, setDeliverySequence] = useState(1);
  const [orderIdSequence, setOrderIdSequence] = useState(1);
  const [orderStatus, setOrderStatus] = useState("New");
  const [activeSection, setActiveSection] = useState<PosSection>("registration");
  // ── Order Notepad (full-screen paper sheet) ──
  const [notepadView, setNotepadView] = useState<NotepadView>("pos");
  const [notepadRows, setNotepadRows] = useState<NotepadRow[]>([createEmptyNotepadRow()]);
  const [notepadFocus, setNotepadFocus] = useState<NotepadFocus>(null);
  const [notepadSetupReturn, setNotepadSetupReturn] = useState<"pos" | "notepad">("pos");
  // ── Tbl_HoldUps KOT/BOT write ──
  const [kotSending, setKotSending] = useState(false);
  const [orderServiceFilter, setOrderServiceFilter] = useState<ServiceType>("Dining");
  const [ordersSearch, setOrdersSearch] = useState("");
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [mergeTablesOpen, setMergeTablesOpen] = useState(false);
  const [mergeServiceFilter, setMergeServiceFilter] = useState<"Dining" | "Take Away">("Dining");
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState<string | null>(null);
  const [mergePreviewOrderId, setMergePreviewOrderId] = useState<string | null>(null);
  const [mergeSourceOrderIds, setMergeSourceOrderIds] = useState<string[]>([]);
  const [mergeSourceOrderId, setMergeSourceOrderId] = useState("");
  const [mergeTablesLoading, setMergeTablesLoading] = useState(false);
  const [mergeTablesError, setMergeTablesError] = useState("");
  const mergedSourceOrderIdsRef = useRef<Set<string>>(new Set());
  const sessionKeptOrderIdsRef = useRef<Set<string>>(new Set());
  const [tableTransferOpen, setTableTransferOpen] = useState(false);
  const [tableTransferOrderId, setTableTransferOrderId] = useState<string | null>(null);
  const [tableTransferTarget, setTableTransferTarget] = useState("");
  const [tableTransferError, setTableTransferError] = useState("");
  const [tableTransferLoading, setTableTransferLoading] = useState(false);
  const [tableTransferSaving, setTableTransferSaving] = useState(false);
  const [stewardTransferOpen, setStewardTransferOpen] = useState(false);
  const [stewardTransferOrderId, setStewardTransferOrderId] = useState<string | null>(null);
  const [stewardTransferNewId, setStewardTransferNewId] = useState("");
  const [stewardTransferError, setStewardTransferError] = useState("");
  const [stewardTransferLoading, setStewardTransferLoading] = useState(false);
  const [stewardTransferPickerOpen, setStewardTransferPickerOpen] = useState(false);
  const [stewardTransferSearch, setStewardTransferSearch] = useState("");
  const [splitBillOpen, setSplitBillOpen] = useState(false);
  const [splitBillServiceFilter, setSplitBillServiceFilter] = useState<"Dining" | "Take Away">("Dining");
  const [splitBillOrderId, setSplitBillOrderId] = useState<string | null>(null);
  const [splitBillCount, setSplitBillCount] = useState(0);
  const [splitBillGuestGroups, setSplitBillGuestGroups] = useState<Record<string, number>>({});
  const [splitBillLineQuantities, setSplitBillLineQuantities] = useState<Record<string, Record<string, number>>>({});
  const [splitBillNames, setSplitBillNames] = useState<string[]>([]);
  const [splitBillNameIndex, setSplitBillNameIndex] = useState<number | null>(null);
  const [splitBillNameDraft, setSplitBillNameDraft] = useState("");
  const [splitBillError, setSplitBillError] = useState("");
  const [paymentOrderId, setPaymentOrderId] = useState<string | null>(null);
  const paymentOrderSelectorRef = useRef<HTMLDivElement>(null);
  const [settlementSubmitting, setSettlementSubmitting] = useState(false);
  const [customerSlipPrinting, setCustomerSlipPrinting] = useState(false);
  const [customerSlipRefNo, setCustomerSlipRefNo] = useState<number | null>(null);
  const [customerSlipLocationName, setCustomerSlipLocationName] = useState("");
  const [printDocumentKind, setPrintDocumentKind] = useState<PrintDocumentKind>(null);
  const [settlementPrintData, setSettlementPrintData] = useState<SettlementPrintData | null>(null);
  const [settlementSuccess, setSettlementSuccess] = useState<SettlementSuccess | null>(null);
  const settlementSuccessTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (settlementSuccessTimer.current !== null) window.clearTimeout(settlementSuccessTimer.current);
  }, []);
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintDocumentKind(null);
      setSettlementPrintData(null);
    };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, PaymentAmounts>>({});
  const [paymentMethodRowsByOrder, setPaymentMethodRowsByOrder] = useState<Record<string, PaymentMethod[]>>({});
  const [paymentModeOptions, setPaymentModeOptions] = useState<PaymentModeOption[]>([]);
  const [paymentModesStatus, setPaymentModesStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [paymentDiscounts, setPaymentDiscounts] = useState<Record<string, number>>({});
  const [paymentBreakdownExpanded, setPaymentBreakdownExpanded] = useState(false);
  const [paymentItemsModalOpen, setPaymentItemsModalOpen] = useState(false);
  const [paymentDeliveryCharges, setPaymentDeliveryCharges] = useState<Record<string, number>>({});
  const [forwardConfig, setForwardConfig] = useState<ForwardCalculationConfig | null>(null);
  const [forwardConfigMode, setForwardConfigMode] = useState<string>("");
  const [forwardConfigLoading, setForwardConfigLoading] = useState(false);
  const [forwardConfigError, setForwardConfigError] = useState("");
  const [forwardConfigReload, setForwardConfigReload] = useState(0);
  const [paymentBillTypes, setPaymentBillTypes] = useState<Record<string, PaymentBillType>>({});
  const [paymentGuestTypes, setPaymentGuestTypes] = useState<Record<string, PaymentGuestType>>({});
  const [paymentCustomerModes, setPaymentCustomerModes] = useState<Record<string, PaymentCustomerMode>>({});
  const [paymentCreditCustomers, setPaymentCreditCustomers] = useState<Record<string, PaymentCreditCustomer>>({});
  const [paymentItemDiscountOverrides, setPaymentItemDiscountOverrides] = useState<Record<string, Record<string, PaymentItemDiscountOverride>>>({});
  const [paymentItemDiscountEdit, setPaymentItemDiscountEdit] = useState<PaymentItemDiscountEdit | null>(null);
  const [creditCustomerModalOpen, setCreditCustomerModalOpen] = useState(false);
  const [creditCustomerModalOrderId, setCreditCustomerModalOrderId] = useState<string | null>(null);
  const [creditCustomerSearch, setCreditCustomerSearch] = useState("");
  const [creditCustomerRows, setCreditCustomerRows] = useState<PaymentCreditCustomer[]>([]);
  const [creditCustomerLoading, setCreditCustomerLoading] = useState(false);
  const [creditCustomerError, setCreditCustomerError] = useState("");
  const [paymentRemarks, setPaymentRemarks] = useState<Record<string, Partial<Record<PaymentMethod, string>>>>({});
  const [activePaymentMethod, setActivePaymentMethod] = useState<PaymentMethod>("");
  const [settledOrderIds, setSettledOrderIds] = useState<Set<string>>(() => new Set());
  const [mobilePaymentView, setMobilePaymentView] = useState<"orders" | "payment">("orders");
  const [paymentKeypadTarget, setPaymentKeypadTarget] = useState<PaymentKeypadTarget | null>(null);
  const [paymentKeypadValue, setPaymentKeypadValue] = useState("");
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingReference, setEditingReference] = useState("");
  const [isAddingMoreToExistingOrder, setIsAddingMoreToExistingOrder] = useState(false);
  const [modal, setModal] = useState<ModalName>(null);
  const [toast, setToast] = useState("");
  const [orderPanelOpen, setOrderPanelOpen] = useState(false);
  const [orderPanelTab, setOrderPanelTab] = useState<OrderPanelTab>("current");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reprintOpen, setReprintOpen] = useState(false);
  const closeReprintWorkflow = useCallback(() => setReprintOpen(false), []);
  const [onScreenKeyboardEnabled, setOnScreenKeyboardEnabled] = useState(false);
  const [keyboardTarget, setKeyboardTarget] = useState<TouchKeyboardField | null>(null);
  const [keyboardShifted, setKeyboardShifted] = useState(true);
  const [keyboardSymbols, setKeyboardSymbols] = useState(false);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const optionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const optionsScreenRef = useRef<HTMLElement | null>(null);
  const optionsCloseRef = useRef<HTMLButtonElement | null>(null);
  const toastTimer = useRef<number | null>(null);
  const qrRequestSequence = useRef(0);
  const cartLineSequence = useRef(0);
  const lastCartItemTapRef = useRef<{ lineId: string; timestamp: number } | null>(null);
  const lastTouchDoubleTapAtRef = useRef(0);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        setOnScreenKeyboardEnabled(window.localStorage.getItem(TOUCH_KEYBOARD_PREFERENCE) === "on");
      } catch {
        setOnScreenKeyboardEnabled(false);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (menuSearchOpen) menuSearchInputRef.current?.focus({ preventScroll: true });
  }, [menuSearchOpen]);

  useEffect(() => {
    if (!paxCameraTarget) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPaxCameraError("Camera access is unavailable here. Choose an image file instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        paxCameraStreamRef.current = stream;
        if (paxCameraVideoRef.current) {
          paxCameraVideoRef.current.srcObject = stream;
          await paxCameraVideoRef.current.play().catch(() => undefined);
        }
        setPaxCameraError("");
      } catch {
        setPaxCameraError("Camera permission was not granted or no camera was found. Choose an image file instead.");
      }
    };
    void startCamera();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (paxCameraStreamRef.current === stream) paxCameraStreamRef.current = null;
    };
  }, [paxCameraTarget]);

  useEffect(() => {
    let cancelled = false;
    const loadPaymentModes = async () => {
      try {
        const result = await getPosPaymentModesAction();
        if (cancelled) return;
        if (!result.success || !Array.isArray(result.data)) {
          setPaymentModesStatus("unavailable");
          return;
        }
        setPaymentModeOptions(result.data);
        setPaymentModesStatus("ready");
      } catch {
        if (!cancelled) setPaymentModesStatus("unavailable");
      }
    };
    void loadPaymentModes();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadTableCapacity = async () => {
      setTableConfigurationLoading(true);
      try {
        const result = await getPosTableConfigurationDataAction();
        if (!result.success || !result.data) {
          throw new Error(result.error || "Unable to load live table capacities.");
        }
        if (!cancelled) {
          setTableGroups(result.data.groups);
          setTableRecords(result.data.tables);
          setTableConfigurationError("");
        }
      } catch (error) {
        if (!cancelled) {
          setTableGroups([]);
          setTableRecords([]);
          setTableConfigurationError(error instanceof Error ? error.message : "Unable to load live table capacities.");
        }
      } finally {
        if (!cancelled) setTableConfigurationLoading(false);
      }
    };
    void loadTableCapacity();
    return () => { cancelled = true; };
  }, [tableConfigurationReload]);

  useEffect(() => {
    if (!tableGroups.length) {
      setAreaName("");
      return;
    }
    setAreaName((current) => tableGroups.some((group) => (group.groupName || group.groupId) === current)
      ? current
      : tableGroups[0].groupName || tableGroups[0].groupId);
  }, [tableGroups]);

  useEffect(() => {
    if (!onScreenKeyboardEnabled) return;
    const root = pageRef.current;
    if (!root) return;

    const adjustedFields = new Set<TouchKeyboardField>();
    const setInputModeNone = (field: TouchKeyboardField) => {
      if (!adjustedFields.has(field)) {
        field.dataset.posOriginalInputMode = field.getAttribute("inputmode") ?? "";
        adjustedFields.add(field);
      }
      field.setAttribute("inputmode", "none");
    };
    const prepareInputs = () => {
      root.querySelectorAll("input, textarea").forEach((element) => {
        if (isTouchKeyboardField(element)) setInputModeNone(element);
      });
    };
    const isKeyboardControl = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(".pos-touch-keyboard"));
    const handleFocusIn = (event: FocusEvent) => {
      if (isKeyboardControl(event.target)) return;
      const field = isTouchKeyboardField(event.target) ? event.target : null;
      if (field) {
        setInputModeNone(field);
        setKeyboardTarget(field);
        setKeyboardShifted(true);
        setKeyboardSymbols(false);
        window.requestAnimationFrame(() => field.scrollIntoView({ block: "center", behavior: "smooth" }));
      } else {
        setKeyboardTarget(null);
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (isKeyboardControl(event.target)) return;
      const field = isTouchKeyboardField(event.target) ? event.target : null;
      if (field) {
        setInputModeNone(field);
        setKeyboardTarget(field);
        setKeyboardShifted(true);
        setKeyboardSymbols(false);
        window.requestAnimationFrame(() => field.scrollIntoView({ block: "center", behavior: "smooth" }));
      } else {
        setKeyboardTarget(null);
      }
    };

    prepareInputs();
    const observer = new MutationObserver(prepareInputs);
    observer.observe(root, { childList: true, subtree: true });
    root.addEventListener("focusin", handleFocusIn, true);
    root.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      observer.disconnect();
      root.removeEventListener("focusin", handleFocusIn, true);
      root.removeEventListener("pointerdown", handlePointerDown, true);
      adjustedFields.forEach((field) => {
        const originalInputMode = field.dataset.posOriginalInputMode ?? "";
        if (originalInputMode) field.setAttribute("inputmode", originalInputMode);
        else field.removeAttribute("inputmode");
        delete field.dataset.posOriginalInputMode;
      });
    };
  }, [onScreenKeyboardEnabled]);

  const refreshQrOrders = useCallback(async (showLoading = false) => {
    const requestSequence = ++qrRequestSequence.current;
    if (showLoading) setQrOrdersLoading(true);
    try {
      const response = await fetch("/api/pos/qr-orders", { cache: "no-store" });
      const payload = await response.json().catch(() => null) as {
        ok?: boolean;
        data?: { orders?: unknown };
        error?: string;
      } | null;
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Unable to load waiting QR orders.");
      }
      if (!Array.isArray(payload.data?.orders)) {
        throw new Error("The QR-order response was invalid.");
      }
      if (requestSequence !== qrRequestSequence.current) return;
      setQrOrders(payload.data.orders as LiveOrder[]);
      setQrOrdersError("");
    } catch (error) {
      if (requestSequence !== qrRequestSequence.current) return;
      setQrOrdersError(error instanceof Error ? error.message : "Unable to load waiting QR orders.");
    } finally {
      if (requestSequence === qrRequestSequence.current) setQrOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refreshQrOrders(), 0);
    const timer = window.setInterval(() => void refreshQrOrders(), 30_000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
      qrRequestSequence.current += 1;
    };
  }, [refreshQrOrders]);

  useEffect(() => {
    let cancelled = false;
    const loadStewards = async () => {
      try {
        const response = await fetch("/api/pos/stewards", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { ok?: boolean; stewards?: unknown; error?: string } | null;
        if (!response.ok || payload?.ok !== true || !Array.isArray(payload.stewards)) {
          throw new Error(payload?.error || "Unable to load POS stewards.");
        }
        if (cancelled) return;
        const nextStewards = payload.stewards.flatMap((raw): Steward[] => {
          if (!raw || typeof raw !== "object") return [];
          const record = raw as Record<string, unknown>;
          const id = typeof record.userId === "string" ? record.userId.trim() : "";
          const name = typeof record.userName === "string" ? record.userName.trim() : "";
          if (!id || !name) return [];
          return [{
            id,
            name,
            picture: typeof record.picture === "string" && record.picture.startsWith("data:image/") ? record.picture : null,
          }];
        });
        setStewards(nextStewards);
        setSteward((current) => current && nextStewards.some((person) => person.id === current) ? current : "");
        setStewardsError(nextStewards.length ? "" : "No enabled GroupID 002 users were found for this location.");
      } catch (error) {
        if (!cancelled) {
          setStewards([]);
          setSteward("");
          setStewardsError(error instanceof Error ? error.message : "Unable to load POS stewards.");
        }
      } finally {
        if (!cancelled) setStewardsLoading(false);
      }
    };
    void loadStewards();
    return () => { cancelled = true; };
  }, [stewardReload]);

  useEffect(() => {
    let cancelled = false;
    const loadMenu = async () => {
      try {
        const response = await fetch("/api/pos/menu", { cache: "no-store" });
        if (!response.ok) throw new Error("MENU_UNAVAILABLE");
        const payload = await response.json() as { items?: unknown };
        if (!Array.isArray(payload.items)) throw new Error("INVALID_MENU_RESPONSE");
        if (!cancelled) {
          setMenuItems(payload.items as Product[]);
          setMenuError(false);
        }
      } catch {
        if (!cancelled) {
          setMenuItems([]);
          setMenuError(true);
        }
      } finally {
        if (!cancelled) setMenuLoading(false);
      }
    };
    void loadMenu();
    return () => { cancelled = true; };
  }, [menuReload]);

  useEffect(() => {
    let cancelled = false;
    const loadComboTypes = async () => {
      try {
        const response = await fetch("/api/pos/combo-types", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { ok?: boolean; comboTypes?: unknown } | null;
        if (!response.ok || payload?.ok !== true || !Array.isArray(payload.comboTypes)) {
          throw new Error("Unable to load combo types.");
        }
        if (!cancelled) {
          setComboTypes(payload.comboTypes as PosComboType[]);
          setComboTypesError("");
        }
      } catch (error) {
        if (!cancelled) setComboTypesError(error instanceof Error ? error.message : "Unable to load combo types.");
      } finally {
        if (!cancelled) setComboTypesLoaded(true);
      }
    };
    const loadRemarkSuggestions = async () => {
      try {
        const response = await fetch("/api/pos/order-descriptions", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as {
          ok?: boolean;
          error?: string;
          suggestions?: { openItem?: unknown; combo?: unknown };
        } | null;
        if (!response.ok || payload?.ok !== true || !Array.isArray(payload.suggestions?.openItem) || !Array.isArray(payload.suggestions?.combo)) {
          throw new Error(payload?.error || "Unable to load remark suggestions.");
        }
        if (!cancelled) {
          setRemarkSuggestions({
            openItem: payload.suggestions.openItem.filter((value): value is string => typeof value === "string"),
            combo: payload.suggestions.combo.filter((value): value is string => typeof value === "string"),
          });
          setRemarkSuggestionsError("");
        }
      } catch (error) {
        if (!cancelled) {
          setRemarkSuggestions({ openItem: [], combo: [] });
          setRemarkSuggestionsError(error instanceof Error ? error.message : "Unable to load remark suggestions.");
        }
      } finally {
        if (!cancelled) setRemarkSuggestionsLoading(false);
      }
    };
    void loadComboTypes();
    void loadRemarkSuggestions();
    return () => { cancelled = true; };
  }, []);

  const activeCategory: CategoryFilter = CATEGORY_FILTERS.some((filter) => filter.value === category) ? category : "All";
  const activeCategoryLabel = getCategoryLabel(activeCategory);
  const categoryItems = useMemo(() => menuItems.filter((item) => {
    if (activeCategory === "All") return true;
    if (activeCategory === "FastMoving") return item.fastMoving === true;
    return getCategoryBucket(item.category) === activeCategory;
  }).sort((left, right) => compareMenuNames(left.name, right.name) || left.id.localeCompare(right.id, undefined, { numeric: true })), [menuItems, activeCategory]);
  const searchTerm = search.trim().toLocaleLowerCase();
  const searchSuggestions = useMemo(() => searchTerm
    ? menuItems
      .filter((item) => item.name.trim().toLocaleLowerCase().includes(searchTerm))
      .sort((left, right) => compareMenuNames(left.name, right.name) || left.id.localeCompare(right.id, undefined, { numeric: true }))
      .slice(0, 5)
    : [], [menuItems, searchTerm]);
  const pathItems = useMemo(() => {
    // Search is global and matches the query anywhere in the item name.
    if (searchTerm) {
      return menuItems
        .filter((item) => item.name.trim().toLocaleLowerCase().includes(searchTerm))
        .sort((left, right) => compareMenuNames(left.name, right.name) || left.id.localeCompare(right.id, undefined, { numeric: true }));
    }
    return categoryItems.filter((item) =>
      selectedLevels.every((selected) => item.levels.some((level) => level.level === selected.level && level.id === selected.id)),
    );
  }, [categoryItems, menuItems, searchTerm, selectedLevels]);
  const availableLevelNumbers = useMemo(() => {
    const numbers = new Set(pathItems.flatMap((item) => item.levels.map((level) => level.level)));
    return Array.from(numbers).sort((left, right) => left - right);
  }, [pathItems]);
  const activeLevelNumber = availableLevelNumbers.includes(selectedLevelNumber)
    ? selectedLevelNumber
    : availableLevelNumbers[0] ?? selectedLevelNumber;
  const levelOptions = useMemo(() => {
    if (searchTerm || activeCategory === "FastMoving") return [];
    const groups = new Map<string, MenuLevelNode>();
    for (const item of pathItems) {
      const level = item.levels.find((entry) => entry.level === activeLevelNumber);
      if (!level) continue;
      const alreadySelected = selectedLevels.some((selected) => selected.level === level.level && selected.id === level.id);
      const key = `${level.level}:${level.id}`;
      if (!alreadySelected && !groups.has(key)) groups.set(key, level);
    }
    return Array.from(groups.values()).sort((left, right) =>
      compareMenuNames(left.name, right.name) || left.id.localeCompare(right.id, undefined, { numeric: true }),
    );
  }, [activeCategory, activeLevelNumber, pathItems, searchTerm, selectedLevels]);
  const currentViewDepth = Math.max(
    activeLevelNumber - 1,
    selectedLevels[selectedLevels.length - 1]?.level ?? 0,
  );
  const visibleProducts = useMemo(() => {
    if (searchTerm || activeCategory === "FastMoving") return pathItems;
    if (levelOptions.length) return [];
    return pathItems
      .filter((item) => !item.levels.some((level) => level.level > currentViewDepth))
      .sort((left, right) => compareMenuNames(left.name, right.name) || left.id.localeCompare(right.id, undefined, { numeric: true }));
  }, [activeCategory, currentViewDepth, levelOptions.length, pathItems, searchTerm]);
  const comboGroups = useMemo<ComboTypeGroup[]>(() => {
    const itemsByType = new Map<string, Map<string, Product>>();
    for (const item of menuItems) {
      if (!item.comboItem) continue;
      const code = item.comboTypeCode.trim() || "__UNSPECIFIED__";
      const key = code.toLocaleUpperCase();
      const items = itemsByType.get(key) ?? new Map<string, Product>();
      items.set(item.id.toLocaleUpperCase(), item);
      itemsByType.set(key, items);
    }
    const typesByCode = new Map(comboTypes.map((type) => [type.code.trim().toLocaleUpperCase(), type]));
    const fallbackColors = ["#A95B3D", "#4E7890", "#71834F", "#906A9E", "#B07A35"];
    return Array.from(itemsByType.entries()).flatMap(([key, uniqueItems], index) => {
      const code = key === "__UNSPECIFIED__" ? "" : [...uniqueItems.values()][0]?.comboTypeCode.trim() || key;
      const type = code ? typesByCode.get(code.toLocaleUpperCase()) : undefined;
      if (comboTypesLoaded && !comboTypesError && code && !type) return [];
      return [{
        code: code || "__UNSPECIFIED__",
        name: type?.name || (code ? code : "Other combo items"),
        color: type?.color || fallbackColors[index % fallbackColors.length],
        items: [...uniqueItems.values()].sort((left, right) => left.name.localeCompare(right.name)),
      }];
    }).sort((left, right) => left.name.localeCompare(right.name));
  }, [comboTypes, comboTypesError, comboTypesLoaded, menuItems]);
  const editorQuantity = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
  const editorPlateCount = Math.min(99, editorQuantity);
  const setMenuDraftSelections = useMemo(() => {
    if (!selectedProduct?.setMenu) return [] as ComboSelection[];
    const selections: ComboSelection[] = [];
    for (let plate = 1; plate <= editorPlateCount; plate += 1) {
      for (const group of comboGroups) {
        const itemId = comboSelectionDraft[comboDraftKey(plate, group.code)];
        const item = group.items.find((candidate) => candidate.id === itemId);
        if (!item) continue;
        selections.push({
          plate,
          comboTypeCode: group.code === "__UNSPECIFIED__" ? "" : group.code,
          comboTypeName: group.name,
          itemId: item.id,
          itemName: item.name,
          price: item.price,
        });
      }
    }
    return selections;
  }, [comboGroups, comboSelectionDraft, editorPlateCount, selectedProduct]);
  const setMenuDraftTotal = selectedProduct
    ? selectedProduct.price * editorPlateCount + setMenuDraftSelections.reduce((sum, selection) => sum + selection.price, 0)
    : 0;
  const openItemDraftPrice = Number(openItemPriceDraft);
  const openItemDraftTotal = Number.isFinite(openItemDraftPrice) && openItemDraftPrice >= 0
    ? openItemDraftPrice * editorQuantity
    : 0;
  const remarkSearchTerm = remarkSearch.trim().toLocaleLowerCase();
  const visibleRemarkSuggestions = remarkSuggestions.openItem.filter((suggestion) =>
    suggestion.toLocaleLowerCase().includes(remarkSearchTerm),
  );
  const selectedRemarkSuggestionCount = remarkSuggestions.openItem.filter((suggestion) =>
    hasRemarkSuggestion(itemRemark, suggestion),
  ).length;
  const totalItems = useMemo(() => distinctCartItemCount(cart), [cart]);
  const orderTotal = useMemo(() => cart.reduce((sum, line) => sum + cartLineAmount(line), 0), [cart]);
  const historyDigits = customerDraft.phone.replace(/\D/g, "");
  const historyMatchesSample = historyDigits.length >= 9 && historyDigits.endsWith("1234567");
  const historyTotal = historyMatchesSample
    ? SAMPLE_HISTORY.reduce((sum, row) => sum + row.amount, 0)
    : 0;
  const tableAreas = useMemo<DiningArea[]>(() => {
    const groupNameFrequency = new Map<string, number>();
    for (const group of tableGroups) {
      const nameKey = normalizedTableGroup(group.groupName);
      if (nameKey) groupNameFrequency.set(nameKey, (groupNameFrequency.get(nameKey) ?? 0) + 1);
    }
    return tableGroups.map((group) => {
      const groupKey = normalizedTableGroup(group.groupId);
      const nameKey = normalizedTableGroup(group.groupName);
      const records = tableRecords.filter((record) => normalizedTableGroup(record.groupId) === groupKey)
        .sort((a, b) => a.listingOrder - b.listingOrder || a.tableNo.localeCompare(b.tableNo));
      const fallbackColumns = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(records.length || 1))));
      const fallbackRows = Math.max(1, Math.ceil(records.length / fallbackColumns));
      const positionedLayout = records.map((record, index): TableLayoutPoint => {
        const savedPosition = Number.isFinite(record.bTop) && Number.isFinite(record.bLeft)
          && (record.bTop !== 0 || record.bLeft !== 0)
          && record.bTop >= 0 && record.bTop <= 100 && record.bLeft >= 0 && record.bLeft <= 100;
        const colIndex = index % fallbackColumns;
        const rowIndex = Math.floor(index / fallbackColumns);
        const x = savedPosition
          ? Math.max(5, Math.min(95, record.bLeft + 5.6))
          : ((colIndex + 0.5) / fallbackColumns) * 100;
        const y = savedPosition
          ? Math.max(10, Math.min(90, record.bTop + 10.5))
          : ((rowIndex + 0.5) / fallbackRows) * 100;
        const status = record.vacantStatus.toUpperCase();
        return {
          tableNo: record.tableNo,
          x,
          y,
          shape: "rect",
          chairs: Math.max(0, record.seatingCapacity ?? 0),
          vacant: status === "Y" || status === "1",
          reserved: status === "R",
        };
      });
      const hasCrowdedSavedPositions = positionedLayout.some((table, index) =>
        positionedLayout.slice(index + 1).some((other) => Math.abs(table.x - other.x) < 22 && Math.abs(table.y - other.y) < 26),
      );
      const autoGrid = records.length > 16 || hasCrowdedSavedPositions;
      const gridColumns = 5;
      const gridRows = Math.max(1, Math.ceil(records.length / gridColumns));
      const layout = autoGrid
        ? records.map((record, index): TableLayoutPoint => {
          const colIndex = index % gridColumns;
          const rowIndex = Math.floor(index / gridColumns);
          const status = record.vacantStatus.toUpperCase();
          return {
            tableNo: record.tableNo,
            x: ((colIndex + 0.5) / gridColumns) * 100,
            y: ((rowIndex + 0.5) / gridRows) * 100,
            shape: "rect",
            chairs: Math.max(0, record.seatingCapacity ?? 0),
            vacant: status === "Y" || status === "1",
            reserved: status === "R",
          };
        })
        : positionedLayout;
      const baseName = group.groupName || group.groupId;
      const name = (groupNameFrequency.get(nameKey) ?? 0) > 1 ? `${baseName} [${group.groupId}]` : baseName;
      return {
        groupId: group.groupId,
        name,
        count: records.length,
        outline: "room",
        fixture: "",
        autoGrid,
        boardHeight: autoGrid ? Math.max(600, gridRows * 150 + 100) : 455,
        layout,
      };
    });
  }, [tableGroups, tableRecords]);
  const currentArea = tableAreas.find((area) => area.name === areaName) ?? tableAreas[0] ?? {
    groupId: "", name: "", count: 0, outline: "room" as const, fixture: "", autoGrid: false, boardHeight: 455, layout: [] as TableLayoutPoint[],
  };
  const visibleMapTables = currentArea.layout;
  const parsedLocalPax = Number(paxDraft.local);
  const parsedForeignPax = Number(paxDraft.foreign);
  const tablePaxLocal = Number.isInteger(parsedLocalPax) ? Math.max(0, parsedLocalPax) : 0;
  const tablePaxForeign = Number.isInteger(parsedForeignPax) ? Math.max(0, parsedForeignPax) : 0;
  const tablePaxTotal = tablePaxLocal + tablePaxForeign;
  const registrationPaxTotal = localPaxCount + foreignPaxCount;
  const capacityForMapTable = (tableAreaName: string, table: TableLayoutPoint) =>
    tableSeatCapacity(`${table.tableNo} · ${tableAreaName}`, tableRecords, table.chairs);
  const paxEligibleMapTables = tablePaxTotal > 0
    ? currentArea.layout.filter((table) => table.vacant && !table.reserved && capacityForMapTable(areaName, table) >= tablePaxTotal)
    : [];
  const paxUnderCapacityMapTables = tablePaxTotal > 0
    ? currentArea.layout.filter((table) => table.vacant && !table.reserved && capacityForMapTable(areaName, table) < tablePaxTotal)
    : [];
  const exactPaxTableCount = paxEligibleMapTables.filter((table) => capacityForMapTable(areaName, table) === tablePaxTotal).length;
  const selectedTableParts = selectedTable.split(" · ");
  const selectedTableNo = selectedTableParts[0] ?? "";
  const selectedTableArea = tableAreas.find((area) => area.name === selectedTableParts[1]);
  const selectedTableGroupId = selectedTableArea?.groupId ?? "";
  const selectedTableFallbackCapacity = selectedTableArea?.layout.find((table) => table.tableNo === selectedTableNo)?.chairs ?? 0;
  const selectedDiningCapacity = serviceType === "Dining" && selectedTable
    ? tableSeatCapacity(selectedTable, tableRecords, selectedTableFallbackCapacity)
    : 0;
  const hasCurrentCapacityOverride = Boolean(
    capacityOverride
    && capacityOverride.tableContext === selectedTable
    && capacityOverride.paxCount === registrationPaxTotal
    && capacityOverride.capacity === selectedDiningCapacity,
  );
  const editingSavedOrder = editingOrderId ? orders.find((order) => order.id === editingOrderId) : undefined;
  const editingCartLine = editingCartLineId ? cart.find((line) => line.id === editingCartLineId) ?? null : null;
  const diningPeopleLimit = Math.min(99, Math.max(
    serviceType === "Dining" ? registrationPaxTotal : 0,
    maxAssignedPersonNumber([...cart, ...(editingSavedOrder?.lines ?? [])]),
    maxPersonNumber(diningPersonDraft),
  ));
  const diningPeople = Array.from({ length: diningPeopleLimit }, (_, index) => `P${index + 1}`);
  const currentSteward = stewards.find((person) => person.id === steward) ?? null;
  const stewardSearchTerm = stewardSearch.trim().toLocaleLowerCase();
  const filteredStewards = useMemo(() => stewards.filter((person) =>
    `${person.name} ${person.id}`.toLocaleLowerCase().includes(stewardSearchTerm),
  ), [stewards, stewardSearchTerm]);
  const orderSearchTerm = ordersSearch.trim().toLocaleLowerCase();
  const visibleOrders = useMemo(() => orders.filter((order) => {
    if (order.serviceType !== orderServiceFilter) return false;
    const searchable = `${order.reference} ${order.serviceType} ${order.steward.name} ${order.steward.id} ${order.status} ${order.slipRefNo ? "customer slip printed" : "customer slip not printed"} ${order.lines.map(cartLineName).join(" ")}`;
    return searchable.toLocaleLowerCase().includes(orderSearchTerm);
  }).sort((a, b) => Number(Boolean(b.slipRefNo)) - Number(Boolean(a.slipRefNo))), [orders, orderServiceFilter, orderSearchTerm]);
  const orderCounts = useMemo<Record<ServiceType, number>>(() => ({
    "Take Away": orders.filter((order) => order.serviceType === "Take Away").length,
    Dining: orders.filter((order) => order.serviceType === "Dining").length,
    "Pick Up": orders.filter((order) => order.serviceType === "Pick Up").length,
    Delivery: orders.filter((order) => order.serviceType === "Delivery").length,
  }), [orders]);
  const selectedPaymentOrder = paymentOrderId ? orders.find((order) => order.id === paymentOrderId) ?? null : null;
  const paymentOrderSelectorOrders = useMemo(() => {
    const openOrders = orders.filter((order) => !settledOrderIds.has(order.id));
    const selectedFirst = openOrders.find((order) => order.id === paymentOrderId);
    return selectedFirst
      ? [selectedFirst, ...openOrders.filter((order) => order.id !== selectedFirst.id)]
      : openOrders;
  }, [orders, settledOrderIds, paymentOrderId]);
  useEffect(() => {
    if (!paymentOrderId || !paymentOrderSelectorRef.current) return;
    const selectedButton = Array.from(
      paymentOrderSelectorRef.current.querySelectorAll<HTMLButtonElement>("[data-payment-order-id]"),
    ).find((button) => button.dataset.paymentOrderId === paymentOrderId);
    selectedButton?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }, [paymentOrderId, paymentOrderSelectorOrders]);
  const mergeServiceOrders = orders.filter((order) => order.serviceType === mergeServiceFilter && !settledOrderIds.has(order.id));
  const mergeTargetOrder = mergeTargetOrderId ? orders.find((order) => order.id === mergeTargetOrderId) ?? null : null;
  const mergePreviewOrder = mergePreviewOrderId ? orders.find((order) => order.id === mergePreviewOrderId) ?? null : mergeTargetOrder;
  const mergeSourceOrders = mergeSourceOrderIds.map((id) => orders.find((order) => order.id === id)).filter((order): order is PosOrder => Boolean(order));
  const tableTransferOrders = orders.filter((order) => order.id.startsWith("holdup-") && order.serviceType === "Dining" && !settledOrderIds.has(order.id));
  const tableTransferOrder = tableTransferOrderId ? tableTransferOrders.find((order) => order.id === tableTransferOrderId) ?? null : null;
  const tableTransferDestinations = tableRecords.map((record) => {
    const tableNo = record.tableNo.trim();
    const area = record.groupName || record.tableGroup || record.groupId || "Dining";
    const context = area ? `${tableNo} · ${area}` : tableNo;
    return { id: `${tableNo} · ${area}`, tableNo, context, area, chairs: record.seatingCapacity ?? 0 };
  }).filter((destination) => {
    const destinationKey = normalizedTableNo(destination.tableNo);
    const sourceKey = tableTransferOrder ? normalizedTableNo(tableTransferOrder.tableContext.split(" · ")[0]) : "";
    const sourceDay = tableTransferOrder ? holdUpsOrderDay(tableTransferOrder) : "";
    const occupiedByOtherDiningOrder = tableTransferOrders.some((order) => order.id !== tableTransferOrderId
      && holdUpsOrderDay(order) === sourceDay
      && normalizedTableNo(order.tableContext.split(" · ")[0]) === destinationKey);
    return destinationKey && destinationKey !== sourceKey && !occupiedByOtherDiningOrder;
  });
  const stewardTransferOrders = orders.filter((order) => order.serviceType === "Dining" && !settledOrderIds.has(order.id));
  const stewardTransferOrder = stewardTransferOrderId ? stewardTransferOrders.find((order) => order.id === stewardTransferOrderId) ?? null : null;
  const stewardTransferTarget = stewards.find((person) => person.id === stewardTransferNewId) ?? null;
  const stewardTransferSearchTerm = stewardTransferSearch.trim().toLocaleLowerCase();
  const stewardTransferChoices = useMemo(() => stewards.filter((person) =>
    person.id !== stewardTransferOrder?.steward.id && `${person.name} ${person.id}`.toLocaleLowerCase().includes(stewardTransferSearchTerm),
  ), [stewards, stewardTransferOrder?.steward.id, stewardTransferSearchTerm]);
  const splitBillServiceOrders = orders.filter((order) => order.serviceType === splitBillServiceFilter && !settledOrderIds.has(order.id));
  const splitBillOrder = splitBillOrderId ? orders.find((order) => order.id === splitBillOrderId) ?? null : null;
  const splitBillPaxCount = splitBillOrder ? Math.max(0, splitBillOrder.localPax + splitBillOrder.foreignPax, maxAssignedPersonNumber(splitBillOrder.lines)) : 0;
  const splitBillPaxIds = Array.from({ length: Math.min(30, splitBillPaxCount) }, (_, index) => `P${index + 1}`);
  const paymentModeCatalog = useMemo(() => paymentModeOptions.map((mode) =>
    mode.complimentary && mode.label.trim().toLocaleLowerCase() !== "complimentary"
      ? { ...mode, label: "Complimentary" }
      : mode,
  ), [paymentModeOptions]);
  const selectedPaymentBillType = selectedPaymentOrder ? paymentBillTypes[selectedPaymentOrder.id] ?? "Standard" : "Standard";
  const defaultPaymentModes = paymentModeCatalog.filter((mode) => mode.defLoad && !mode.complimentary);
  const defaultOneOffMode = defaultPaymentModes.find((mode) => mode.oneOff);
  const defaultPaymentMethodIds = defaultOneOffMode ? [defaultOneOffMode.code] : defaultPaymentModes.map((mode) => mode.code);
  const selectedPaymentMethodIds = selectedPaymentOrder
    ? Array.from(new Set(paymentMethodRowsByOrder[selectedPaymentOrder.id] ?? defaultPaymentMethodIds))
    : [];
  const selectedPaymentModes = selectedPaymentMethodIds.map((method) => getPaymentModeDisplay(method, paymentModeCatalog));
  const hasSelectedOneOffMode = selectedPaymentModes.some((mode) => mode.oneOff);
  const availablePaymentModes = paymentModeCatalog.filter((mode) => {
    if (selectedPaymentMethodIds.includes(mode.code)) return false;
    if (selectedPaymentBillType === "Complimentary") return false;
    return mode.complimentary || !hasSelectedOneOffMode || mode.oneOff;
  });
  const effectiveActivePaymentMethod = selectedPaymentMethodIds.includes(activePaymentMethod)
    ? activePaymentMethod
    : selectedPaymentMethodIds[0] ?? "";
  const activePaymentMode = getPaymentModeDisplay(effectiveActivePaymentMethod, paymentModeCatalog);
  const selectedPaymentAmounts = selectedPaymentOrder
    ? paymentDrafts[selectedPaymentOrder.id] ?? EMPTY_PAYMENT_AMOUNTS
    : EMPTY_PAYMENT_AMOUNTS;
  const selectedPaymentRemarks = selectedPaymentOrder
    ? paymentRemarks[selectedPaymentOrder.id] ?? {}
    : {};
  const selectedPaymentCustomerMode: PaymentCustomerMode = selectedPaymentOrder ? paymentCustomerModes[selectedPaymentOrder.id] ?? "non-credit" : "non-credit";
  const selectedPaymentCreditCustomer = selectedPaymentOrder ? paymentCreditCustomers[selectedPaymentOrder.id] ?? null : null;
  const selectedPaymentIsCredit = selectedPaymentCustomerMode === "credit" && Boolean(selectedPaymentCreditCustomer);
  const storedPaymentManualDiscount = selectedPaymentOrder ? Math.max(0, paymentDiscounts[selectedPaymentOrder.id] ?? 0) : 0;
  const paymentLineDiscounts = useMemo(() => {
    if (!selectedPaymentOrder) return [] as { lineId: string; itemCode: string; discountedItem: boolean; discounted: boolean; percentage: number; basePercentage: number; unitPrice: number; costPrice: number; costMissing: boolean; gross: number; amount: number; exclSerChg: boolean }[];
    const overrides = paymentItemDiscountOverrides[selectedPaymentOrder.id] ?? {};
    return selectedPaymentOrder.lines.map((line) => {
      const menuItem = menuItems.find((item) => item.id.trim().toUpperCase() === line.product.id.trim().toUpperCase());
      const discounted = menuItem?.discountedItem ?? line.product.discountedItem ?? false;
      const rawBasePercentage = menuItem?.itemDiscountPercentage ?? line.product.itemDiscountPercentage ?? 0;
      const basePercentage = discounted && Number.isFinite(rawBasePercentage) ? Math.min(100, Math.max(0, rawBasePercentage)) : 0;
      const override = overrides[line.id];
      const percentage = discounted ? Math.min(100, Math.max(0, override?.percentage ?? basePercentage)) : 0;
      const costCandidates = [menuItem?.cost, line.product.cost]
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0);
      const costPrice = costCandidates[0] ?? 0;
      const costMissing = costPrice <= 0;
      const unitPrice = selectedPaymentBillType === "Standard" ? line.unitPrice : costPrice;
      const gross = Math.max(0, unitPrice * line.qty);
      const amount = percentage > 0
        ? Math.round(Number((gross * percentage / 100 * 100).toPrecision(15))) / 100
        : 0;
      return {
        lineId: line.id,
        itemCode: line.product.id,
        discountedItem: discounted,
        discounted: discounted && percentage > 0,
        percentage,
        basePercentage,
        unitPrice,
        costPrice,
        costMissing,
        gross,
        amount,
        exclSerChg: menuItem?.exclSerChg ?? line.product.exclSerChg ?? false,
      };
    });
  }, [selectedPaymentOrder, menuItems, selectedPaymentBillType, paymentItemDiscountOverrides]);
  const missingPaymentCostLines = selectedPaymentBillType === "Standard"
    ? []
    : paymentLineDiscounts.filter((line) => line.costMissing);
  const selectedPaymentGross = paymentLineDiscounts.reduce((sum, line) => sum + line.gross, 0);
  const selectedItemDiscount = Math.min(selectedPaymentGross, paymentLineDiscounts.reduce((sum, line) => sum + line.amount, 0));
  const selectedBillDiscountEligibleGross = paymentLineDiscounts.reduce(
    (sum, line) => sum + (line.discountedItem && line.amount === 0 ? line.gross : 0),
    0,
  );
  const selectedPaymentManualDiscount = Math.min(selectedBillDiscountEligibleGross, storedPaymentManualDiscount);
  const selectedPaymentManualDiscountPercentage = selectedBillDiscountEligibleGross > 0
    ? Math.min(100, Math.round(Number((selectedPaymentManualDiscount / selectedBillDiscountEligibleGross * 100 * 100).toPrecision(15))) / 100)
    : 0;
  const selectedPaymentOrderDiscount = selectedPaymentIsCredit ? 0 : selectedPaymentManualDiscount;
  const selectedCustomerDiscountPercentage = selectedPaymentIsCredit ? Math.min(100, Math.max(0, selectedPaymentCreditCustomer?.disPre ?? 0)) : 0;
  const selectedCustomerDiscount = Math.min(selectedBillDiscountEligibleGross, Math.round(Number((selectedBillDiscountEligibleGross * selectedCustomerDiscountPercentage / 100 * 100).toPrecision(15))) / 100);
  const selectedPaymentAppliedBillDiscount = selectedPaymentOrderDiscount + selectedCustomerDiscount;
  const paymentCalculationLines = useMemo(() => {
    let remainingOrderDiscount = selectedPaymentAppliedBillDiscount;
    const eligibleLines = paymentLineDiscounts.filter((line) => line.discountedItem && line.amount === 0);
    const lastEligibleLineId = eligibleLines.at(-1)?.lineId;
    return paymentLineDiscounts.map((line) => {
      let orderDiscount = 0;
      if (line.discountedItem && line.amount === 0 && selectedBillDiscountEligibleGross > 0) {
        orderDiscount = line.lineId === lastEligibleLineId
          ? remainingOrderDiscount
          : Math.min(remainingOrderDiscount, Math.round(Number((selectedPaymentAppliedBillDiscount * line.gross / selectedBillDiscountEligibleGross * 100).toPrecision(15))) / 100);
        remainingOrderDiscount = Math.max(0, Math.round(Number(((remainingOrderDiscount - orderDiscount) * 100).toPrecision(15))) / 100);
      }
      return {
        itemCode: line.itemCode,
        gross: line.gross,
        discount: Math.min(line.gross, line.amount + orderDiscount),
        exclSerChg: line.exclSerChg,
      };
    });
  }, [paymentLineDiscounts, selectedBillDiscountEligibleGross, selectedPaymentAppliedBillDiscount]);
  const selectedPaymentDiscount = Math.min(selectedPaymentGross, selectedItemDiscount + selectedPaymentAppliedBillDiscount);
  const selectedPaymentDiscountPercentage = selectedPaymentGross > 0
    ? Math.round(Number((selectedPaymentDiscount / selectedPaymentGross * 100 * 100).toPrecision(15))) / 100
    : 0;
  const selectedPaymentDeliveryCharge = selectedPaymentOrder ? Math.max(0, paymentDeliveryCharges[selectedPaymentOrder.id] ?? 0) : 0;
  const selectedCalculationService = activeSection === "orders"
    ? (selectedPaymentOrder?.serviceType ?? null)
    : serviceType;
  const selectedCalculationMode = selectedCalculationService ? serviceModeCode[selectedCalculationService] : "";
  const calculationConfigReady = Boolean(forwardConfig && forwardConfigMode === selectedCalculationMode && !forwardConfigLoading && !forwardConfigError);
  const calculationUnavailableReason = !selectedCalculationMode
    ? ""
    : forwardConfigLoading
      ? "Loading current tax settings…"
      : forwardConfigError
        ? forwardConfigError
        : !calculationConfigReady
          ? "Current tax settings are unavailable. Retry by switching the order mode."
          : "";
  const paymentCalculation = useMemo<ForwardCalculationResult | null>(() => {
    if (!selectedPaymentOrder || !calculationConfigReady || !forwardConfig || forwardConfigMode !== serviceModeCode[selectedPaymentOrder.serviceType]) return null;
    if (selectedPaymentBillType !== "Standard" && missingPaymentCostLines.length) return null;
    try {
      return calculateForwardTotal({
        gross: selectedPaymentGross,
        discount: selectedPaymentDiscount,
        deliveryCharge: selectedPaymentOrder.serviceType === "Delivery" ? selectedPaymentDeliveryCharge : 0,
        lines: paymentCalculationLines,
      }, forwardConfig);
    } catch {
      return null;
    }
  }, [calculationConfigReady, forwardConfig, forwardConfigMode, selectedPaymentOrder, selectedPaymentGross, selectedPaymentDiscount, selectedPaymentDeliveryCharge, paymentCalculationLines, selectedPaymentBillType, missingPaymentCostLines.length]);
  const selectedPaymentNet = selectedPaymentBillType === "Complimentary" ? 0 : paymentCalculation?.netTotal ?? 0;
  const paymentCalculationReady = Boolean(paymentCalculation);

  useEffect(() => {
    if (!selectedPaymentOrder || selectedPaymentBillType !== "Complimentary") return;
    const complimentaryMode = paymentModeCatalog.find((mode) => mode.complimentary);
    if (!complimentaryMode) return;
    const orderId = selectedPaymentOrder.id;
    setPaymentMethodRowsByOrder((current) => current[orderId]?.length === 1 && current[orderId][0] === complimentaryMode.code
      ? current
      : { ...current, [orderId]: [complimentaryMode.code] });
    setPaymentDrafts((current) => {
      const existing = current[orderId] ?? EMPTY_PAYMENT_AMOUNTS;
      return existing[complimentaryMode.code] === selectedPaymentNet
        ? current
        : { ...current, [orderId]: { ...EMPTY_PAYMENT_AMOUNTS, [complimentaryMode.code]: selectedPaymentNet } };
    });
  }, [selectedPaymentOrder?.id, selectedPaymentBillType, selectedPaymentNet, paymentModeCatalog]);

  const selectedPaymentPaid = selectedPaymentMethodIds.reduce((sum, method) => sum + Math.max(0, selectedPaymentAmounts[method] || 0), 0);
  const selectedPaymentBalance = Math.max(0, selectedPaymentNet - selectedPaymentPaid);
  const selectedPaymentChange = Math.max(0, selectedPaymentPaid - selectedPaymentNet);
  const activePaymentRules = (forwardConfig?.dynamicRules ?? []).filter((rule) =>
    rule.enabled && rule.modes.includes(selectedPaymentOrder ? serviceModeCode[selectedPaymentOrder.serviceType] : ""),
  );
  const paymentRuleAmount = (code: string) => paymentCalculation?.dynamicBreakdown?.find((rule) => rule.code.trim().toUpperCase() === code.trim().toUpperCase())?.amount ?? 0;
  const selectedPaymentTaxTotal = activePaymentRules.length
    ? activePaymentRules.filter((rule) => rule.kind === "TAX").reduce((sum, rule) => sum + paymentRuleAmount(rule.code), 0)
    : (paymentCalculation?.vat ?? 0) + (paymentCalculation?.otherVat ?? 0) + (paymentCalculation?.tdl ?? 0);
  const hasDeliveryChargeRule = activePaymentRules.some((rule) =>
    ["DEL", "DELIVERY"].includes(rule.code.trim().toUpperCase()) || /delivery/i.test(rule.name),
  );
  const selectedPaymentChargesTotal = activePaymentRules.length
    ? activePaymentRules.filter((rule) => rule.kind === "CHARGE").reduce((sum, rule) => sum + paymentRuleAmount(rule.code), 0)
      + (!hasDeliveryChargeRule ? selectedPaymentDeliveryCharge : 0)
    : (paymentCalculation?.serviceCharge ?? 0) + selectedPaymentDeliveryCharge;

  useEffect(() => {
    if (!creditCustomerModalOpen || !creditCustomerModalOrderId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCreditCustomerLoading(true);
      setCreditCustomerError("");
      try {
        const response = await fetch(`/api/pos/credit-customers?q=${encodeURIComponent(creditCustomerSearch)}`, { cache: "no-store", signal: controller.signal });
        const payload = await response.json().catch(() => null) as { ok?: boolean; customers?: PaymentCreditCustomer[]; error?: string } | null;
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || "Unable to load credit customers.");
        setCreditCustomerRows(payload.customers ?? []);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setCreditCustomerRows([]);
        setCreditCustomerError(error instanceof Error ? error.message : "Unable to load credit customers.");
      } finally {
        if (!controller.signal.aborted) setCreditCustomerLoading(false);
      }
    }, creditCustomerSearch ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [creditCustomerModalOpen, creditCustomerModalOrderId, creditCustomerSearch]);

  useEffect(() => {
    if (!selectedCalculationMode) return;
    let active = true;
    let controller: AbortController | null = null;
    const loadSettings = async () => {
      controller?.abort();
      const currentController = new AbortController();
      controller = currentController;
      setForwardConfigLoading(true);
      setForwardConfigError("");
      try {
        const response = await fetch(`/api/pos/forward-calculation?mode=${encodeURIComponent(selectedCalculationMode)}`, {
          cache: "no-store",
          signal: currentController.signal,
        });
        const payload = await response.json().catch(() => null) as { config?: ForwardCalculationConfig; error?: string } | null;
        if (!response.ok || !payload?.config) throw new Error(payload?.error || "Unable to load current tax settings.");
        if (active && controller === currentController) {
          setForwardConfig(payload.config);
          setForwardConfigMode(selectedCalculationMode);
          setForwardConfigError("");
        }
      } catch (error) {
        if (!active || controller !== currentController || (error instanceof Error && error.name === "AbortError")) return;
        setForwardConfig(null);
        setForwardConfigMode(selectedCalculationMode);
        setForwardConfigError(error instanceof Error ? error.message : "Unable to load current tax settings.");
      } finally {
        if (active && controller === currentController) setForwardConfigLoading(false);
      }
    };
    void loadSettings();
    return () => {
      active = false;
      controller?.abort();
    };
  }, [forwardConfigReload, selectedCalculationMode, selectedPaymentOrder?.id]);

  const registrationCalculation = useMemo<ForwardCalculationResult | null>(() => {
    if (activeSection !== "registration" || !calculationConfigReady || !forwardConfig || forwardConfigMode !== serviceModeCode[serviceType]) return null;
    try {
      const lines = forwardLinesFromCart(cart, menuItems);
      return calculateForwardTotal({
        gross: orderTotal,
        discount: lines.reduce((sum, line) => sum + line.discount, 0),
        lines,
      }, forwardConfig);
    } catch {
      return null;
    }
  }, [activeSection, calculationConfigReady, forwardConfig, forwardConfigMode, orderTotal, serviceType, cart, menuItems]);
  const previousOrderCalculation = useMemo<ForwardCalculationResult | null>(() => {
    if (!editingSavedOrder || !calculationConfigReady || !forwardConfig || forwardConfigMode !== serviceModeCode[editingSavedOrder.serviceType]) return null;
    try {
      const lines = forwardLinesFromCart(editingSavedOrder.lines, menuItems);
      return calculateForwardTotal({
        gross: editingSavedOrder.total,
        discount: lines.reduce((sum, line) => sum + line.discount, 0),
        lines,
      }, forwardConfig);
    } catch {
      return null;
    }
  }, [editingSavedOrder, calculationConfigReady, forwardConfig, forwardConfigMode, menuItems]);
  const currentCustomerDigits = customer.phone.replace(/\D/g, "");
  const previousOrders = useMemo(() => orders.filter((order) => {
    if (order.id === editingOrderId) return true;
    if (serviceType === "Dining" && selectedTable) {
      return order.serviceType === "Dining" && order.tableContext === selectedTable;
    }
    if (!currentCustomerDigits) return false;
    return order.customer.phone.replace(/\D/g, "") === currentCustomerDigits;
  }), [currentCustomerDigits, editingOrderId, orders, selectedTable, serviceType]);
  const showSamplePreviousHistory = currentCustomerDigits.length >= 9 && currentCustomerDigits.endsWith("1234567");
  const showPreviousOrderTab = isAddingMoreToExistingOrder && Boolean(editingOrderId);
  const visibleOrderPanelTab: OrderPanelTab = showPreviousOrderTab ? orderPanelTab : "current";
  const qrIndicatorStatus = qrOrdersLoading && qrOrders.length === 0
    ? "Checking…"
    : qrOrdersError && qrOrders.length === 0
      ? "Unavailable"
      : `${qrOrders.length} waiting`;
  const takeawayReference = `TA${String(takeawaySequence).padStart(5, "0")}`;
  const pickupReference = `PU${String(pickupSequence).padStart(5, "0")}`;
  const deliveryReference = `DL${String(deliverySequence).padStart(5, "0")}`;
  const currentReference = editingOrderId && editingReference
    ? editingReference
    : serviceType === "Dining"
      ? selectedTable.split(" · ")[0] || "Select table"
      : serviceType === "Take Away"
        ? takeawayReference
        : serviceType === "Pick Up"
          ? pickupReference
          : serviceType === "Delivery"
            ? deliveryReference
            : customer.name || customerDraft.name || "Enter customer details";

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2500);
  };

  // Pull open tickets from dbo.Tbl_HoldUps so the Orders panel survives a
  // page reload and reflects KOTs sent from other devices. Fresh references
  // always stay ahead of whatever already exists in the table.
  const refreshOrdersFromHoldups = async () => {
    try {
      const loaded = await fetchHoldUpsOrders();
      if (!loaded) return;
      const visibleFromHoldUps = loaded.filter((order) => !mergedSourceOrderIdsRef.current.has(order.id) && !sessionKeptOrderIdsRef.current.has(order.id));
      setOrders((current) => mergeHoldUpsOrders(current, visibleFromHoldUps, sessionKeptOrderIdsRef.current));
      const maxPickup = maxReferenceSequence(loaded, "PU");
      const maxDelivery = maxReferenceSequence(loaded, "DL");
      const maxTakeaway = maxReferenceSequence(loaded, "TA");
      if (maxPickup > 0) setPickupSequence((current) => Math.max(current, maxPickup + 1));
      if (maxDelivery > 0) setDeliverySequence((current) => Math.max(current, maxDelivery + 1));
      if (maxTakeaway > 0) setTakeawaySequence((current) => Math.max(current, maxTakeaway + 1));
    } catch {
      /* keep whatever the session already has */
    }
  };

  useEffect(() => {
    // Mount-time load: one async fetch of open HoldUps tickets (no sync state write).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshOrdersFromHoldups();
  }, []);

  // ── Drag-to-resize between the two panels of a split view ──────────────────
  const beginPanelResize = (
    event: ReactPointerEvent<HTMLDivElement>,
    container: HTMLElement | null,
    grip: HTMLElement | null,
    minWidth: number,
  ) => {
    if (!container || window.innerWidth < minWidth) return;
    event.preventDefault();
    const apply = (clientX: number) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width) return;
      let percent = ((clientX - rect.left) / rect.width) * 100;
      percent = Math.max(26, Math.min(74, percent));
      container.style.gridTemplateColumns = `${percent.toFixed(2)}% minmax(0, 1fr)`;
      // Grip rides the boundary: first column width + half the live column gap.
      const gap = parseFloat(window.getComputedStyle(container).columnGap || "") || 0;
      if (grip) grip.style.left = `${Math.round((rect.width * percent) / 100 + gap / 2)}px`;
    };
    const onMove = (moveEvent: PointerEvent) => apply(moveEvent.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("pos-resizing");
    };
    document.body.classList.add("pos-resizing");
    apply(event.clientX);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const applyPaymentColumnWidths = (container: HTMLElement, firstWidth: number, summaryWidth: number) => {
    const style = window.getComputedStyle(container);
    const px = (value: string) => Number.parseFloat(value) || 0;
    const padding = px(style.paddingLeft) + px(style.paddingRight);
    const gap = px(style.columnGap);
    const trackSpace = Math.max(0, container.clientWidth - padding - gap * 2);
    const firstMin = 380;
    const summaryMin = 300;
    const tenderMin = 440;
    const tenderMax = trackSpace * 0.55;
    const firstMax = Math.max(firstMin, Math.min(trackSpace * 0.52, trackSpace - summaryMin - tenderMin));
    const boundedFirst = Math.max(firstMin, Math.min(firstMax, firstWidth));
    const boundedSummaryMin = Math.max(summaryMin, trackSpace - boundedFirst - tenderMax);
    const summaryMax = Math.max(boundedSummaryMin, Math.min(trackSpace * 0.40, trackSpace - boundedFirst - tenderMin));
    const boundedSummary = Math.max(boundedSummaryMin, Math.min(summaryMax, summaryWidth));
    container.style.gridTemplateColumns = `${Math.round(boundedFirst)}px ${Math.round(boundedSummary)}px minmax(${tenderMin}px, 1fr)`;
  };

  const beginPaymentColumnResize = (event: ReactPointerEvent<HTMLDivElement>, divider: 0 | 1) => {
    const container = event.currentTarget.parentElement;
    if (!container || window.innerWidth < 1271) return;
    const items = container.querySelector<HTMLElement>(".pos-payment-item-card");
    const summary = container.querySelector<HTMLElement>(".pos-payment-summary-card");
    if (!items || !summary) return;
    event.preventDefault();
    const initialFirst = items.getBoundingClientRect().width;
    const initialSummary = summary.getBoundingClientRect().width;
    const style = window.getComputedStyle(container);
    const gap = Number.parseFloat(style.columnGap) || 0;
    const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
    const rect = container.getBoundingClientRect();
    const apply = (clientX: number) => {
      const first = divider === 0
        ? clientX - rect.left - paddingLeft - gap / 2
        : initialFirst;
      const second = divider === 0
        ? initialSummary
        : clientX - rect.left - paddingLeft - initialFirst - gap * 1.5;
      applyPaymentColumnWidths(container, first, second);
    };
    const onMove = (moveEvent: PointerEvent) => apply(moveEvent.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("pos-resizing");
    };
    document.body.classList.add("pos-resizing");
    apply(event.clientX);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const onPaymentColumnGripKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, divider: 0 | 1) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const container = event.currentTarget.parentElement;
    const items = container?.querySelector<HTMLElement>(".pos-payment-item-card");
    const summary = container?.querySelector<HTMLElement>(".pos-payment-summary-card");
    if (!container || !items || !summary) return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 20 : -20;
    const first = items.getBoundingClientRect().width;
    const second = summary.getBoundingClientRect().width;
    applyPaymentColumnWidths(container, divider === 0 ? first + delta : first, divider === 1 ? second + delta : second);
  };

  // Keep the registration grip pinned to the menu/order boundary. This only
  // adjusts POSITION — visibility is CSS-controlled so the grip can never get
  // stuck hidden by a stale measurement. A ResizeObserver re-runs it after any
  // layout change (tab switches, panel swaps, window resizes, font loads).
  useEffect(() => {
    const container = workspaceRef.current;
    const grip = regGripRef.current;
    const menu = container?.querySelector<HTMLElement>(".pos-menu-panel");
    if (!container || !grip || !menu) return;
    let frame = 0;
    const place = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const rect = container.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        if (!rect.width || !menuRect.width) return;
        // Gap is clamp(8px, .8vw, 12px) — read it live instead of hardcoding.
        const gap = parseFloat(window.getComputedStyle(container).columnGap || "") || 0;
        const half = gap / 2;
        const center = panelsReversed
          ? menuRect.left - rect.left - half
          : menuRect.right - rect.left + half;
        grip.style.left = `${Math.round(center)}px`;
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    observer.observe(menu);
    const slow = window.setTimeout(place, 400);
    const slower = window.setTimeout(place, 1200);
    window.addEventListener("resize", place);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.clearTimeout(slow);
      window.clearTimeout(slower);
      window.removeEventListener("resize", place);
    };
    // activeSection matters: the workspace UNMOUNTS on tab switch, so the
    // effect must re-run on return to re-attach to the fresh container/grip.
  }, [panelsReversed, activeSection]);

  // Same for the Orders ⇄ Payment grip (shown/hidden by CSS via has-payment-selection).
  useEffect(() => {
    const container = ordersLayoutRef.current;
    const grip = ordGripRef.current;
    const ordersLeft = container?.querySelector<HTMLElement>(".pos-orders-left");
    if (!container || !grip || !ordersLeft) return;
    let frame = 0;
    const place = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const rect = container.getBoundingClientRect();
        const leftRect = ordersLeft.getBoundingClientRect();
        if (!rect.width || !leftRect.width) return;
        const gap = parseFloat(window.getComputedStyle(container).columnGap || "") || 0;
        grip.style.left = `${Math.round(leftRect.right - rect.left + gap / 2)}px`;
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    observer.observe(ordersLeft);
    const slow = window.setTimeout(place, 400);
    window.addEventListener("resize", place);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.clearTimeout(slow);
      window.removeEventListener("resize", place);
    };
    // activeSection: the orders section unmounts while on Registration —
    // re-run on return so the observer binds to the fresh elements.
  }, [selectedPaymentOrder?.id, paymentPanelsReversed, activeSection]);

  useEffect(() => {
    const container = ordersLayoutRef.current?.querySelector<HTMLElement>(".pos-payment-scroll");
    const firstGrip = paymentItemsGripRef.current;
    const secondGrip = paymentSummaryGripRef.current;
    if (!container || !firstGrip || !secondGrip) return;
    let frame = 0;
    const place = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const containerRect = container.getBoundingClientRect();
        const items = container.querySelector<HTMLElement>(".pos-payment-item-card");
        const summary = container.querySelector<HTMLElement>(".pos-payment-summary-card");
        const entry = container.querySelector<HTMLElement>(".pos-payment-entry-card");
        if (!items || !summary || !entry || !containerRect.width) return;
        const gap = Number.parseFloat(window.getComputedStyle(container).columnGap) || 0;
        firstGrip.style.left = `${Math.round(items.getBoundingClientRect().right - containerRect.left + gap / 2)}px`;
        secondGrip.style.left = `${Math.round(summary.getBoundingClientRect().right - containerRect.left + gap / 2)}px`;
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    const items = container.querySelector<HTMLElement>(".pos-payment-item-card");
    const summary = container.querySelector<HTMLElement>(".pos-payment-summary-card");
    const entry = container.querySelector<HTMLElement>(".pos-payment-entry-card");
    if (items) observer.observe(items);
    if (summary) observer.observe(summary);
    if (entry) observer.observe(entry);
    window.addEventListener("resize", place);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [selectedPaymentOrder?.id, paymentFullscreen, activeSection]);

  const toggleOrderCardFullscreen = () => {
    // Drop drag-set column sizes AND grip position so the CSS class rules win;
    // the ResizeObserver re-pins the grip when the split comes back.
    if (workspaceRef.current) workspaceRef.current.style.gridTemplateColumns = "";
    regGripRef.current?.style.removeProperty("left");
    setOrderCardFullscreen((current) => !current);
  };

  const togglePaymentFullscreen = () => {
    if (ordersLayoutRef.current) {
      ordersLayoutRef.current.style.gridTemplateColumns = "";
      ordersLayoutRef.current.querySelector<HTMLElement>(".pos-payment-scroll")?.style.removeProperty("grid-template-columns");
    }
    ordGripRef.current?.style.removeProperty("left");
    paymentItemsGripRef.current?.style.removeProperty("left");
    paymentSummaryGripRef.current?.style.removeProperty("left");
    setPaymentFullscreen((current) => !current);
  };

  const cancelServiceSwitch = () => {
    const snapshot = serviceSwitchSnapshotRef.current;
    if (snapshot) {
      setServiceType(snapshot.serviceType);
      setAreaName(snapshot.areaName);
      setSelectedTable(snapshot.selectedTable);
      setLocalPaxCount(snapshot.localPaxCount);
      setForeignPaxCount(snapshot.foreignPaxCount);
      setPaxNames({ ...snapshot.paxNames });
      setPaxColors({ ...snapshot.paxColors });
      setPaxPhotos({ ...snapshot.paxPhotos });
      setCapacityOverride(snapshot.capacityOverride ? { ...snapshot.capacityOverride } : null);
      setPaxDraft({ ...snapshot.paxDraft });
      setSelectedMapTable(snapshot.selectedMapTable);
      setSteward(snapshot.steward);
      setCustomer({ ...snapshot.customer });
      setCustomerDraft({ ...snapshot.customerDraft });
      setCart(snapshot.cart.map(cloneCartLine));
      setSelectedLineId(snapshot.selectedLineId);
      setAddedQrOrderKeys(new Set(snapshot.addedQrOrderKeys));
      setOrderStatus(snapshot.orderStatus);
      setActiveSection(snapshot.activeSection);
      setOrderPanelTab(snapshot.orderPanelTab);
      setOrderPanelOpen(snapshot.orderPanelOpen);
      setEditingOrderId(snapshot.editingOrderId);
      setEditingReference(snapshot.editingReference);
      setItemRemark(snapshot.itemRemark);
    }
    serviceSwitchSnapshotRef.current = null;
    setPendingServiceType(null);
    setDiningSetupInProgress(false);
    setPendingUndersizedTable(null);
    setFloorPaxKeypadTarget(null);
    setPaxManagerOpen(false);
    setModal(null);
  };

  const toggleOnScreenKeyboard = () => {
    const nextValue = !onScreenKeyboardEnabled;
    setOnScreenKeyboardEnabled(nextValue);
    try {
      window.localStorage.setItem(TOUCH_KEYBOARD_PREFERENCE, nextValue ? "on" : "off");
    } catch {
      // Keep the control usable when browser storage is unavailable.
    }
    if (!nextValue) {
      setKeyboardTarget(null);
      setKeyboardSymbols(false);
    }
    notify(nextValue ? "On-screen keyboard enabled." : "On-screen keyboard disabled.");
  };

  const handleTouchKeyboardKey = (key: string) => {
    const target = keyboardTarget;
    if (!target || !target.isConnected) {
      setKeyboardTarget(null);
      return;
    }
    if (key === "Shift") { setKeyboardShifted((current) => !current); return; }
    if (key === "Symbols") { setKeyboardSymbols((current) => !current); return; }
    if (key === "Done") { target.blur(); setKeyboardTarget(null); return; }
    if (key === "Enter" && !(target instanceof HTMLTextAreaElement)) { target.blur(); setKeyboardTarget(null); return; }

    const mode = getTouchKeyboardMode(target);
    const currentValue = target.value;
    let start = currentValue.length;
    let end = currentValue.length;
    try {
      if (target.selectionStart !== null && target.selectionEnd !== null) {
        start = target.selectionStart;
        end = target.selectionEnd;
      }
    } catch {
      // Number inputs do not expose a selection range; use the value end.
    }

    let nextValue = currentValue;
    let caret = start;
    if (key === "Clear") {
      nextValue = "";
      caret = 0;
    } else if (key === "Backspace") {
      if (start === end && start > 0) start -= 1;
      nextValue = currentValue.slice(0, start) + currentValue.slice(end);
      caret = start;
    } else {
      const insertion = key === "Space" ? " " : key === "Enter" ? "\n" : key;
      if (key === "Space" && mode !== "text") return;
      if (mode === "tel" && !/^\d$/.test(insertion) && !(insertion === "+" && start === 0 && !currentValue.includes("+"))) return;
      if (mode === "numeric" && !/^\d$/.test(insertion)) return;
      if (mode === "decimal") {
        if (!/^\d$/.test(insertion) && insertion !== "." && insertion !== "-") return;
        if (insertion === "." && currentValue.includes(".")) return;
        if (insertion === "-" && (start !== 0 || currentValue.includes("-"))) return;
      }
      nextValue = currentValue.slice(0, start) + insertion + currentValue.slice(end);
      caret = start + insertion.length;
    }

    const valueSetter = target instanceof HTMLTextAreaElement
      ? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set
      : Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!valueSetter) return;
    valueSetter.call(target, nextValue);
    target.dispatchEvent(new Event("input", { bubbles: true }));
    window.requestAnimationFrame(() => {
      if (!target.isConnected) return;
      try { target.setSelectionRange(caret, caret); } catch { /* Numeric inputs do not support selection ranges. */ }
    });
    if (/^[A-Za-z]$/.test(key)) setKeyboardShifted(false);
  };

  useEffect(() => {
    if (!modal && !optionsOpen) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (optionsOpen) setOptionsOpen(false);
      else if (pendingUndersizedTable) setPendingUndersizedTable(null);
      else if (paxManagerOpen) setPaxManagerOpen(false);
      else if (floorPaxKeypadTarget) { setFloorPaxKeypadTarget(null); setFloorPaxKeypadValue(""); }
      else if (modal === "quantity" || modal === "open-item" || modal === "set-menu") {
        setModal(null);
        setSelectedProduct(null);
        setEditingCartLineId(null);
        setDiningPersonDraft([]);
        setRemarkPickerOpen(false);
        setRemarkSearch("");
      } else cancelServiceSwitch();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [diningSetupInProgress, floorPaxKeypadTarget, modal, optionsOpen, paxManagerOpen, pendingUndersizedTable]);

  useEffect(() => {
    if (!optionsOpen) {
      optionsTriggerRef.current?.focus({ preventScroll: true });
      return;
    }
    const frame = window.requestAnimationFrame(() => optionsCloseRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [optionsOpen]);

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);

  const openStewardPicker = () => {
    setStewardSearch("");
    setModal("stewards");
  };

  const selectSteward = (person: Steward) => {
    setSteward(person.id);
    if (diningSetupInProgress && pendingServiceType === "Dining") {
      if (!selectedTable || tablePaxTotal < 1) {
        notify("Choose a table and add pax before continuing.");
        setModal("tables");
        return;
      }
      startCleanServiceOrder("Dining", {
        table: selectedTable,
        area: areaName,
        localPax: tablePaxLocal,
        foreignPax: tablePaxForeign,
        stewardId: person.id,
        capacityOverride,
      });
      notify("Dining setup complete. Registration items are ready.");
      return;
    }
    setDiningSetupInProgress(false);
    setModal(null);
    notify(`${person.name} selected as steward. Registration items are ready.`);
  };

  const handleRemarkPickerFocusExit = () => {
    window.setTimeout(() => {
      const focusedElement = document.activeElement;
      if (focusedElement !== itemRemarkInputRef.current && focusedElement !== remarkPickerToggleRef.current && !remarkPickerPanelRef.current?.contains(focusedElement)) {
        setRemarkPickerOpen(false);
        setRemarkSearch("");
      }
    }, 0);
  };

  const closeItemEditor = () => {
    setModal(null);
    setSelectedProduct(null);
    setEditingCartLineId(null);
    setDiningPersonDraft([]);
    setPaxManagerOpen(false);
    setRemarkPickerOpen(false);
    setRemarkSearch("");
  };

  const getMatchingRegularCartLines = (product: Product) => cart.filter((line) =>
    !line.openItm && !line.isSetMenu
    && line.product.id.trim().toLocaleUpperCase() === product.id.trim().toLocaleUpperCase(),
  );
  const getEditableRegularCartLine = (matchingLines: CartLine[]) => {
    const defaultLine = matchingLines.find((line) => !line.remark.trim() && !line.people?.length);
    return defaultLine ?? (matchingLines.length === 1 ? matchingLines[0] : undefined);
  };

  const openQuantity = (product: Product) => {
    const matchingLines = getMatchingRegularCartLines(product);
    const existingLine = getEditableRegularCartLine(matchingLines);
    setSelectedProduct(existingLine?.product ?? product);
    setQuantity(existingLine ? String(existingLine.qty) : "1");
    setItemRemark(existingLine?.remark ?? "");
    setDiningPersonDraft([...(existingLine?.people ?? [])]);
    setEditingCartLineId(existingLine?.id ?? null);
    if (existingLine) {
      setSelectedLineId(existingLine.id);
      setOpenCartActionsLineId(null);
    }
    setRemarkPickerOpen(false);
    setRemarkSearch("");
    setModal("quantity");
  };

  const openOpenItemEditor = (product: Product) => {
    setSelectedProduct(product);
    setQuantity("1");
    setItemRemark("");
    setOpenItemNameDraft(product.name);
    setOpenItemPriceDraft(String(product.price));
    setEditingCartLineId(null);
    setRemarkPickerOpen(false);
    setRemarkSearch("");
    setModal("open-item");
  };

  const openSetMenuEditor = (product: Product) => {
    setSelectedProduct(product);
    setQuantity("1");
    setComboSelectionDraft({});
    setComboRmksDraft({});
    setEditingCartLineId(null);
    setModal("set-menu");
  };

  const openCartLineEditor = (line: CartLine) => {
    setSelectedLineId(line.id);
    setOpenCartActionsLineId(null);
    setSelectedProduct(line.product);
    setEditingCartLineId(line.id);
    setRemarkPickerOpen(false);
    setRemarkSearch("");
    setQuantity(String(line.qty));
    setItemRemark(line.remark);
    if (line.isSetMenu) {
      setComboSelectionDraft(Object.fromEntries((line.comboSelections ?? []).map((selection) => [
        comboDraftKey(selection.plate, selection.comboTypeCode), selection.itemId,
      ])));
      setComboRmksDraft(Object.fromEntries((line.comboRmks ?? []).map((entry) => [entry.plate, entry.remark])));
      setModal("set-menu");
      return;
    }
    if (line.openItm === "Y") {
      setOpenItemNameDraft(line.openItemDes || line.product.name);
      setOpenItemPriceDraft(String(line.unitPrice));
      setModal("open-item");
      return;
    }
    const assignedPeople = [...(line.people ?? [])];
    setDiningPersonDraft(assignedPeople);
    setModal("quantity");
  };

  const addProduct = (product: Product, qty: number, remark = "", options: CartLineOptions = {}) => {
    const cleanRemark = remark.trim();
    if (editingOrderId && editingSavedOrder) setIsAddingMoreToExistingOrder(true);
    const isSpecialLine = options.openItm === "Y" || options.isSetMenu === true;
    const unitPrice = Number.isFinite(options.unitPrice) ? Number(options.unitPrice) : product.price;
    const people = [...new Set((options.people ?? []).map((person) => person.trim()).filter(Boolean))];
    const lineId = isSpecialLine
      ? `${product.id}::${options.openItm === "Y" ? "open-item" : "set-menu"}::${++cartLineSequence.current}`
      : regularCartLineId(product.id, cleanRemark, people);
    const newLine: CartLine = {
      id: lineId,
      product,
      qty,
      unitPrice,
      remark: cleanRemark,
      ...(people.length ? { people } : {}),
      ...(options.openItm === "Y" ? { openItm: "Y" as const, openItemDes: options.openItemDes?.trim() || product.name } : {}),
      ...(options.isSetMenu ? {
        isSetMenu: true,
        comboSelections: options.comboSelections ?? [],
        comboRmks: options.comboRmks ?? [],
      } : {}),
    };
    setCart((current) => {
      if (isSpecialLine) return [...current, newLine];
      const existing = current.find((line) => line.id === lineId);
      if (existing) {
        return current.map((line) => line.id === lineId ? { ...line, qty: line.qty + qty } : line);
      }
      return [...current, newLine];
    });
    setSelectedLineId(lineId);
    setOpenCartActionsLineId(null);
    setOrderStatus("New");
  };

  const addPreviousOrderLineToNewOrder = (sourceLine: CartLine) => {
    const lineToAdd = cloneCartLine(sourceLine);
    const mergeKey = previousOrderLineMergeKey(lineToAdd);
    const newLineId = `${sourceLine.product.id}::previous-${++cartLineSequence.current}`;
    const existing = cart.find((line) => previousOrderLineMergeKey(line) === mergeKey);
    const selectedId = existing?.id ?? newLineId;
    lineToAdd.id = newLineId;
    lineToAdd.qty = 1;
    setCart((current) => {
      const currentMatch = current.find((line) => previousOrderLineMergeKey(line) === mergeKey);
      if (currentMatch) {
        return current.map((line) => line.id === currentMatch.id ? { ...line, qty: line.qty + 1 } : line);
      }
      return [...current, lineToAdd];
    });
    setSelectedLineId(selectedId);
    setEditingCartLineId(null);
    setOpenCartActionsLineId(null);
    setOrderStatus("New");
    if (editingOrderId) setIsAddingMoreToExistingOrder(true);
    // Keep the Previous Order tab open so staff can add multiple items in sequence.
    notify(`${cartLineName(sourceLine)} added to New Order · Qty +1.`);
  };

  const addOneFromMenu = (product: Product) => {
    addProduct(product, 1);
    notify(`${product.name} added · Qty 1.`);
  };

  const handleProductTap = (product: Product) => {
    if (product.askForPrice) {
      openOpenItemEditor(product);
      return;
    }
    if (product.setMenu) {
      openSetMenuEditor(product);
      return;
    }
    addOneFromMenu(product);
  };

  const confirmQuantity = () => {
    if (!selectedProduct) return;
    const qty = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
    const cleanRemark = itemRemark.trim();
    const people = serviceType === "Dining" && selectedTable
      ? [...new Set(diningPersonDraft.map((person) => person.trim()).filter(Boolean))]
      : [];

    if (editingCartLineId) {
      const line = cart.find((candidate) => candidate.id === editingCartLineId);
      if (line) {
        const updatedLine: CartLine = { ...line, qty, remark: cleanRemark };
        if (people.length) updatedLine.people = people;
        else delete updatedLine.people;
        const matchingLine = cart.find((candidate) =>
          candidate.id !== line.id && !candidate.openItm && !candidate.isSetMenu
          && cartLineMergeKey(candidate) === cartLineMergeKey(updatedLine),
        );
        if (matchingLine) {
          setCart(cart.filter((candidate) => candidate.id !== line.id).map((candidate) =>
            candidate.id === matchingLine.id ? { ...candidate, qty: candidate.qty + qty } : candidate,
          ));
          setSelectedLineId(matchingLine.id);
        } else {
          const baseId = regularCartLineId(line.product.id, cleanRemark, people);
          const nextId = cart.some((candidate) => candidate.id !== line.id && candidate.id === baseId)
            ? `${baseId}::edit-${++cartLineSequence.current}`
            : baseId;
          updatedLine.id = nextId;
          setCart(cart.map((candidate) => candidate.id === line.id ? updatedLine : candidate));
          setSelectedLineId(nextId);
        }
        setOrderStatus("New");
        setOpenCartActionsLineId(null);
        closeItemEditor();
        notify(`${selectedProduct.name} updated in the order.`);
        return;
      }
    }

    addProduct(selectedProduct, qty, cleanRemark, { people });
    closeItemEditor();
    setItemRemark("");
    notify(`${selectedProduct.name} added to the order.`);
  };

  const confirmOpenItem = () => {
    if (!selectedProduct) return;
    const name = openItemNameDraft.trim();
    const rawPrice = openItemPriceDraft.trim();
    const price = Number(rawPrice);
    if (!name) {
      notify("Enter an item name for this open item.");
      return;
    }
    if (!rawPrice || !Number.isFinite(price) || price < 0) {
      notify("Enter a valid open-item price of zero or more.");
      return;
    }
    const qty = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
    if (editingCartLineId) {
      setCart(cart.map((line) => line.id === editingCartLineId
        ? { ...line, qty, unitPrice: price, remark: itemRemark.trim(), openItemDes: name }
        : line));
      setSelectedLineId(editingCartLineId);
      setOrderStatus("New");
      setOpenCartActionsLineId(null);
      closeItemEditor();
      setItemRemark("");
      notify(`${name} updated in the order.`);
      return;
    }
    addProduct(selectedProduct, qty, itemRemark, { unitPrice: price, openItm: "Y", openItemDes: name });
    closeItemEditor();
    setItemRemark("");
    notify(`${name} added to the order.`);
  };

  const confirmSetMenu = () => {
    if (!selectedProduct) return;
    const qty = editorPlateCount;
    const comboRmks = Object.entries(comboRmksDraft)
      .map(([plate, remark]) => ({ plate: Number(plate), remark: remark.trim() }))
      .filter((entry) => Number.isInteger(entry.plate) && entry.plate >= 1 && entry.plate <= qty && entry.remark)
      .sort((left, right) => left.plate - right.plate);
    if (editingCartLineId) {
      setCart(cart.map((line) => line.id === editingCartLineId
        ? { ...line, qty, unitPrice: selectedProduct.price, remark: "", comboSelections: setMenuDraftSelections, comboRmks }
        : line));
      setSelectedLineId(editingCartLineId);
      setOrderStatus("New");
      setOpenCartActionsLineId(null);
      closeItemEditor();
      setComboSelectionDraft({});
      setComboRmksDraft({});
      notify(`Set menu updated · ${qty} plate${qty === 1 ? "" : "s"} · ${money(setMenuDraftTotal)}.`);
      return;
    }
    addProduct(selectedProduct, qty, "", {
      unitPrice: selectedProduct.price,
      isSetMenu: true,
      comboSelections: setMenuDraftSelections,
      comboRmks,
    });
    closeItemEditor();
    setComboSelectionDraft({});
    setComboRmksDraft({});
    notify(`Set menu added · ${qty} plate${qty === 1 ? "" : "s"} · ${money(setMenuDraftTotal)}.`);
  };

  const toggleDiningPerson = (person: string) => {
    setDiningPersonDraft((current) => current.includes(person)
      ? current.filter((candidate) => candidate !== person)
      : [...current, person]);
  };

  const stepQuantity = (delta: number) => {
    setQuantity((current) => String(Math.max(1, Math.min(999, (Number(current) || 0) + delta))));
  };

  const openTablePicker = (targetAreaName = areaName, continueDiningSetup = false, resetPaxCounts = false) => {
    const area = tableAreas.find((entry) => entry.name === targetAreaName) ?? tableAreas[0];
    const [selectedTableNo, selectedTableArea] = selectedTable.split(" · ");
    const retainedTable = area && selectedTableArea === area.name
      ? area.layout.find((table) => table.tableNo === selectedTableNo && table.vacant && !table.reserved)
      : undefined;
    const firstAvailable = area?.layout.find((table) => table.vacant && !table.reserved);
    setAreaName(area?.name ?? targetAreaName);
    setSelectedMapTable((retainedTable ?? firstAvailable)?.tableNo ?? "");
    setPaxDraft(resetPaxCounts
      ? { local: "0", foreign: "0" }
      : { local: String(localPaxCount), foreign: String(foreignPaxCount) });
    setDiningSetupInProgress(continueDiningSetup);
    setTableConfigurationReload((current) => current + 1);
    setModal("tables");
  };

  const selectTableMapArea = (area: DiningArea) => {
    const firstAvailable = area.layout.find((table) => table.vacant && !table.reserved);
    setAreaName(area.name);
    setSelectedMapTable(firstAvailable?.tableNo ?? "");
  };

  const adjustPaxDraft = (key: "local" | "foreign", delta: number) => {
    setCapacityOverride(null);
    setPendingUndersizedTable(null);
    setPaxDraft((current) => {
      const count = Number(current[key]);
      const currentCount = Number.isInteger(count) ? Math.max(0, count) : 0;
      const nextCount = Math.max(0, Math.min(99, currentCount + delta));
      return { ...current, [key]: String(nextCount) };
    });
  };

  const openFloorPaxKeypad = (key: "local" | "foreign") => {
    setFloorPaxKeypadValue("");
    setFloorPaxKeypadTarget(key);
  };

  const handleFloorPaxKeypad = (key: string) => {
    setFloorPaxKeypadValue((current) => {
      if (key === "Clear") return "";
      if (key === "⌫") return current.length > 1 ? current.slice(0, -1) : "";
      if (!/^\d$/.test(key) || current.length >= 2) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  };

  const applyFloorPaxKeypad = () => {
    if (!floorPaxKeypadTarget) return;
    if (!/^\d{1,2}$/.test(floorPaxKeypadValue)) {
      notify("Enter a whole-number pax count from 0 to 99.");
      return;
    }
    setCapacityOverride(null);
    setPendingUndersizedTable(null);
    setPaxDraft((current) => ({ ...current, [floorPaxKeypadTarget]: String(Number(floorPaxKeypadValue)) }));
    setFloorPaxKeypadTarget(null);
    setFloorPaxKeypadValue("");
  };

  const compressPaxPhoto = (source: CanvasImageSource, width: number, height: number) => {
    const maxDimension = 1024;
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.68, 0.58, 0.48, 0.38]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= 480_000) return dataUrl;
    }
    return "";
  };

  const openPaxCamera = (person: string) => {
    setPaxCameraError("");
    setPendingPaxCapture(null);
    setPaxCameraTarget(person);
  };

  const capturePaxPhoto = () => {
    const video = paxCameraVideoRef.current;
    if (!paxCameraTarget || !video?.videoWidth || !video.videoHeight) {
      setPaxCameraError("The camera is not ready yet. Please wait or choose an image file.");
      return;
    }
    const dataUrl = compressPaxPhoto(video, video.videoWidth, video.videoHeight);
    if (!dataUrl) {
      setPaxCameraError("This photo is too large to save. Move closer and try again.");
      return;
    }
    paxCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    paxCameraStreamRef.current = null;
    setPendingPaxCapture({ person: paxCameraTarget, dataUrl });
    setPaxCameraError("");
  };

  const confirmPaxPhoto = () => {
    if (!pendingPaxCapture) return;
    setPaxPhotoDrafts((current) => ({ ...current, [pendingPaxCapture.person]: pendingPaxCapture.dataUrl }));
    closePaxCamera();
  };

  const retakePaxPhoto = () => {
    const person = pendingPaxCapture?.person ?? paxCameraTarget;
    paxCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    paxCameraStreamRef.current = null;
    setPendingPaxCapture(null);
    setPaxCameraTarget(null);
    setPaxCameraError("");
    if (person) window.setTimeout(() => setPaxCameraTarget(person), 0);
  };

  const closePaxCamera = () => {
    paxCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    paxCameraStreamRef.current = null;
    setPaxCameraTarget(null);
    setPendingPaxCapture(null);
    setPaxCameraError("");
  };

  const readPaxPhoto = (file: File, person: string) => loadPaxPhotoFile(person, file);

  const loadPaxPhotoFile = (person: string, file: File) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new window.Image();
    image.onload = () => {
      const dataUrl = compressPaxPhoto(image, image.naturalWidth, image.naturalHeight);
      URL.revokeObjectURL(objectUrl);
      if (!dataUrl) {
        setPaxCameraError("This photo is too large to save. Choose a smaller image.");
        return;
      }
      setPaxPhotoDrafts((current) => ({ ...current, [person]: dataUrl }));
      setPaxCameraTarget(null);
      setPaxCameraError("");
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setPaxCameraError("Could not open that image. Please choose another photo.");
    };
    image.src = objectUrl;
  };

  const openPaxManager = () => {
    setPaxNameDrafts({ ...paxNames });
    setPaxColorDrafts(Object.fromEntries(diningPeople.map((person) => [person, paxColors[person] ?? null])));
    setPaxPhotoDrafts({ ...paxPhotos });
    setPaxManagerOpen(true);
  };

  const savePaxManager = () => {
    const nextNames: Record<string, string> = {};
    const nextColors: Record<string, number> = {};
    const nextPhotos: Record<string, string> = {};
    diningPeople.forEach((person) => {
      const name = (paxNameDrafts[person] ?? "").trim().slice(0, 24);
      if (name) nextNames[person] = name;
      const hue = paxColorDrafts[person];
      if (hue !== null && hue !== undefined) nextColors[person] = hue;
      const photo = paxPhotoDrafts[person];
      if (photo) nextPhotos[person] = photo;
    });
    setPaxNames(nextNames);
    setPaxColors(nextColors);
    setPaxPhotos(nextPhotos);
    setPaxManagerOpen(false);
    notify("Pax details saved.");
  };

  const applyTableSelection = (table: TableLayoutPoint, approval: TableCapacityApproval | null) => {
    const label = tableLabel(table.tableNo);
    const nextTableContext = `${label} · ${areaName}`;
    setSelectedMapTable(table.tableNo);
    setSelectedTable(nextTableContext);
    setLocalPaxCount(tablePaxLocal);
    setForeignPaxCount(tablePaxForeign);
    setPaxDraft({ local: String(tablePaxLocal), foreign: String(tablePaxForeign) });
    setCapacityOverride(approval);
    setPendingUndersizedTable(null);
    if (diningSetupInProgress) {
      setModal("stewards");
      notify(`${label} · ${areaName} selected. Choose a steward.`);
      return;
    }
    setModal(null);
    notify(`${label} · ${areaName} selected.`);
  };

  const confirmUndersizedTable = () => {
    const pending = pendingUndersizedTable;
    if (!pending) return;
    const area = tableAreas.find((entry) => entry.name === pending.areaName);
    const table = area?.layout.find((entry) => entry.tableNo === pending.table.tableNo);
    if (!area || !table || !table.vacant || table.reserved) {
      setPendingUndersizedTable(null);
      notify("That table is no longer available. Choose another table.");
      return;
    }
    if (pending.paxCount !== tablePaxTotal) {
      setPendingUndersizedTable(null);
      notify("The pax count changed. Review the table capacity before continuing.");
      return;
    }
    const seatCapacity = capacityForMapTable(pending.areaName, table);
    const tableContext = `${tableLabel(table.tableNo)} · ${pending.areaName}`;
    if (seatCapacity >= tablePaxTotal) {
      applyTableSelection(table, null);
      return;
    }
    applyTableSelection(table, { tableContext, paxCount: tablePaxTotal, capacity: seatCapacity });
  };

  const confirmTableSelection = (table: TableLayoutPoint) => {
    setSelectedMapTable(table.tableNo);
    if (tableConfigurationLoading) {
      notify("Refreshing live table availability. Please wait a moment.");
      return;
    }
    if (tablePaxTotal < 1) {
      notify("Add at least one local or foreign pax before choosing a table.");
      return;
    }
    if (!table.vacant || table.reserved) {
      notify(table.reserved ? "That table is reserved." : "Choose an available table.");
      return;
    }
    const seatCapacity = capacityForMapTable(areaName, table);
    const tableContext = `${tableLabel(table.tableNo)} · ${areaName}`;
    if (seatCapacity < tablePaxTotal) {
      const alreadyApproved = capacityOverride
        && capacityOverride.tableContext === tableContext
        && capacityOverride.paxCount === tablePaxTotal
        && capacityOverride.capacity === seatCapacity;
      if (alreadyApproved) {
        applyTableSelection(table, capacityOverride);
        return;
      }
      setPendingUndersizedTable({ areaName, table, capacity: seatCapacity, paxCount: tablePaxTotal });
      return;
    }
    applyTableSelection(table, null);
  };

  const startCleanServiceOrder = (
    type: ServiceType,
    details: {
      table?: string;
      area?: string;
      localPax?: number;
      foreignPax?: number;
      stewardId?: string;
      capacityOverride?: TableCapacityApproval | null;
      customer?: CustomerDetails;
    } = {},
  ) => {
    const localPax = type === "Dining" ? details.localPax ?? 1 : 1;
    const foreignPax = type === "Dining" ? details.foreignPax ?? 0 : 0;
    const nextCustomer = type === "Pick Up" || type === "Delivery"
      ? { ...(details.customer ?? EMPTY_CUSTOMER) }
      : { ...EMPTY_CUSTOMER };
    setCart([]);
    setAddedQrOrderKeys(new Set());
    setSelectedLineId(null);
    setOpenCartActionsLineId(null);
    setEditingCartLineId(null);
    setDiningPersonDraft([]);
    setServiceType(type);
    setSelectedTable(type === "Dining" ? details.table ?? "" : "");
    setAreaName(details.area ?? tableAreas[0]?.name ?? "");
    setLocalPaxCount(localPax);
    setForeignPaxCount(foreignPax);
    setPaxNames({});
    setCapacityOverride(details.capacityOverride ? { ...details.capacityOverride } : null);
    setPendingUndersizedTable(null);
    setPaxDraft({ local: String(localPax), foreign: String(foreignPax) });
    setDiningSetupInProgress(false);
    setSteward(type === "Dining" ? details.stewardId ?? steward : "");
    setCustomer(nextCustomer);
    setCustomerDraft({ ...nextCustomer });
    setEditingOrderId(null);
    setEditingReference("");
    setIsAddingMoreToExistingOrder(false);
    setOrderStatus("New");
    setOrderPanelTab("current");
    setOrderPanelOpen(false);
    setActiveSection("registration");
    setItemRemark("");
    serviceSwitchSnapshotRef.current = null;
    setPendingServiceType(null);
    setModal(null);
  };

  const beginServiceSwitch = (type: ServiceType) => {
    if (type === serviceType && pendingServiceType === null) return;
    if (editingOrderId) {
      notify("Start a new registration before changing the service for a sent ticket.");
      return;
    }
    if (type === "Take Away") {
      startCleanServiceOrder("Take Away");
      notify("Take Away selected. The current registration was cleared and a new order is ready.");
      return;
    }
    serviceSwitchSnapshotRef.current = {
      serviceType,
      areaName,
      selectedTable,
      localPaxCount,
      foreignPaxCount,
      paxNames: { ...paxNames },
      paxColors: { ...paxColors },
      paxPhotos: { ...paxPhotos },
      capacityOverride: capacityOverride ? { ...capacityOverride } : null,
      paxDraft: { ...paxDraft },
      diningSetupInProgress,
      selectedMapTable,
      steward,
      customer: { ...customer },
      customerDraft: { ...customerDraft },
      cart: cart.map(cloneCartLine),
      selectedLineId,
      addedQrOrderKeys: new Set(addedQrOrderKeys),
      orderStatus,
      activeSection,
      orderPanelTab,
      orderPanelOpen,
      editingOrderId,
      editingReference,
      itemRemark,
    };
    setPendingServiceType(type);
    setActiveSection("registration");
    setDiningSetupInProgress(false);
    if (type === "Dining") {
      openTablePicker(tableAreas[0]?.name ?? "", true, true);
      return;
    }
    if (type === "Pick Up" || type === "Delivery") {
      setCustomerDraft({ ...EMPTY_CUSTOMER });
      setModal("customer");
      return;
    }
  };

  const chooseServiceType = (type: ServiceType) => {
    if (type === serviceType && pendingServiceType === null) return;
    beginServiceSwitch(type);
  };

  const openDiningPaxEntry = (continueDiningSetup = false) => {
    setPaxDraft({ local: String(localPaxCount), foreign: String(foreignPaxCount) });
    setDiningSetupInProgress(continueDiningSetup);
    setModal("pax");
  };

  const openCustomerDetails = () => {
    setActiveSection("registration");
    setOrderPanelOpen(false);
    setCustomerDraft({ ...customer });
    setModal("customer");
  };

  const openCurrentContext = () => {
    if (serviceType === "Dining") {
      if (isAddingMoreToExistingOrder) {
        notify("The table is fixed while adding items to an existing order.");
        return;
      }
      openTablePicker(areaName, false);
    } else if (serviceType === "Pick Up" || serviceType === "Delivery") {
      openCustomerDetails();
    } else {
      notify("This order is set to Take Away.");
    }
  };

  const saveCustomer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetService = pendingServiceType ?? serviceType;
    const digits = customerDraft.phone.replace(/\D/g, "");
    const requiresContact = targetService === "Pick Up" || targetService === "Delivery";
    if ((requiresContact || digits.length > 0) && digits.length < 9) {
      notify("Enter a valid contact number.");
      return;
    }
    if (targetService === "Delivery" && !customerDraft.address.trim()) {
      notify("Enter a delivery address.");
      return;
    }
    const savedCustomer = {
      ...customerDraft,
      phone: customerDraft.phone.trim(),
      name: customerDraft.name.trim() || (requiresContact || digits.length > 0 ? "Customer" : ""),
      address: customerDraft.address.trim(),
    };
    if (pendingServiceType) {
      startCleanServiceOrder(pendingServiceType, { customer: savedCustomer });
      notify(`${targetService} confirmed. A clean order is ready.`);
      return;
    }
    setCustomer(savedCustomer);
    setCustomerDraft(savedCustomer);
    setModal(null);
    setActiveSection("registration");
    setOrderPanelOpen(false);
    notify("Customer details saved. Add items from the Registration menu.");
  };

  const confirmPaxCounts = () => {
    const local = Number(paxDraft.local);
    const foreign = Number(paxDraft.foreign);
    const validCount = (value: number, raw: string) => raw.trim() !== "" && Number.isInteger(value) && value >= 0 && value <= 99;
    if (!validCount(local, paxDraft.local) || !validCount(foreign, paxDraft.foreign)) {
      notify("Enter whole-number local and foreign pax counts from 0 to 99.");
      return;
    }
    if (local + foreign < 1) {
      notify("At least one local or foreign guest is required.");
      return;
    }
    const requestedPaxCount = local + foreign;
    const existingApprovalMatches = Boolean(
      capacityOverride
      && capacityOverride.tableContext === selectedTable
      && capacityOverride.paxCount === requestedPaxCount
      && capacityOverride.capacity === selectedDiningCapacity,
    );
    if (!pendingServiceType && serviceType === "Dining" && (
      !selectedTable
      || (selectedDiningCapacity < requestedPaxCount && !existingApprovalMatches)
    )) {
      setLocalPaxCount(local);
      setForeignPaxCount(foreign);
      setCapacityOverride(null);
      openTablePicker(areaName, false);
      setPaxDraft({ local: String(local), foreign: String(foreign) });
      notify(selectedTable
        ? `Selected table capacity is ${selectedDiningCapacity}, but your party has ${requestedPaxCount} pax. Choose a table or confirm an undersized one.`
        : "Choose a table with capacity for the current pax count.");
      return;
    }
    if (pendingServiceType === "Dining") {
      if (!selectedTable) {
        notify("Choose a table before confirming Dining.");
        setModal("tables");
        return;
      }
      if (!steward) {
        notify("Choose a steward before confirming Dining.");
        setModal("stewards");
        return;
      }
      startCleanServiceOrder("Dining", {
        table: selectedTable,
        area: areaName,
        localPax: local,
        foreignPax: foreign,
        stewardId: steward,
        capacityOverride,
      });
      notify("Dining confirmed. A clean order is ready.");
      return;
    }
    setLocalPaxCount(local);
    setForeignPaxCount(foreign);
    setCapacityOverride(existingApprovalMatches ? capacityOverride : null);
    setDiningSetupInProgress(false);
    setModal(null);
    setActiveSection("registration");
    setOrderPanelOpen(false);
    notify("Dining setup complete. Add items from the Registration menu.");
  };

  const changeLineQty = (lineId: string, delta: number) => {
    setCart((current) => current
      .map((line) => {
        if (line.id !== lineId) return line;
        const qty = line.qty + delta;
        if (qty < 1) return { ...line, qty };
        if (line.isSetMenu && delta < 0) {
          return {
            ...line,
            qty,
            comboSelections: (line.comboSelections ?? []).filter((selection) => selection.plate <= qty),
            comboRmks: (line.comboRmks ?? []).filter((entry) => entry.plate <= qty),
          };
        }
        return { ...line, qty };
      })
      .filter((line) => line.qty > 0));
    setOpenCartActionsLineId((current) => current === lineId ? null : current);
    setOrderStatus("New");
  };

  const revealCartLineActions = (lineId: string) => {
    setSelectedLineId(lineId);
    setOpenCartActionsLineId((current) => current === lineId ? null : lineId);
  };

  const handleCartItemPointerDown = (lineId: string, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== "touch") return;
    // This event-time clock read is intentionally not part of render calculation.
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    const previousTap = lastCartItemTapRef.current;
    if (previousTap?.lineId === lineId && now - previousTap.timestamp <= 450) {
      lastCartItemTapRef.current = null;
      lastTouchDoubleTapAtRef.current = now;
      setSelectedLineId(lineId);
      setOpenCartActionsLineId((current) => current === lineId ? null : lineId);
      event.preventDefault();
      return;
    }
    lastCartItemTapRef.current = { lineId, timestamp: now };
  };

  const handleCartItemDoubleClick = (lineId: string) => {
    // This event-time clock read is intentionally not part of render calculation.
    // eslint-disable-next-line react-hooks/purity
    if (Date.now() - lastTouchDoubleTapAtRef.current <= 500) return;
    revealCartLineActions(lineId);
  };

  const removeLine = (lineId: string) => {
    setCart((current) => current.filter((line) => line.id !== lineId));
    setSelectedLineId((current) => current === lineId ? null : current);
    setOpenCartActionsLineId((current) => current === lineId ? null : current);
    setOrderStatus("New");
  };

  const resetOrder = (showMessage = true) => {
    setCart([]);
    setAddedQrOrderKeys(new Set());
    setSelectedLineId(null);
    setOpenCartActionsLineId(null);
    setEditingCartLineId(null);
    setDiningPersonDraft([]);
    setServiceType("Take Away");
    setSelectedTable("");
    setLocalPaxCount(1);
    setForeignPaxCount(0);
    setPaxNames({});
    setPaxColors({});
    setPaxPhotos({});
    setCapacityOverride(null);
    setPendingUndersizedTable(null);
    setPaxManagerOpen(false);
    setFloorPaxKeypadTarget(null);
    setFloorPaxKeypadValue("");
    setPaxDraft({ local: "1", foreign: "0" });
    setDiningSetupInProgress(false);
    setPendingServiceType(null);
    serviceSwitchSnapshotRef.current = null;
    setCustomer(EMPTY_CUSTOMER);
    setCustomerDraft(EMPTY_CUSTOMER);
    setSteward("");
    setEditingOrderId(null);
    setEditingReference("");
    setIsAddingMoreToExistingOrder(false);
    setOrderStatus("New");
    setOrderPanelTab("current");
    setOrderPanelOpen(false);
    setItemRemark("");
    setPaymentOrderId(null);
    setPaymentFullscreen(false);
    setPaymentKeypadTarget(null);
    setMobilePaymentView("orders");
    setModal(null);
    setSelectedProduct(null);
    setQuantity("1");
    setNotepadView("pos");
    setNotepadRows([createEmptyNotepadRow()]);
    setNotepadFocus(null);
    if (showMessage) notify("A new order is ready.");
  };

  const sendKitchenTicket = async () => {
    if (!cart.length) {
      notify("Add menu items before sending KOT / BOT.");
      return;
    }
    if (serviceType === "Dining" && (
      !selectedTable
      || (selectedDiningCapacity < registrationPaxTotal && !hasCurrentCapacityOverride)
    )) {
      openTablePicker(areaName, false);
      notify(selectedTable
        ? `Selected table capacity is ${selectedDiningCapacity}, but this order has ${registrationPaxTotal} pax. Choose a table or confirm the smaller table.`
        : "Select a table before sending KOT / BOT.");
      return;
    }
    if ((serviceType === "Pick Up" || serviceType === "Delivery") && (!customer.phone || (serviceType === "Delivery" && !customer.address))) {
      setCustomerDraft({ ...customer });
      setModal("customer");
      notify("Add the customer details before sending KOT / BOT.");
      return;
    }
    if (serviceType === "Dining" && !currentSteward) {
      if (stewardsLoading) notify("The steward list is still loading.");
      else if (stewards.length) {
        setDiningSetupInProgress(true);
        setPaxDraft({ local: String(localPaxCount), foreign: String(foreignPaxCount) });
        openStewardPicker();
        notify("Select a steward before sending KOT / BOT.");
      } else notify(stewardsError || "No enabled stewards were found for this location.");
      return;
    }

    const existingOrder = editingOrderId ? orders.find((order) => order.id === editingOrderId) : undefined;
    const orderId = editingOrderId ?? `pos-${orderIdSequence}`;
    let reference = existingOrder?.reference || currentReference;
    // Only this unsent cart batch belongs to the new KOT/BOT. Merge it into the
    // in-session order summary separately so previously sent lines are not resent.
    const currentTicketLines = cart.map(cloneCartLine);

    // ── Write this batch to Tbl_HoldUps (kitchen/bar ticket feed) ──
    // One row per cart line of the NEW batch only (Add More sends just the
    // new lines). If the write fails the whole KOT/BOT is aborted so nothing
    // is half-sent: local state stays untouched and the user can retry.
    const holdUpRows = currentTicketLines.map((line) => ({
      itemCode: line.product.id.trim(),
      itemDes: (line.product.name || "").trim(),
      qty: line.qty,
      salesPrice: line.unitPrice,
      itmCost: line.product.cost ?? 0,
      kotBot: (line.product.kotBot ?? "").trim().toUpperCase() === "B" ? "B" : "K",
      openItm: line.openItm === "Y" ? "Y" : "N",
      openItemDes: (line.openItemDes ?? "").trim(),
      setMenu: line.isSetMenu ? 1 : 0,
      people: line.people ?? [],
    }));
    let savedHoldUpSources: HoldUpsSourceGroup[] = [...(existingOrder?.holdUpsSources ?? [])];
    setKotSending(true);
    try {
      const holdUpRes = await fetch("/api/pos/holdups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceType,
          tableGroupId: serviceType === "Dining" ? selectedTableGroupId : "",
          // Dining → table number; every other mode → the order's own
          // reference (TA00023 / PU00001 / DL00001), which is its TableNo.
          tableNo: serviceType === "Dining"
            ? (selectedTable.split(" · ")[0] ?? "")
            : serviceType === "Take Away" && !existingOrder
              ? ""
              : reference,
          stewardId: currentSteward?.id ?? steward,
          localPax: localPaxCount,
          foreignPax: foreignPaxCount,
          paxAssignments: serviceType === "Dining" ? paxNames : {},
          paxColors: serviceType === "Dining" ? paxColors : {},
          paxImages: serviceType === "Dining" ? paxPhotos : {},
          rows: holdUpRows,
        }),
      });
      if (!holdUpRes.ok) {
        const failure = await holdUpRes.json().catch(() => null);
        notify(failure?.error || "KOT write failed — nothing was sent. Please try again.");
        return;
      }
      const savedPayload = await holdUpRes.json().catch(() => null) as { sourceGroups?: HoldUpsSourceGroup[]; tableNo?: string } | null;
      if (serviceType === "Take Away" && !existingOrder && savedPayload?.tableNo) reference = savedPayload.tableNo;
      const returnedSources = Array.isArray(savedPayload?.sourceGroups) ? savedPayload.sourceGroups : [];
      savedHoldUpSources = [...new Map([...savedHoldUpSources, ...returnedSources].map((source) => {
        const key = `${source.tableNo}::${source.orderDay}`;
        const previous = savedHoldUpSources.find((entry) => `${entry.tableNo}::${entry.orderDay}` === key);
        return [key, previous && previous.cutoff > source.cutoff ? previous : source] as const;
      })).values()];
    } catch {
      notify("KOT write failed — nothing was sent. Check the database connection and try again.");
      return;
    } finally {
      setKotSending(false);
    }

    const updatedOrderLines = mergeTicketLines(existingOrder?.lines ?? [], currentTicketLines);
    const ticketTotal = updatedOrderLines.reduce((sum, line) => sum + cartLineAmount(line), 0);
    const ticketItemCount = distinctCartItemCount(updatedOrderLines);
    const currentTicketItemCount = distinctCartItemCount(currentTicketLines);
    const now = new Date().toLocaleTimeString("en-LK", { hour: "2-digit", minute: "2-digit" });
    const savedOrder: PosOrder = {
      id: orderId,
      holdUpsSources: savedHoldUpSources,
      reference,
      serviceType,
      time: now,
      steward: currentSteward ?? (steward ? { id: steward, name: stewards.find((person) => person.id === steward)?.name ?? "", picture: stewards.find((person) => person.id === steward)?.picture ?? null } : { id: "", name: "", picture: null }),
      lines: updatedOrderLines,
      total: ticketTotal,
      items: ticketItemCount,
      status: "Preparing",
      tableContext: serviceType === "Dining" ? selectedTable : "",
      tableGroupId: serviceType === "Dining" ? selectedTableGroupId : "",
      localPax: serviceType === "Dining" ? localPaxCount : 0,
      foreignPax: serviceType === "Dining" ? foreignPaxCount : 0,
      paxNames: { ...paxNames },
      paxColors: { ...paxColors },
      paxPhotos: { ...paxPhotos },
      capacityOverride: serviceType === "Dining" && selectedDiningCapacity < registrationPaxTotal && hasCurrentCapacityOverride && capacityOverride
        ? { ...capacityOverride }
        : null,
      customer: { ...customer },
    };

    setOrders((current) => current.some((order) => order.id === orderId)
      ? current.map((order) => order.id === orderId ? savedOrder : order)
      : [savedOrder, ...current]);
    if (editingOrderId && settledOrderIds.has(orderId)) {
      setSettledOrderIds((current) => { const next = new Set(current); next.delete(orderId); return next; });
    }
    if (!editingOrderId) {
      setOrderIdSequence((current) => current + 1);
      if (serviceType === "Take Away") setTakeawaySequence((current) => current + 1);
      if (serviceType === "Pick Up") setPickupSequence((current) => current + 1);
      if (serviceType === "Delivery") setDeliverySequence((current) => current + 1);
    }

    setOrderServiceFilter(serviceType);
    setOrdersSearch("");
    setModal(null);
    resetOrder(false);
    setActiveSection("registration");
    notify(existingOrder
      ? `KOT / BOT batch recorded · ${currentTicketItemCount} new item${currentTicketItemCount === 1 ? "" : "s"} added to ${reference}; previous items were not resent. A clean New Order is ready.`
      : `KOT / BOT batch recorded · ${reference} added to Orders. A clean New Order is ready.`);
    // Refresh the panel from HoldUps so the DB copy of this order replaces
    // nothing (session copy wins) and other devices' tickets show up too.
    void refreshOrdersFromHoldups();
  };

  const addMoreToOrder = (order: PosOrder) => {
    const orderTableContext = order.tableContext || (order.serviceType === "Dining" ? order.reference : "");
    const [orderTableNo = "", savedAreaName = ""] = orderTableContext.split(" · ");
    const savedArea = order.tableGroupId
      ? tableAreas.find((area) => normalizedTableGroup(area.groupId) === normalizedTableGroup(order.tableGroupId))
      : tableAreas.find((area) => area.name === savedAreaName);
    const resolvedTableContext = order.serviceType === "Dining" && savedArea
      ? `${orderTableNo} · ${savedArea.name}`
      : orderTableContext;
    setEditingOrderId(order.id);
    setEditingReference(order.reference);
    setIsAddingMoreToExistingOrder(true);
    setServiceType(order.serviceType);
    setSelectedTable(resolvedTableContext);
    setOpenCartActionsLineId(null);
    setEditingCartLineId(null);
    setDiningPersonDraft([]);
    setLocalPaxCount(order.localPax);
    setForeignPaxCount(order.foreignPax);
    setPaxNames({ ...order.paxNames });
    setPaxColors({ ...order.paxColors });
    setPaxPhotos({ ...order.paxPhotos });
    setCapacityOverride(order.capacityOverride ? { ...order.capacityOverride } : null);
    setPendingUndersizedTable(null);
    setPaxDraft({ local: String(order.localPax), foreign: String(order.foreignPax) });
    setDiningSetupInProgress(false);
    if (savedArea) setAreaName(savedArea.name);
    setCustomer({ ...order.customer });
    setCustomerDraft({ ...order.customer });
    setSteward(order.steward.id);
    setAddedQrOrderKeys(new Set());
    setCart([]);
    setSelectedLineId(null);
    setOrderStatus("New");
    setActiveSection("registration");
    setOrderPanelTab("current");
    setOrderPanelOpen(false);
    setModal(null);
    notify(`Add more items to ${order.reference}.`);
  };

  const startNewRegistration = () => {
    resetOrder(false);
    setPaymentKeypadTarget(null);
    setPaymentOrderId(null);
    setMobilePaymentView("orders");
    setActiveSection("registration");
    setModal(null);
    notify("Start a new order registration.");
  };

  const openTableTransferWorkflow = async () => {
    setOptionsOpen(false);
    setTableTransferOrderId(null);
    setTableTransferTarget("");
    setTableTransferError("");
    setTableTransferOpen(true);
    setTableTransferLoading(true);
    await refreshOrdersFromHoldups();
    setTableTransferLoading(false);
  };

  const cancelTableTransfer = () => {
    setTableTransferOpen(false);
    setTableTransferOrderId(null);
    setTableTransferTarget("");
    setTableTransferError("");
  };

  const confirmTableTransfer = async () => {
    if (!tableTransferOrder || tableTransferOrder.serviceType !== "Dining" || !tableTransferOrder.id.startsWith("holdup-")) {
      setTableTransferError("Select an open Dining order from HoldUps.");
      return;
    }
    const actual = tableTransferDestinations.find((destination) => destination.id === tableTransferTarget);
    if (!actual) {
      setTableTransferError("Select an available enabled database table as the destination.");
      return;
    }
    const sourceTable = tableTransferOrder.tableContext.split(" · ")[0].trim() || tableTransferOrder.reference.trim();
    const orderDate = tableTransferOrder.id.match(/-(\d{4}-\d{2}-\d{2})$/)?.[1];
    if (!sourceTable || !orderDate) {
      setTableTransferError("This order has no reliable HoldUps table/date reference. Refresh the open orders.");
      return;
    }
    if (normalizedTableNo(sourceTable) === normalizedTableNo(actual.tableNo)) {
      setTableTransferError("Choose a different destination from the current table.");
      return;
    }

    setTableTransferSaving(true);
    setTableTransferError("");
    try {
      const response = await fetch("/api/pos/table-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceTable, targetTable: actual.tableNo, orderDate }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(typeof payload?.error === "string" ? payload.error : "Table transfer failed. Please try again.");
      }
      setTableTransferOpen(false);
      setTableTransferOrderId(null);
      setTableTransferTarget("");
      await refreshOrdersFromHoldups();
      notify(`Transferred ${sourceTable} to ${actual.tableNo}. Updated ${payload.updatedRows} HoldUps item rows.`);
    } catch (error) {
      setTableTransferError(error instanceof Error ? error.message : "Table transfer failed. Please try again.");
    } finally {
      setTableTransferSaving(false);
    }
  };

  const openStewardTransferWorkflow = async () => {
    setOptionsOpen(false);
    setStewardTransferOrderId(null);
    setStewardTransferNewId("");
    setStewardTransferError("");
    setStewardTransferPickerOpen(false);
    setStewardTransferSearch("");
    setStewardTransferOpen(true);
    setStewardTransferLoading(true);
    await refreshOrdersFromHoldups();
    setStewardTransferLoading(false);
  };

  const cancelStewardTransfer = () => {
    setStewardTransferOpen(false);
    setStewardTransferPickerOpen(false);
    setStewardTransferOrderId(null);
    setStewardTransferNewId("");
    setStewardTransferSearch("");
    setStewardTransferError("");
  };

  const confirmStewardTransfer = () => {
    if (!stewardTransferOrder || stewardTransferOrder.serviceType !== "Dining" || !stewardTransferTarget) {
      setStewardTransferError("Select an open Dining order and a new steward.");
      return;
    }
    if (stewardTransferOrder.steward.id === stewardTransferTarget.id) {
      setStewardTransferError("Choose a different steward from the current steward.");
      return;
    }
    setOrders((current) => current.map((order) => order.id === stewardTransferOrder.id
      ? { ...order, steward: stewardTransferTarget }
      : order));
    setStewardTransferOpen(false);
    setStewardTransferError("");
    notify(`Assigned ${stewardTransferOrder.reference} to ${stewardTransferTarget.name} for this POS session. HoldUps was not changed.`);
  };

  const openMergeTablesWorkflow = async () => {
    setOptionsOpen(false);
    setMergeServiceFilter("Dining");
    setMergeTargetOrderId(null);
    setMergePreviewOrderId(null);
    setMergeSourceOrderId("");
    setMergeSourceOrderIds([]);
    setMergeTablesError("");
    setMergeTablesOpen(true);
    setMergeTablesLoading(true);
    await refreshOrdersFromHoldups();
    setMergeTablesLoading(false);
  };

  const addMergeSourceOrder = (candidateId = mergeSourceOrderId) => {
    if (!candidateId || candidateId === mergeTargetOrderId) return;
    const source = orders.find((order) => order.id === candidateId);
    const target = mergeTargetOrderId ? orders.find((order) => order.id === mergeTargetOrderId) : null;
    if (!source || source.serviceType !== mergeServiceFilter || settledOrderIds.has(source.id)) {
      setMergeTablesError("Choose an open source bill in the selected service mode.");
      return;
    }
    if (target && source.serviceType !== target.serviceType) {
      setMergeTablesError("Merge Dine-in with Dine-in or Take Away with Take Away.");
      return;
    }
    setMergeSourceOrderIds((current) => current.includes(source.id) ? current : [...current, source.id]);
    setMergeSourceOrderId(source.id);
    setMergePreviewOrderId(source.id);
    setMergeTablesError("");
  };

  const removeMergeSourceOrder = (orderId: string) => {
    setMergeSourceOrderIds((current) => current.filter((id) => id !== orderId));
    if (mergePreviewOrderId === orderId) setMergePreviewOrderId(mergeTargetOrderId);
    if (mergeSourceOrderId === orderId) setMergeSourceOrderId("");
    setMergeTablesError("");
  };

  const clearMergeTablesDraft = () => {
    setMergeTargetOrderId(null);
    setMergePreviewOrderId(null);
    setMergeSourceOrderId("");
    setMergeSourceOrderIds([]);
    setMergeTablesError("");
  };

  const cancelMergeTables = () => {
    setMergeTablesOpen(false);
    clearMergeTablesDraft();
    setMergeTablesLoading(false);
  };

  const confirmMergeTables = () => {
    const target = orders.find((order) => order.id === mergeTargetOrderId);
    const sources = mergeSourceOrderIds.map((id) => orders.find((order) => order.id === id)).filter((order): order is PosOrder => Boolean(order));
    if (!target || !sources.length) {
      setMergeTablesError("Select a main table and at least one source table.");
      return;
    }
    if (sources.some((order) => order.serviceType !== target.serviceType || order.id === target.id || settledOrderIds.has(order.id))) {
      setMergeTablesError("Only open bills in the same service mode can be merged.");
      return;
    }

    let nextPersonNumber = Math.max(target.localPax + target.foreignPax, maxAssignedPersonNumber(target.lines));
    const paxNames: Record<string, string> = { ...target.paxNames };
    const paxColors: Record<string, number> = { ...target.paxColors };
    const paxPhotos: Record<string, string> = { ...target.paxPhotos };
    const mergedLines = target.lines.map(cloneCartLine);
    for (const [sourceIndex, source] of sources.entries()) {
      const sourceKeys = new Set<string>([
        ...Object.keys(source.paxNames), ...Object.keys(source.paxColors), ...Object.keys(source.paxPhotos),
        ...source.lines.flatMap((line) => line.people ?? []),
        ...Array.from({ length: Math.max(0, source.localPax + source.foreignPax) }, (_, index) => `P${index + 1}`),
      ]);
      const personMap: Record<string, string> = {};
      for (const person of [...sourceKeys].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))) {
        nextPersonNumber += 1;
        if (nextPersonNumber > 99) {
          setMergeTablesError("This merge exceeds the supported 99 Pax labels. Remove a source table and try again.");
          return;
        }
        const nextPerson = `P${nextPersonNumber}`;
        personMap[person] = nextPerson;
        if (source.paxNames[person]) paxNames[nextPerson] = source.paxNames[person];
        if (source.paxColors[person] !== undefined) paxColors[nextPerson] = source.paxColors[person];
        if (source.paxPhotos[person]) paxPhotos[nextPerson] = source.paxPhotos[person];
      }
      source.lines.forEach((line, lineIndex) => {
        const copy = cloneCartLine(line);
        copy.id = `${line.id}-merged-${sourceIndex + 1}-${lineIndex + 1}`;
        copy.people = (line.people ?? []).map((person) => personMap[person] ?? person);
        mergedLines.push(copy);
      });
    }
    const mergedIds = new Set(sources.map((order) => order.id));
    mergedIds.forEach((id) => mergedSourceOrderIdsRef.current.add(id));
    const combined: PosOrder = {
      ...target,
      holdUpsSources: [...new Map([...(target.holdUpsSources ?? []), ...sources.flatMap((order) => order.holdUpsSources ?? [])]
        .map((source) => [`${source.tableNo}::${source.orderDay}`, source])).values()],
      lines: mergedLines,
      total: target.total + sources.reduce((sum, order) => sum + order.total, 0),
      items: distinctCartItemCount(mergedLines),
      localPax: target.localPax + sources.reduce((sum, order) => sum + order.localPax, 0),
      foreignPax: target.foreignPax + sources.reduce((sum, order) => sum + order.foreignPax, 0),
      paxNames,
      paxColors,
      paxPhotos,
    };
    setOrders((current) => [combined, ...current.filter((order) => order.id !== target.id && !mergedIds.has(order.id))]);
    setMergeTablesOpen(false);
    clearMergeTablesDraft();
    notify(`Merged ${sources.length} table${sources.length === 1 ? "" : "s"} into ${target.reference} for this POS session. HoldUps was not changed.`);
  };

  const openSplitBillWorkflow = () => {
    const openDineOrTakeaway = orders.filter((order) => (order.serviceType === "Dining" || order.serviceType === "Take Away") && !settledOrderIds.has(order.id));
    if (!openDineOrTakeaway.length) {
      notify("There are no open Dine-in or Take Away bills to split.");
      setOptionsOpen(false);
      return;
    }
    setSplitBillServiceFilter(openDineOrTakeaway.some((order) => order.serviceType === "Dining") ? "Dining" : "Take Away");
    setOptionsOpen(false);
    setSplitBillOrderId(null);
    setSplitBillCount(0);
    setSplitBillGuestGroups({});
    setSplitBillLineQuantities({});
    setSplitBillNames([]);
    setSplitBillError("");
    setSplitBillOpen(true);
  };

  const splitItemUnitCount = (order: PosOrder) => order.lines.reduce((sum, line) => sum + Math.max(0, Math.floor(Number(line.qty) || 0)), 0);

  const makeSplitAllocation = (order: PosOrder, count: number) => {
    const allocations: Record<string, Record<string, number>> = {};
    let unitCursor = 0;
    order.lines.forEach((line) => {
      const quantity = Math.max(0, Math.floor(Number(line.qty) || 0));
      const rowAllocation: Record<string, number> = Object.fromEntries(Array.from({ length: count }, (_, index) => [`B${index + 1}`, 0]));
      for (let unit = 0; unit < quantity; unit += 1) {
        const billKey = `B${(unitCursor % count) + 1}`;
        rowAllocation[billKey] += 1;
        unitCursor += 1;
      }
      allocations[line.id] = rowAllocation;
    });
    return allocations;
  };

  const selectOrderForSplit = (order: PosOrder) => {
    const unitCount = splitItemUnitCount(order);
    if (unitCount < 2) {
      setSplitBillError("This order needs at least two item units to create two non-empty bills.");
      return;
    }
    const initialCount = 2;
    const paxCount = Math.max(0, order.localPax + order.foreignPax, maxAssignedPersonNumber(order.lines));
    const paxIds = Array.from({ length: Math.min(30, paxCount) }, (_, index) => `P${index + 1}`);
    setSplitBillOrderId(order.id);
    setSplitBillCount(initialCount);
    setSplitBillGuestGroups(Object.fromEntries(paxIds.map((person, index) => [person, index % initialCount])));
    setSplitBillLineQuantities(makeSplitAllocation(order, initialCount));
    setSplitBillNames([order.tableContext.split(" · ")[0] || order.reference, "Bill 2"]);
    setSplitBillError("");
  };

  const chooseSplitBillCount = (count: number) => {
    if (!splitBillOrder || count < 2 || count > splitItemUnitCount(splitBillOrder)) return;
    setSplitBillCount(count);
    setSplitBillGuestGroups(Object.fromEntries(splitBillPaxIds.map((person, index) => [person, index % count])));
    setSplitBillNames(Array.from({ length: count }, (_, index) => index === 0
      ? splitBillOrder.tableContext.split(" · ")[0] || splitBillOrder.reference
      : `Bill ${index + 1}`));
    setSplitBillLineQuantities(makeSplitAllocation(splitBillOrder, count));
    setSplitBillError("");
  };

  const setSplitLineBillQuantity = (line: CartLine, billIndex: number, rawValue: string) => {
    if (billIndex < 0 || billIndex >= splitBillCount) return;
    const totalQuantity = Math.max(0, Math.floor(Number(line.qty) || 0));
    const keys = Array.from({ length: splitBillCount }, (_, index) => `B${index + 1}`);
    const currentAllocation = splitBillLineQuantities[line.id] ?? Object.fromEntries(keys.map((key) => [key, 0]));
    const targetKey = `B${billIndex + 1}`;
    const currentValue = Number(currentAllocation[targetKey] ?? 0);
    const requestedValue = Math.max(0, Math.min(totalQuantity, Math.floor(Number(rawValue) || 0)));
    const otherKeys = keys.filter((key) => key !== targetKey);
    const nextAllocation = { ...currentAllocation };
    const targetValue = Math.min(requestedValue, currentValue + otherKeys.reduce((sum, key) => sum + Number(currentAllocation[key] ?? 0), 0));
    const delta = targetValue - currentValue;
    if (delta > 0) {
      let remaining = delta;
      for (const key of otherKeys) {
        const moved = Math.min(remaining, Number(nextAllocation[key] ?? 0));
        nextAllocation[key] = Number(nextAllocation[key] ?? 0) - moved;
        remaining -= moved;
        if (!remaining) break;
      }
      nextAllocation[targetKey] = currentValue + delta;
    } else if (delta < 0) {
      nextAllocation[targetKey] = targetValue;
      const recipientKey = otherKeys[0];
      if (recipientKey) nextAllocation[recipientKey] = Number(nextAllocation[recipientKey] ?? 0) - delta;
    }
    setSplitBillLineQuantities((current) => ({ ...current, [line.id]: nextAllocation }));
  };

  const openSplitBillName = (billIndex: number) => {
    setSplitBillNameIndex(billIndex);
    setSplitBillNameDraft(splitBillNames[billIndex] ?? `Bill ${billIndex + 1}`);
  };

  const saveSplitBillName = () => {
    if (splitBillNameIndex === null) return;
    const name = splitBillNameDraft.trim().slice(0, 40);
    if (!name) {
      setSplitBillError("Enter a name for this secondary bill.");
      return;
    }
    const duplicate = splitBillNames.some((value, index) => index !== splitBillNameIndex && value.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
    if (duplicate) {
      setSplitBillError("Each bill needs a different name.");
      return;
    }
    setSplitBillNames((current) => current.map((value, index) => index === splitBillNameIndex ? name : value));
    setSplitBillNameIndex(null);
    setSplitBillNameDraft("");
    setSplitBillError("");
  };

  const confirmSplitBill = () => {
    if (!splitBillOrder || splitBillCount < 2) return;
    const groupId = `split-${splitBillOrder.id}-${Date.now()}`;
    const createdOrders: PosOrder[] = [];
    for (let billIndex = 0; billIndex < splitBillCount; billIndex += 1) {
      const billPeople = splitBillPaxIds.filter((person) => splitBillGuestGroups[person] === billIndex);
      const billKey = `B${billIndex + 1}`;
      const billLines = splitBillOrder.lines.flatMap((line) => {
        const allocation = splitBillLineQuantities[line.id] ?? {};
        const quantity = Math.max(0, Math.floor(Number(allocation[billKey] ?? 0)));
        if (quantity <= 0) return [];
        const linePeople = (line.people ?? []).filter((person) => billPeople.includes(person));
        return [{ ...cloneCartLine(line), id: `${line.id}-split-${billIndex + 1}`, qty: quantity, people: linePeople }];
      });
      if (!billLines.length) {
        setSplitBillError(`${billIndex === 0 ? "The primary bill" : `Bill ${billIndex + 1}`} has no items. Move at least one existing item unit into this bill.`);
        return;
      }
      const name = billIndex === 0
        ? splitBillOrder.tableContext.split(" · ")[0] || splitBillOrder.reference
        : (splitBillNames[billIndex] ?? `Bill ${billIndex + 1}`).trim();
      const localLimit = splitBillOrder.localPax;
      const localPax = billPeople.filter((person) => Number(person.slice(1)) <= localLimit).length;
      const foreignPax = billPeople.length - localPax;
      const area = splitBillOrder.tableContext.split(" · ")[1] || "Split bill";
      const subset = (source: Record<string, string | number | string[]>) => Object.fromEntries(billPeople.filter((person) => source[person] !== undefined).map((person) => [person, source[person]]));
      createdOrders.push({
        ...splitBillOrder,
        id: billIndex === 0 ? splitBillOrder.id : `${groupId}-bill-${billIndex + 1}`,
        splitGroupId: groupId,
        reference: billIndex === 0 ? splitBillOrder.reference : name,
        tableContext: billIndex === 0 ? splitBillOrder.tableContext : `${name} · ${area}`,
        localPax,
        foreignPax,
        paxNames: subset(splitBillOrder.paxNames) as Record<string, string>,
        paxColors: subset(splitBillOrder.paxColors) as Record<string, number>,
        paxPhotos: subset(splitBillOrder.paxPhotos) as Record<string, string>,
        lines: billLines,
        total: billLines.reduce((sum, line) => sum + cartLineAmount(line), 0),
        items: distinctCartItemCount(billLines),
      });
    }
    setOrders((current) => [...createdOrders, ...current.filter((order) => order.id !== splitBillOrder.id)]);
    setSplitBillOpen(false);
    setSplitBillOrderId(null);
    setSplitBillError("");
    notify(`Split created in this POS session · ${splitBillCount} bills. Database saving is not connected.`);
  };

  const cancelSplitBill = () => {
    setSplitBillOpen(false);
    setSplitBillOrderId(null);
    setSplitBillCount(0);
    setSplitBillGuestGroups({});
    setSplitBillLineQuantities({});
    setSplitBillNames([]);
    setSplitBillNameIndex(null);
    setSplitBillNameDraft("");
    setSplitBillError("");
  };

  const openPaymentForOrder = (order: PosOrder) => {
    if (settledOrderIds.has(order.id)) return;
    setCustomerSlipRefNo(null);
    setPaymentItemsModalOpen(false);
    setPaymentBreakdownExpanded(false);
    // Presentation only: open the selected order in the full-screen settlement workspace.
    if (ordersLayoutRef.current) ordersLayoutRef.current.style.gridTemplateColumns = "";
    ordGripRef.current?.style.removeProperty("left");
    setPaymentFullscreen(true);
    setPaymentOrderId(order.id);
    const initialRows = paymentMethodRowsByOrder[order.id] ?? defaultPaymentMethodIds;
    setActivePaymentMethod(initialRows[0] ?? "");
    setPaymentKeypadTarget(null);
    setMobilePaymentView("payment");
  };

  const setPaymentMethodAmount = (orderId: string, method: PaymentMethod, value: number) => {
    const amount = Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0;
    setPaymentDrafts((current) => ({
      ...current,
      [orderId]: { ...EMPTY_PAYMENT_AMOUNTS, ...current[orderId], [method]: amount },
    }));
  };

  const addCashDenominationToKeypad = (value: number) => {
    setPaymentKeypadValue((current) => {
      const total = Math.round(((Number(current) || 0) + value) * 100) / 100;
      return String(total);
    });
  };

  const openPaymentKeypad = (target: PaymentKeypadTarget) => {
    const value = target.kind === "discount-value"
      ? selectedPaymentManualDiscount
      : target.kind === "discount-percent"
        ? selectedPaymentManualDiscountPercentage
        : selectedPaymentAmounts[target.method] || 0;
    if (target.kind === "payment") setActivePaymentMethod(target.method);
    setPaymentKeypadValue(value ? String(value) : "");
    setPaymentKeypadTarget(target);
  };

  const setSelectedPaymentBillType = (type: PaymentBillType) => {
    if (!selectedPaymentOrder) return;
    const orderId = selectedPaymentOrder.id;
    if (type === "Complimentary") {
      const complimentaryMode = paymentModeCatalog.find((mode) => mode.complimentary);
      if (!complimentaryMode) {
        notify("No enabled Complimentary payment mode is available. Check Tbl_PaymentModes.COMPLEMENTRY and Enable.");
        return;
      }
      setPaymentBillTypes((current) => ({ ...current, [orderId]: type }));
      setPaymentMethodRowsByOrder((current) => ({ ...current, [orderId]: [complimentaryMode.code] }));
      setPaymentDrafts((current) => ({ ...current, [orderId]: { ...EMPTY_PAYMENT_AMOUNTS, [complimentaryMode.code]: selectedPaymentNet } }));
      setActivePaymentMethod(complimentaryMode.code);
      return;
    }
    setPaymentBillTypes((current) => ({ ...current, [orderId]: type }));
    const regularModes = paymentModeCatalog.filter((mode) => mode.defLoad && !mode.complimentary);
    const oneOffMode = regularModes.find((mode) => mode.oneOff);
    const regularIds = oneOffMode ? [oneOffMode.code] : regularModes.map((mode) => mode.code);
    setPaymentMethodRowsByOrder((current) => ({ ...current, [orderId]: regularIds }));
    setPaymentDrafts((current) => ({ ...current, [orderId]: { ...EMPTY_PAYMENT_AMOUNTS } }));
    setActivePaymentMethod(regularIds[0] ?? "");
  };

  const addPaymentModeRow = (mode: PaymentModeOption) => {
    if (!selectedPaymentOrder) return;
    if (mode.complimentary) {
      setSelectedPaymentBillType("Complimentary");
      return;
    }
    if (selectedPaymentBillType === "Complimentary") {
      notify("Switch to Standard or Cost before adding another payment mode.");
      return;
    }
    const alreadySelected = selectedPaymentMethodIds.includes(mode.code);
    if (!alreadySelected && hasSelectedOneOffMode && !mode.oneOff) {
      notify("A OneOff payment mode must be used by itself. Remove it before adding another mode.");
      return;
    }
    const replacesRows = !alreadySelected && mode.oneOff && selectedPaymentMethodIds.length > 0;
    const rows = alreadySelected
      ? selectedPaymentMethodIds
      : mode.oneOff ? [mode.code] : [...selectedPaymentMethodIds, mode.code];
    setPaymentMethodRowsByOrder((current) => ({ ...current, [selectedPaymentOrder.id]: rows }));
    if (replacesRows) {
      setPaymentDrafts((current) => ({ ...current, [selectedPaymentOrder.id]: { ...EMPTY_PAYMENT_AMOUNTS } }));
      setPaymentRemarks((current) => ({ ...current, [selectedPaymentOrder.id]: {} }));
      notify("OneOff can only be used by itself; the previous payment rows were cleared.");
    }
    setActivePaymentMethod(mode.code);
    openPaymentKeypad({ kind: "payment", method: mode.code });
  };

  const removePaymentModeRow = (method: PaymentMethod) => {
    if (!selectedPaymentOrder) return;
    if (selectedPaymentBillType === "Complimentary") {
      notify("Switch to Standard or Cost before removing the Complimentary payment mode.");
      return;
    }
    const orderId = selectedPaymentOrder.id;
    const rows = selectedPaymentMethodIds.filter((code) => code !== method);
    setPaymentMethodRowsByOrder((current) => ({ ...current, [orderId]: rows }));
    setPaymentDrafts((current) => {
      const nextAmounts = { ...current[orderId] };
      delete nextAmounts[method];
      return { ...current, [orderId]: nextAmounts };
    });
    setPaymentRemarks((current) => {
      const nextRemarks = { ...current[orderId] };
      delete nextRemarks[method];
      return { ...current, [orderId]: nextRemarks };
    });
    if (effectiveActivePaymentMethod === method) setActivePaymentMethod(rows[0] ?? "");
  };

  const pressPaymentKeypad = (key: string) => {
    if (key === "clear") { setPaymentKeypadValue(""); return; }
    if (key === "backspace") { setPaymentKeypadValue((current) => current.slice(0, -1)); return; }
    setPaymentKeypadValue((current) => {
      if (key === ".") return current.includes(".") ? current : `${current || "0"}.`;
      const decimals = current.split(".")[1] ?? "";
      if (current.includes(".") && decimals.length >= 2) return current;
      if (current.replace(".", "").length >= 10) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  };

  const closePaymentKeypad = (commit: boolean) => {
    if (commit && paymentKeypadTarget && selectedPaymentOrder) {
      const value = Number(paymentKeypadValue) || 0;
      if (paymentKeypadTarget.kind === "discount-value") updatePaymentDiscount(value);
      else if (paymentKeypadTarget.kind === "discount-percent") updatePaymentDiscount(selectedBillDiscountEligibleGross * Math.min(100, Math.max(0, value)) / 100);
      else setPaymentMethodAmount(selectedPaymentOrder.id, paymentKeypadTarget.method, value);
    }
    setPaymentKeypadTarget(null);
  };

  const fillPaymentBalance = () => {
    const method = effectiveActivePaymentMethod;
    if (!selectedPaymentOrder || !method || !selectedPaymentMethodIds.includes(method)) return;
    const otherPaid = selectedPaymentPaid - (selectedPaymentAmounts[method] || 0);
    setPaymentMethodAmount(selectedPaymentOrder.id, method, Math.max(0, selectedPaymentNet - otherPaid));
  };

  const fillPaymentKeypadBalance = () => {
    if (!selectedPaymentOrder || paymentKeypadTarget?.kind !== "payment") return;
    const method = paymentKeypadTarget.method;
    if (!selectedPaymentMethodIds.includes(method)) return;
    const otherPaid = selectedPaymentPaid - (selectedPaymentAmounts[method] || 0);
    const amount = Math.max(0, selectedPaymentNet - otherPaid);
    setPaymentKeypadValue(String(amount));
  };

  const backspacePaymentAmount = () => {
    const method = effectiveActivePaymentMethod;
    if (!selectedPaymentOrder || !method || !selectedPaymentMethodIds.includes(method)) return;
    const amount = selectedPaymentAmounts[method] || 0;
    const previousDigits = String(amount).slice(0, -1);
    setPaymentMethodAmount(selectedPaymentOrder.id, method, Number(previousDigits) || 0);
  };

  const clearPaymentAmounts = () => {
    if (!selectedPaymentOrder) return;
    setPaymentDrafts((current) => ({ ...current, [selectedPaymentOrder.id]: { ...EMPTY_PAYMENT_AMOUNTS } }));
    setPaymentRemarks((current) => ({ ...current, [selectedPaymentOrder.id]: {} }));
    setActivePaymentMethod(selectedPaymentMethodIds[0] ?? "");
  };

  const openCreditCustomerPicker = () => {
    if (!selectedPaymentOrder) return;
    const orderId = selectedPaymentOrder.id;
    // Each new Credit Cus action starts with a fresh customer selection rather
    // than silently reusing the previous credit customer for this order.
    setPaymentCreditCustomers((current) => {
      if (!current[orderId]) return current;
      const next = { ...current };
      delete next[orderId];
      return next;
    });
    setPaymentCustomerModes((current) => ({ ...current, [orderId]: "non-credit" }));
    setCreditCustomerModalOrderId(orderId);
    setCreditCustomerSearch("");
    setCreditCustomerError("");
    setCreditCustomerModalOpen(true);
  };

  const closeCreditCustomerPicker = () => {
    if (creditCustomerModalOrderId && !paymentCreditCustomers[creditCustomerModalOrderId]) {
      setPaymentCustomerModes((current) => ({ ...current, [creditCustomerModalOrderId]: "non-credit" }));
    }
    setCreditCustomerModalOpen(false);
    setCreditCustomerModalOrderId(null);
  };

  const selectCreditCustomer = (creditCustomer: PaymentCreditCustomer) => {
    if (!creditCustomerModalOrderId) return;
    setPaymentCreditCustomers((current) => ({ ...current, [creditCustomerModalOrderId]: creditCustomer }));
    setPaymentCustomerModes((current) => ({ ...current, [creditCustomerModalOrderId]: "credit" }));
    setCreditCustomerModalOpen(false);
    setCreditCustomerModalOrderId(null);
  };

  const openPaymentItemDiscountEdit = (lineId: string) => {
    if (!selectedPaymentOrder) return;
    const line = selectedPaymentOrder.lines.find((entry) => entry.id === lineId);
    const details = paymentLineDiscounts.find((entry) => entry.lineId === lineId);
    if (!line || !details?.discountedItem) return;
    setPaymentItemDiscountEdit({
      orderId: selectedPaymentOrder.id,
      lineId,
      itemName: cartLineName(line),
      basePercentage: details.basePercentage,
      percentage: String(details.percentage),
      remark: paymentItemDiscountOverrides[selectedPaymentOrder.id]?.[lineId]?.remark ?? "",
    });
  };

  const savePaymentItemDiscountEdit = () => {
    if (!paymentItemDiscountEdit) return;
    const percentage = Number(paymentItemDiscountEdit.percentage);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      notify("Enter an item discount percentage between 0 and 100.");
      return;
    }
    if (percentage > paymentItemDiscountEdit.basePercentage && !paymentItemDiscountEdit.remark.trim()) {
      notify("A remark is required when increasing the database item discount rate.");
      return;
    }
    setPaymentItemDiscountOverrides((current) => ({
      ...current,
      [paymentItemDiscountEdit.orderId]: {
        ...current[paymentItemDiscountEdit.orderId],
        [paymentItemDiscountEdit.lineId]: { percentage, remark: paymentItemDiscountEdit.remark.trim() },
      },
    }));
    setPaymentItemDiscountEdit(null);
  };

  const updatePaymentDiscount = (value: number) => {
    if (!selectedPaymentOrder) return;
    const maxManualDiscount = Math.max(0, selectedBillDiscountEligibleGross);
    const discount = Number.isFinite(value)
      ? Math.round(Number((Math.min(maxManualDiscount, Math.max(0, value)) * 100).toPrecision(15))) / 100
      : 0;
    setPaymentDiscounts((current) => ({ ...current, [selectedPaymentOrder.id]: discount }));
  };

  const updatePaymentDeliveryCharge = (value: number) => {
    if (!selectedPaymentOrder || selectedPaymentOrder.serviceType !== "Delivery") return;
    const charge = Number.isFinite(value) ? Math.max(0, value) : 0;
    setPaymentDeliveryCharges((current) => ({ ...current, [selectedPaymentOrder.id]: charge }));
  };

  const updatePaymentRemark = (method: PaymentMethod, value: string) => {
    if (!selectedPaymentOrder) return;
    setPaymentRemarks((current) => ({
      ...current,
      [selectedPaymentOrder.id]: { ...current[selectedPaymentOrder.id], [method]: value.slice(0, 50) },
    }));
  };

  const settleSelectedPayment = async () => {
    if (!selectedPaymentOrder || settlementSubmitting) return;
    if (selectedPaymentBillType !== "Standard" && missingPaymentCostLines.length) {
      notify("Cost price is missing for one or more items. Update the menu cost price before settling this bill type.");
      return;
    }
    if (!paymentCalculationReady || !paymentCalculation) {
      notify(calculationUnavailableReason || "Current tax settings are not ready. Settlement is paused.");
      return;
    }
    if (selectedPaymentBillType === "Complimentary") {
      const complimentaryMode = paymentModeCatalog.find((mode) => mode.complimentary);
      if (!complimentaryMode || selectedPaymentMethodIds.length !== 1 || selectedPaymentMethodIds[0] !== complimentaryMode.code
        || Math.abs((selectedPaymentAmounts[complimentaryMode.code] ?? 0) - selectedPaymentNet) > 0.02) {
        notify("Complimentary bills must use only the enabled Complimentary payment mode for the full net total.");
        return;
      }
    }
    const positiveTenderModes = selectedPaymentModes.filter((mode) => (selectedPaymentAmounts[mode.code] ?? 0) > 0);
    if (positiveTenderModes.some((mode) => mode.oneOff) && positiveTenderModes.length !== 1) {
      notify("A OneOff payment mode cannot be combined with another payment mode.");
      return;
    }
    const missingRemark = selectedPaymentModes.find((mode) => mode.remarksNeed
      && ((selectedPaymentAmounts[mode.code] ?? 0) > 0 || (selectedPaymentBillType === "Complimentary" && mode.complimentary))
      && !selectedPaymentRemarks[mode.code]?.trim());
    if (missingRemark) {
      notify(`A remark is required for ${missingRemark.label}.`);
      return;
    }
    if (selectedPaymentBalance > 0.005) {
      notify(`Amount due: ${money(selectedPaymentBalance)}. Add payment before settling.`);
      return;
    }
    const order = selectedPaymentOrder;
    const pendingSplitSiblings = order.splitGroupId
      ? orders.some((candidate) => candidate.id !== order.id
        && candidate.splitGroupId === order.splitGroupId
        && !settledOrderIds.has(candidate.id))
      : false;
    const sourceGroupsToClose = pendingSplitSiblings ? [] : (order.holdUpsSources ?? []);
    setSettlementSubmitting(true);
    try {
      const response = await fetch("/api/pos/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order: {
            serviceType: order.serviceType,
            tableNo: order.serviceType === "Dining" ? order.tableContext.split(" · ")[0] : "",
            stewardId: order.steward.id,
            localPax: order.localPax,
            foreignPax: order.foreignPax,
            customerId: selectedPaymentIsCredit ? selectedPaymentCreditCustomer?.cusCode ?? "" : "",
            remarks: order.customer.remarks,
            deliveryId: "",
          },
          sourceGroups: sourceGroupsToClose,
          traceSourceGroups: order.holdUpsSources ?? [],
          billType: selectedPaymentBillType,
          deliveryCharge: selectedPaymentDeliveryCharge,
          expectedNetTotal: selectedPaymentNet,
          lines: order.lines.map((line, index) => ({
            itemCode: line.product.id,
            itemName: cartLineName(line),
            qty: line.qty,
            unitPrice: paymentLineDiscounts[index]?.unitPrice ?? line.unitPrice,
            costPrice: paymentLineDiscounts[index]?.costPrice ?? line.product.cost ?? 0,
            discount: paymentCalculationLines[index]?.discount ?? 0,
            lineItemDiscountPercentage: paymentLineDiscounts[index]?.percentage ?? 0,
            discountRemarks: paymentItemDiscountOverrides[order.id]?.[line.id]?.remark ?? "",
            openItem: line.openItm === "Y",
            openItemName: line.openItemDes ?? "",
            setMenu: Boolean(line.isSetMenu),
          })),
          payments: selectedPaymentMethodIds.map((payCode) => ({
            payCode,
            tendered: Math.max(0, selectedPaymentAmounts[payCode] || 0),
            remarks: selectedPaymentRemarks[payCode] ?? "",
          })),
        }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; billNo?: string; locationName?: string; cashierName?: string; error?: string } | null;
      if (!response.ok || !payload?.ok || !payload.billNo) throw new Error(payload?.error || "Unable to save the bill.");
      setSettledOrderIds((current) => new Set(current).add(order.id));
      setOrders((current) => current.filter((candidate) => candidate.id !== order.id));
      setPaymentKeypadTarget(null);
      setPaymentItemsModalOpen(false);
      setPaymentOrderId(null);
      setPaymentFullscreen(false);
      setMobilePaymentView("orders");
      setActiveSection("orders");
      setOrderServiceFilter(order.serviceType);
      setToast("");
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      if (settlementSuccessTimer.current !== null) window.clearTimeout(settlementSuccessTimer.current);
      setSettlementSuccess({ billNo: payload.billNo, amount: selectedPaymentNet, reference: order.reference, isClosing: false });
      setSettlementPrintData({
        billNo: payload.billNo,
        order: { ...order, lines: order.lines.map(cloneCartLine) },
        billType: selectedPaymentBillType,
        locationName: payload.locationName || "",
        cashierName: payload.cashierName || "",
        gross: selectedPaymentGross,
        itemDiscountTotal: selectedItemDiscount,
        billDiscount: selectedPaymentAppliedBillDiscount,
        itemDiscounts: paymentLineDiscounts.map((line) => ({ lineId: line.lineId, amount: line.amount, unitPrice: line.unitPrice, gross: line.gross })),
        discount: selectedPaymentDiscount,
        netTotal: selectedPaymentNet,
        deliveryCharge: selectedPaymentDeliveryCharge,
        taxes: (paymentCalculation?.dynamicBreakdown ?? []).map((rule) => ({ name: rule.name, amount: rule.amount })),
        payments: selectedPaymentMethodIds
          .map((payCode) => ({ label: getPaymentModeDisplay(payCode, paymentModeCatalog).label, amount: Math.max(0, selectedPaymentAmounts[payCode] || 0) }))
          .filter((payment) => payment.amount > 0),
      });
      setPrintDocumentKind("settlement");
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        window.print();
      }));
      settlementSuccessTimer.current = window.setTimeout(() => {
        setSettlementSuccess((current) => current ? { ...current, isClosing: true } : null);
        settlementSuccessTimer.current = window.setTimeout(() => {
          setSettlementSuccess(null);
          setPrintDocumentKind(null);
          setSettlementPrintData(null);
        }, 460);
      }, 12000);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Settlement failed. Please retry.");
    } finally {
      setSettlementSubmitting(false);
    }
  };

  const printCustomerSlip = async () => {
    if (!selectedPaymentOrder || customerSlipPrinting) return;
    const order = selectedPaymentOrder;
    const sourceGroups = order.holdUpsSources ?? [];
    if (!sourceGroups.length) {
      notify("This order has no saved POS reference. Refresh Orders and retry.");
      return;
    }
    setCustomerSlipPrinting(true);
    setCustomerSlipRefNo(null);
    try {
      const response = await fetch("/api/pos/slip-print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order: {
            serviceType: order.serviceType,
            tableNo: order.serviceType === "Dining" ? order.tableContext.split(" · ")[0] || order.reference : order.reference,
            stewardId: order.steward.id,
          },
          sourceGroups,
          billType: selectedPaymentBillType,
          deliveryCharge: selectedPaymentDeliveryCharge,
          expectedNetTotal: selectedPaymentNet,
          lines: order.lines.map((line, index) => ({
            itemCode: line.product.id,
            itemName: cartLineName(line),
            qty: line.qty,
            unitPrice: paymentLineDiscounts[index]?.unitPrice ?? line.unitPrice,
            costPrice: line.product.cost ?? 0,
            discount: paymentCalculationLines[index]?.discount ?? 0,
            exclSerChg: paymentLineDiscounts[index]?.exclSerChg ?? false,
          })),
        }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; refNo?: number; traceNo?: number; locationName?: string; error?: string } | null;
      if (!response.ok || !payload?.ok || !payload.refNo || !payload.traceNo) throw new Error(payload?.error || "Unable to save the customer slip.");
      setCustomerSlipRefNo(payload.refNo);
      setCustomerSlipLocationName(payload.locationName || "");
      setOrders((current) => current.map((candidate) => candidate.id === order.id
        ? { ...candidate, traceNo: payload.traceNo, slipRefNo: payload.refNo }
        : candidate));
      setPrintDocumentKind("customer");
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        window.print();
        setPrintDocumentKind(null);
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Customer slip could not be saved.");
    } finally {
      setCustomerSlipPrinting(false);
    }
  };

  const cancelSelectedPayment = () => {
    if (selectedPaymentOrder) {
      const hasDraft = selectedPaymentPaid > 0 || selectedPaymentManualDiscount > 0 || Object.values(selectedPaymentRemarks).some((remark) => Boolean(remark?.trim()));
      const message = hasDraft
        ? `Cancel payment for ${selectedPaymentOrder.reference}? Entered payment amounts, remarks and discount will be cleared; the order will remain open.`
        : `Close payment details for ${selectedPaymentOrder.reference}? The order will remain open.`;
      if (!window.confirm(message)) return;
      if (hasDraft) {
        setPaymentDrafts((current) => { const next = { ...current }; delete next[selectedPaymentOrder.id]; return next; });
        setPaymentRemarks((current) => { const next = { ...current }; delete next[selectedPaymentOrder.id]; return next; });
        setPaymentDiscounts((current) => { const next = { ...current }; delete next[selectedPaymentOrder.id]; return next; });
      }
    }
    setPaymentKeypadTarget(null);
    setPaymentItemsModalOpen(false);
    setPaymentOrderId(null);
    setPaymentFullscreen(false);
    setMobilePaymentView("orders");
  };

  const closeMenuSearch = () => {
    setSearch("");
    setMenuSearchOpen(false);
    menuSearchToggleRef.current?.focus({ preventScroll: true });
  };

  const retryMenu = () => {
    setMenuError(false);
    setMenuLoading(true);
    setMenuReload((current) => current + 1);
  };

  const openMenuLevel = (node: MenuLevelNode) => {
    const itemsInNode = pathItems.filter((item) => item.levels.some((level) => level.level === node.level && level.id === node.id));
    const childDepths = itemsInNode.flatMap((item) => item.levels.filter((level) => level.level > node.level).map((level) => level.level));
    setSelectedLevels((current) => [...current.filter((level) => level.level < node.level), node]);
    setSelectedLevelNumber(childDepths.length ? Math.min(...childDepths) : node.level);
    setSearch("");
  };

  const addQrOrderToCart = (order: LiveOrder) => {
    const additions = order.lines.map((line, index) => {
      const itemCode = line.itemCode.trim() || line.name.trim();
      const matched = menuItems.find((item) => item.id.trim().toLocaleUpperCase() === itemCode.toLocaleUpperCase());
      const savedPrice = Number(line.unitPrice);
      const savedQty = Number(line.qty);
      const product: Product = {
        id: itemCode,
        name: line.name.trim() || matched?.name || itemCode,
        price: Number.isFinite(savedPrice) && savedPrice >= 0 ? savedPrice : matched?.price ?? 0,
        cost: matched?.cost ?? 0,
        kotBot: matched?.kotBot ?? "K",
        category: matched?.category ?? "O",
        levels: matched?.levels ?? [],
        description: matched?.description ?? "",
        available: matched?.available ?? true,
        fastMoving: matched?.fastMoving ?? false,
        imageUrl: matched?.imageUrl ?? null,
        listOrder: matched?.listOrder ?? index,
        askForPrice: false,
        setMenu: matched?.setMenu ?? false,
        comboItem: matched?.comboItem ?? false,
        comboTypeCode: matched?.comboTypeCode ?? "",
      };
      return {
        product,
        qty: Number.isFinite(savedQty) ? savedQty : 0,
        unitPrice: product.price,
        remark: line.remark.trim(),
      };
    }).filter((line) => line.product.id && line.qty > 0);

    if (!additions.length) {
      notify("This waiting QR order has no usable item lines.");
      return;
    }

    const nextCart = cart.map((line) => ({ ...line }));
    let firstAddedId = "";
    for (const addition of additions) {
      const normalizedRemark = addition.remark.toLocaleLowerCase();
      const existingIndex = nextCart.findIndex((line) =>
        !line.openItm && !line.isSetMenu && !line.people?.length
        && line.product.id.toLocaleUpperCase() === addition.product.id.toLocaleUpperCase()
        && line.remark.trim().toLocaleLowerCase() === normalizedRemark
        && Math.abs(line.unitPrice - addition.unitPrice) < 0.005,
      );
      if (existingIndex >= 0) {
        const existing = nextCart[existingIndex];
        nextCart[existingIndex] = { ...existing, qty: existing.qty + addition.qty };
        if (!firstAddedId) firstAddedId = existing.id;
        continue;
      }

      const baseId = regularCartLineId(addition.product.id, addition.remark);
      let lineId = baseId;
      if (nextCart.some((line) => line.id === lineId)) {
        const priceTag = `${baseId}::qr-${addition.unitPrice.toFixed(2)}`;
        lineId = priceTag;
        let suffix = 2;
        while (nextCart.some((line) => line.id === lineId)) {
          lineId = `${priceTag}-${suffix}`;
          suffix += 1;
        }
      }
      nextCart.push({ ...addition, id: lineId });
      if (!firstAddedId) firstAddedId = lineId;
    }

    setCart(nextCart);
    if (editingOrderId && editingSavedOrder) setIsAddingMoreToExistingOrder(true);
    setSelectedLineId(firstAddedId || null);
    setOrderStatus("New");
    setAddedQrOrderKeys((current) => new Set(current).add(qrOrderKey(order)));
    setModal(null);
    setActiveSection("registration");
    setOrderPanelTab("current");
    setOrderPanelOpen(true);
    notify(`${additions.length} item line${additions.length === 1 ? "" : "s"} from ${order.invoiceNo} added. Existing cart items were kept.`);
  };

  const handleNumpad = (key: string) => {
    setQuantity((current) => {
      if (key === "Clear") return "0";
      if (key === "⌫") return current.length > 1 ? current.slice(0, -1) : "0";
      if (current.length >= 3) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  };

  const showDiningOrderIdentity = serviceType === "Dining" && Boolean(selectedTable);
  const showTakeAwayAddMoreIdentity = serviceType === "Take Away"
    && isAddingMoreToExistingOrder
    && Boolean(editingReference.trim());
  const currentContext = serviceType === "Dining"
    ? selectedTable || "Select table"
    : serviceType === "Pick Up" || serviceType === "Delivery"
      ? customer.name ? `${customer.name} · ${customer.phone}` : "Enter customer details"
      : "Take Away";

  const contextCaption = serviceType === "Dining"
    ? "Table No"
    : serviceType === "Take Away"
      ? "Service Type"
      : "Customer";
  const currentRegistrationLabel = isAddingMoreToExistingOrder ? "Add More to Order" : "Registration";
  const customerModalService = pendingServiceType ?? serviceType;

  const navigateToMenuPath = (index: number) => {
    const nextLevels = selectedLevels.slice(0, index + 1);
    setSelectedLevels(nextLevels);
    setSelectedLevelNumber(index < 0 ? 1 : (nextLevels[index]?.level ?? 0) + 1);
    setSearch("");
  };

  const renderRemarkPickerToggle = (panelId: string) => (
    <button
      ref={remarkPickerToggleRef}
      className="pos-remark-picker-toggle"
      type="button"
      aria-label={remarkPickerOpen ? "Hide item remark presets" : "Show item remark presets"}
      aria-expanded={remarkPickerOpen}
      aria-controls={panelId}
      title={remarkPickerOpen ? "Hide remark presets" : "Show remark presets"}
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => {
        if (remarkPickerOpen) {
          setRemarkPickerOpen(false);
          setRemarkSearch("");
          itemRemarkInputRef.current?.focus({ preventScroll: true });
        } else {
          setRemarkPickerOpen(true);
        }
      }}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h8" /><circle cx="2.5" cy="5" r=".7" /><circle cx="2.5" cy="10" r=".7" /><circle cx="2.5" cy="15" r=".7" /></svg>
    </button>
  );

  const renderRemarkPickerPanel = (panelId: string) => (
    <aside
      className="pos-remark-picker-panel"
      id={panelId}
      aria-label="Preset item remarks"
      ref={remarkPickerPanelRef}
      onBlurCapture={handleRemarkPickerFocusExit}
      hidden={!remarkPickerOpen}
    >
      <header>
        <div><strong>Item remark presets</strong><small>{selectedRemarkSuggestionCount} selected · tap to add or remove</small></div>
      </header>
      <div className="pos-remark-picker-source"><span aria-hidden="true">●</span> All enabled database presets</div>
      <label className="pos-remark-picker-search">
        <span className="pos-sr-only">Search preset remarks</span>
        <input type="search" value={remarkSearch} onChange={(event) => setRemarkSearch(event.target.value)} placeholder="Search preset remarks" />
      </label>
      {remarkSuggestionsLoading ? (
        <p className="pos-remark-picker-empty">Loading enabled presets…</p>
      ) : remarkSuggestionsError ? (
        <p className="pos-remark-picker-empty">{remarkSuggestionsError}</p>
      ) : !remarkSuggestions.openItem.length ? (
        <p className="pos-remark-picker-empty">No enabled item remark presets were returned.</p>
      ) : !visibleRemarkSuggestions.length ? (
        <p className="pos-remark-picker-empty">No preset remarks match this search.</p>
      ) : (
        <div className="pos-remark-picker-list">
          {visibleRemarkSuggestions.map((suggestion) => {
            const isSelected = hasRemarkSuggestion(itemRemark, suggestion);
            return (
              <button key={suggestion} type="button" className={isSelected ? "is-selected" : ""} aria-pressed={isSelected} onClick={() => setItemRemark((current) => toggleRemarkSuggestion(current, suggestion))}>
                <span aria-hidden="true">{isSelected ? "✓" : "+"}</span><strong>{suggestion}</strong>
              </button>
            );
          })}
        </div>
      )}
      <p className="pos-remark-picker-hint">Selected presets are added to the editable Item Remark field.</p>
    </aside>
  );

  // ── Order Notepad (full-screen paper sheet) ─────────────────────────────
  const notepadDiningPeople = serviceType === "Dining" && selectedTable && registrationPaxTotal > 0
    ? Array.from({ length: Math.min(99, registrationPaxTotal) }, (_, index) => `P${index + 1}`)
    : [];

  const capacityForNotepadTable = (tableAreaName: string, tableNo: string | number, fallbackChairs: number) =>
    tableSeatCapacity(`${typeof tableNo === "number" ? tableLabel(String(tableNo)) : tableLabel(tableNo)} · ${tableAreaName}`, tableRecords, fallbackChairs);

  const notepadProductFor = (row: NotepadRow): Product | undefined => {
    const key = row.productId?.trim().toLocaleUpperCase();
    if (key) {
      const exact = menuItems.find((item) => item.id.trim().toLocaleUpperCase() === key);
      if (exact) return exact;
    }
    const term = row.itemText.trim().toLocaleLowerCase();
    if (!term) return undefined;
    return menuItems.find((item) => item.name.trim().toLocaleLowerCase() === term)
      ?? menuItems.find((item) => item.name.trim().toLocaleLowerCase().includes(term));
  };

  const notepadHasContent = () => notepadRows.some((row) => !isEmptyNotepadRow(row));

  const openNotepad = () => {
    setActiveSection("registration");
    setOrderPanelTab("current");
    setOrderPanelOpen(true);
    setModal(null);
    // Fresh Dining entry goes through the full-screen Pax/Table/Steward setup;
    // reopening an existing draft goes straight back to the Notepad.
    if (serviceType === "Dining" && !notepadHasContent()) {
      setNotepadSetupReturn("pos");
      setNotepadView("dining-setup");
      return;
    }
    setNotepadView("notepad");
  };

  const editNotepadSetup = () => {
    setModal(null);
    setNotepadSetupReturn("notepad");
    setNotepadView("dining-setup");
  };

  const applyNotepadDiningSetup = (draft: DiningSetupDraft) => {
    if (serviceType === "Dining") {
      setLocalPaxCount(draft.localPax);
      setForeignPaxCount(draft.foreignPax);
      setPaxDraft({ local: String(draft.localPax), foreign: String(draft.foreignPax) });
      setSelectedTable(draft.tableContext);
      setAreaName(draft.areaName);
      setCapacityOverride(draft.capacityOverride ? { ...draft.capacityOverride } : null);
      setPendingUndersizedTable(null);
    }
    setSteward(draft.stewardId);
    setNotepadView("notepad");
  };

  const leaveNotepadSetup = () => {
    if (notepadSetupReturn === "notepad") {
      setNotepadView("notepad");
      return;
    }
    setNotepadRows([createEmptyNotepadRow()]);
    setNotepadFocus(null);
    setNotepadView("pos");
  };

  const closeNotepad = () => {
    // Drafts are not kept when the Notepad closes without Done.
    setNotepadRows([createEmptyNotepadRow()]);
    setNotepadFocus(null);
    setNotepadView("pos");
  };

  const handleNotepadDone = () => {
    const resolved = notepadRows
      .map((row) => ({ row, product: notepadProductFor(row) }))
      .filter((entry): entry is { row: NotepadRow; product: Product } => Boolean(entry.product));
    if (!resolved.length) {
      notify("Select at least one menu item before Done.");
      return;
    }
    for (const { row, product } of resolved) {
      const qty = Math.max(1, Math.min(999, Math.floor(Number(row.qty) || 1)));
      const people = serviceType === "Dining" && selectedTable ? row.people : [];
      addProduct(product, qty, row.remark.trim(), { people });
    }
    const added = resolved.length;
    const unmatched = notepadRows.filter((row) => !isEmptyNotepadRow(row) && !notepadProductFor(row)).length;
    setNotepadRows([createEmptyNotepadRow()]);
    setNotepadFocus(null);
    setNotepadView("pos");
    setActiveSection("registration");
    setOrderPanelTab("current");
    setOrderPanelOpen(true);
    notify(unmatched
      ? `${added} line${added === 1 ? "" : "s"} added to New Order · ${unmatched} skipped (no matching menu item).`
      : `${added} line${added === 1 ? "" : "s"} added to New Order.`);
  };

  return (
    <div className={`pos-page ${keyboardTarget ? "has-touch-keyboard" : ""} ${notepadView !== "pos" ? "is-notepad-fullscreen" : ""} ${paymentFullscreen ? "is-payment-fullscreen" : ""}`} ref={pageRef}>
      {notepadView !== "pos" ? (
        <div className="notepad-fullscreen-host">
          {notepadView === "dining-setup" ? (
            <DiningSetupScreen
              isEditMode={notepadSetupReturn === "notepad"}
              showPaxAndTable={serviceType === "Dining"}
              initialLocalPax={localPaxCount}
              initialForeignPax={foreignPaxCount}
              initialAreaName={areaName}
              initialTableContext={serviceType === "Dining" ? selectedTable : ""}
              initialCapacityOverride={serviceType === "Dining" ? capacityOverride : null}
              initialStewardId={steward}
              areas={tableAreas}
              capacityForTable={capacityForNotepadTable}
              stewards={stewards}
              stewardsLoading={stewardsLoading}
              stewardsError={stewardsError}
              onRetryStewards={() => {
                setStewardsLoading(true);
                setStewardsError("");
                setStewardReload((current) => current + 1);
              }}
              onComplete={applyNotepadDiningSetup}
              onBack={leaveNotepadSetup}
            />
          ) : (
            <OrderNotepad
              serviceType={serviceType}
              isDining={serviceType === "Dining"}
              steward={currentSteward}
              selectedTable={serviceType === "Dining" ? selectedTable : ""}
              paxTotal={registrationPaxTotal}
              localPax={localPaxCount}
              foreignPax={foreignPaxCount}
              menuItems={menuItems}
              remarkSuggestions={remarkSuggestions.openItem}
              diningPeople={notepadDiningPeople}
              rows={notepadRows}
              onRowsChange={setNotepadRows}
              focus={notepadFocus}
              onFocusChange={setNotepadFocus}
              onEditSetup={editNotepadSetup}
              onDone={handleNotepadDone}
              onClose={closeNotepad}
            />
          )}
        </div>
      ) : (
      <>
      <header className="pos-page-heading pos-compact-heading">
        <div className="pos-section-tabs" role="tablist" aria-label="Point of Sale sections">
          <button
            id="pos-registration-tab"
            className={`pos-section-tab ${activeSection === "registration" ? "is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeSection === "registration"}
            aria-controls="pos-registration-panel"
            onClick={() => setActiveSection("registration")}
          >Registration</button>
          <button
            id="pos-orders-tab"
            className={`pos-section-tab ${activeSection === "orders" ? "is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeSection === "orders"}
            aria-controls="pos-orders-panel"
            onClick={() => setActiveSection("orders")}
          >Orders<span className="pos-section-count">{orders.length}</span></button>
        </div>
        <div className="pos-heading-actions">
          <button
            className="pos-swap-button"
            type="button"
            onClick={() => {
              if (activeSection === "orders") {
                if (selectedPaymentOrder) setPaymentPanelsReversed((value) => !value);
                return;
              }
              setPanelsReversed((value) => !value);
            }}
            disabled={activeSection === "orders" && !selectedPaymentOrder}
            aria-pressed={activeSection === "orders" ? paymentPanelsReversed : panelsReversed}
            aria-label={activeSection === "orders" ? "Swap Orders and Payment positions" : "Swap menu and New Order positions"}
            title={activeSection === "orders"
              ? selectedPaymentOrder ? "Swap Orders and Payment positions" : "Select Pay on an order to enable swapping"
              : "Swap menu and New Order positions"}
          >
            <span aria-hidden="true">⇄</span><span>Swap sides</span>
          </button>
          <button
            className="pos-qr-indicator"
            type="button"
            onClick={() => setModal("qr-orders")}
            aria-haspopup="dialog"
            aria-label={`Open waiting QR orders. ${qrIndicatorStatus}.`}
          >
            <span className="pos-qr-indicator-dot" aria-hidden="true" />
            <span className="pos-qr-indicator-copy"><strong>QR Orders</strong><small>{qrIndicatorStatus}</small></span>
          </button>
          <button
            className={`pos-options-top-button ${optionsOpen ? "is-open" : ""}`}
            type="button"
            onClick={(event) => {
              const buttonBounds = event.currentTarget.getBoundingClientRect();
              const optionsScreen = optionsScreenRef.current;
              optionsScreen?.style.setProperty("--options-origin-x", `${buttonBounds.left + buttonBounds.width / 2}px`);
              optionsScreen?.style.setProperty("--options-origin-y", `${buttonBounds.top + buttonBounds.height / 2}px`);
              optionsScreen?.getBoundingClientRect();
              optionsTriggerRef.current = event.currentTarget;
              setOptionsOpen(true);
            }}
            aria-label="Open POS Options"
            aria-controls="pos-options-screen"
            aria-expanded={optionsOpen}
            aria-haspopup="dialog"
            title="Options"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h16" /><circle cx="17" cy="12" r="2" /></svg>
            <span>Options</span>
          </button>
        </div>
      </header>

      {activeSection === "registration" ? (
      <section className="pos-registration-view" id="pos-registration-panel" role="tabpanel" aria-labelledby="pos-registration-tab">
      <div ref={workspaceRef} className={`pos-workspace ${panelsReversed ? "is-reversed" : ""} ${orderCardFullscreen ? "is-order-fullscreen" : ""}`}>
        <section className="pos-menu-panel" aria-label="Menu items">
          <div className={`pos-menu-top ${searchSuggestions.length ? "has-menu-suggestions" : ""}`}>
            <div className="pos-menu-title-row">
              <div>
                <div className="pos-menu-title">Menu Items</div>
                <div className="pos-menu-hint">Tap the item for Ask for Price or Set Menu setup; + opens a quick add that skips those editors.</div>
              </div>
              <span className="pos-menu-count">{pathItems.length} items</span>
            </div>
            <div className={`pos-filter-split ${searchTerm ? "is-searching" : ""}`} aria-label="Menu filters">
              <section className="pos-filter-half pos-level-filter-half" aria-label="Menu path">
                <div className="pos-filter-heading">
                  <span>{searchTerm ? "SEARCH RESULTS" : "LEVELS"}</span>
                </div>
                <div className="pos-level-toolbar">
                  <nav className="pos-level-path" aria-label="Current menu path">
                    <button
                      className={`pos-breadcrumb pos-breadcrumb-root ${selectedLevels.length === 0 ? "is-current" : ""}`}
                      type="button"
                      aria-current={selectedLevels.length === 0 ? "page" : undefined}
                      onClick={() => navigateToMenuPath(-1)}
                    >{activeCategoryLabel}</button>
                    {selectedLevels.map((level, index) => (
                      <span className="pos-breadcrumb-part" key={`${level.level}-${level.id}`}>
                        <span className="pos-subcategory-chevron" aria-hidden="true">›</span>
                        <button
                          type="button"
                          className={`pos-breadcrumb ${index === selectedLevels.length - 1 ? "is-current" : ""}`}
                          aria-current={index === selectedLevels.length - 1 ? "page" : undefined}
                          onClick={() => navigateToMenuPath(index)}
                          title={`Go to ${level.name}`}
                        >{level.name}</button>
                      </span>
                    ))}
                  </nav>
                  <div className={`pos-level-search ${menuSearchOpen ? "is-open" : ""}`}>
                    {menuSearchOpen ? (
                      <>
                        <Icon name="search" size={15} />
                        <input
                          id="pos-menu-search-input"
                          ref={menuSearchInputRef}
                          type="search"
                          value={search}
                          onChange={(event) => { setSearch(event.target.value); setSelectedLevels([]); setActiveMenuSuggestion(0); }}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowDown" && searchSuggestions.length) {
                              event.preventDefault();
                              setActiveMenuSuggestion((current) => Math.min(current + 1, searchSuggestions.length - 1));
                            } else if (event.key === "ArrowUp" && searchSuggestions.length) {
                              event.preventDefault();
                              setActiveMenuSuggestion((current) => Math.max(0, current - 1));
                            } else if (event.key === "Enter" && searchSuggestions[activeMenuSuggestion]) {
                              event.preventDefault();
                              const product = searchSuggestions[activeMenuSuggestion];
                              setSearch("");
                              handleProductTap(product);
                              menuSearchInputRef.current?.focus({ preventScroll: true });
                            } else if (event.key === "Escape") {
                              event.preventDefault();
                              closeMenuSearch();
                            }
                          }}
                          placeholder="Search item name…"
                          aria-label="Search menu items"
                          aria-autocomplete="list"
                          aria-controls="pos-menu-search-suggestions"
                        />
                        {searchSuggestions.length > 0 && (
                          <div id="pos-menu-search-suggestions" className="pos-menu-search-suggestions" role="listbox" aria-label="Matching menu item names">
                            {searchSuggestions.map((product, index) => (
                              <button
                                key={product.id}
                                type="button"
                                role="option"
                                aria-selected={index === activeMenuSuggestion}
                                className={`pos-menu-search-suggestion ${index === activeMenuSuggestion ? "is-active" : ""}`}
                                onPointerDown={(event) => event.preventDefault()}
                                onMouseEnter={() => setActiveMenuSuggestion(index)}
                                onClick={() => {
                                  setSearch("");
                                  handleProductTap(product);
                                  menuSearchInputRef.current?.focus({ preventScroll: true });
                                }}
                              >
                                <span>{product.name}</span>
                                <small>{product.askForPrice ? "Ask for price" : product.setMenu ? "Set menu" : money(product.price)}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    ) : null}
                    <button
                      className="pos-level-search-toggle"
                      type="button"
                      ref={menuSearchToggleRef}
                      aria-label={menuSearchOpen ? "Close menu search" : "Search menu items"}
                      aria-expanded={menuSearchOpen}
                      title={menuSearchOpen ? "Close search" : "Search menu"}
                      onClick={() => menuSearchOpen ? closeMenuSearch() : setMenuSearchOpen(true)}
                    >
                      <Icon name={menuSearchOpen ? "close" : "search"} size={16} />
                    </button>
                  </div>
                </div>
              </section>
              {!searchTerm && <section className="pos-filter-half pos-category-filter-half" aria-label="Categories">
                <div className="pos-filter-heading">
                  <span>CATEGORIES</span>
                </div>
                <div className="pos-category-tabs" role="tablist" aria-label="Filter menu items by category">
                  {CATEGORY_FILTERS.map((filter) => (
                    <button
                      key={filter.value}
                      className={`pos-category-tab ${activeCategory === filter.value ? "is-active" : ""}`}
                      data-category={filter.value}
                      type="button"
                      role="tab"
                      aria-selected={activeCategory === filter.value}
                      onClick={() => { setCategory(filter.value); setSearch(""); setSelectedLevels([]); setSelectedLevelNumber(1); }}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </section>}
            </div>
          </div>

          <div className="pos-product-grid">
            {menuLoading ? (
              <div className="pos-empty-menu">Loading menu items…</div>
            ) : menuError ? (
              <div className="pos-empty-menu pos-menu-error">
                <span>Unable to load menu items.</span>
                <button className="pos-footer-button" type="button" onClick={retryMenu}>Try again</button>
              </div>
            ) : menuItems.length === 0 ? (
              <div className="pos-empty-menu">No enabled menu items are available.</div>
            ) : levelOptions.length ? (
              levelOptions.map((level) => {
                const childCount = pathItems.filter((item) => item.levels.some((entry) => entry.level === level.level && entry.id === level.id)).length;
                return (
                  <button
                    key={`${level.level}-${level.id}`}
                    className="pos-category-tile"
                    type="button"
                    onClick={() => openMenuLevel(level)}
                    aria-label={`Open ${level.name}, ${childCount} menu items`}
                  >
                    <span className="pos-food-icon"><Icon name="table" size={17} /></span>
                    <span className="pos-product-name">{level.name}</span>
                    <span className="pos-category-count">{childCount} items · Level {level.level}</span>
                    <span className="pos-category-arrow" aria-hidden="true">›</span>
                  </button>
                );
              })
            ) : visibleProducts.length ? (
              visibleProducts.map((product, index) => {
                const matchingCartLines = getMatchingRegularCartLines(product);
                const editableCartLine = getEditableRegularCartLine(matchingCartLines);
                const isAlreadyAdded = !product.askForPrice && !product.setMenu && matchingCartLines.length > 0;
                const alreadyAddedLabel = editableCartLine ? `Already added · Qty ${editableCartLine.qty}` : "Already added";
                const alreadyAddedAccessibleText = isAlreadyAdded
                  ? `; already added${editableCartLine ? `, quantity ${editableCartLine.qty}` : ""}`
                  : "";
                return (
                  <div key={`${product.id}-${product.category}-${product.levels.map((level) => `${level.level}:${level.id}`).join("/")}-${index}`} className="pos-product-tile">
                    <button
                      type="button"
                      className="pos-product-main"
                      onClick={() => handleProductTap(product)}
                      aria-label={`${product.askForPrice ? "Open Ask for Price editor for" : product.setMenu ? "Open Set Menu editor for" : "Add one"} ${product.name}, ${product.askForPrice ? "ask for price" : money(product.price)}${alreadyAddedAccessibleText}`}
                    >
                      <span className={`pos-product-image-area ${product.imageUrl ? "has-image" : "is-empty"}`} aria-hidden="true">
                        {product.imageUrl && <Image className="pos-menu-item-image" src={product.imageUrl} alt="" width={480} height={180} unoptimized onError={(event) => { event.currentTarget.style.display = "none"; const area = event.currentTarget.parentElement; area?.classList.remove("has-image"); area?.classList.add("is-empty"); }} />}
                      </span>
                      <span className="pos-product-content">
                        <span className="pos-product-name">{product.name}</span>
                        {isAlreadyAdded && (
                          <span className="pos-qty-existing-badge pos-menu-item-added-badge">
                            <span aria-hidden="true">✓</span>{alreadyAddedLabel}
                          </span>
                        )}
                        <span className="pos-product-price">{product.askForPrice ? "Ask for price" : money(product.price)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="pos-product-plus"
                      onClick={() => openQuantity(product)}
                      aria-label={`Quick-add ${product.name}; set quantity and remark, with Dining person assignment${alreadyAddedAccessibleText}`}
                      title="Quick-add: set quantity and item remark; Dining orders can assign this item to people. Skips Ask for Price and Set Menu editors."
                    ><Icon name="plus" size={15} /></button>
                  </div>
                );
              })
            ) : (
              <div className="pos-empty-menu">
                {searchTerm
                  ? "No items match your search."
                  : activeCategory === "FastMoving"
                    ? "No menu items are flagged as fast moving."
                    : "No items are available at this level."}
              </div>
            )}
          </div>

        </section>

        <aside className={`pos-order-panel ${orderPanelOpen ? "is-open" : ""}`} aria-label={visibleOrderPanelTab === "current" ? "New order" : "Previous order history"}>
          <header className="pos-order-header">
            <div className="pos-order-heading-copy">
              <div className={`pos-order-tabs ${showPreviousOrderTab ? "has-previous" : ""}`} role="tablist" aria-label="Order panel">
                <button id="pos-current-order-tab" className={`pos-order-tab ${visibleOrderPanelTab === "current" ? "is-active" : ""}`} type="button" role="tab" aria-selected={visibleOrderPanelTab === "current"} aria-controls="pos-order-panel-content" onClick={() => setOrderPanelTab("current")}>New Order</button>
                {showPreviousOrderTab && (
                  <button id="pos-previous-order-tab" className={`pos-order-tab ${visibleOrderPanelTab === "previous" ? "is-active" : ""}`} type="button" role="tab" aria-selected={visibleOrderPanelTab === "previous"} aria-controls="pos-order-panel-content" onClick={() => setOrderPanelTab("previous")} title="View items already sent for this order">Previous Order</button>
                )}
              </div>
              <div className="pos-order-number">{visibleOrderPanelTab === "current" ? currentRegistrationLabel : editingReference ? `Previously sent items · ${editingReference}` : "Previous order items"}</div>
            </div>
            <div className="pos-order-header-right">
              <button className="pos-notepad-pill" type="button" onClick={openNotepad} title="Open the full-screen Order Notepad">
                <span aria-hidden="true">📝</span> Notepad
              </button>
              <button
                className={`pos-fs-button ${orderCardFullscreen ? "is-active" : ""}`}
                type="button"
                onClick={toggleOrderCardFullscreen}
                aria-pressed={orderCardFullscreen}
                title={orderCardFullscreen ? "Back to split view" : "Show New Order full screen"}
                aria-label={orderCardFullscreen ? "Exit full screen" : "New Order full screen"}
              >
                {orderCardFullscreen ? "⇲" : "⛶"}
              </button>
              <button className="pos-icon-button pos-order-close" type="button" onClick={() => setOrderPanelOpen(false)} aria-label="Close order panel">
                <Icon name="close" size={16} />
              </button>
            </div>
          </header>

          {(showDiningOrderIdentity || showTakeAwayAddMoreIdentity) && (
            <div className={`pos-order-identity-row ${showTakeAwayAddMoreIdentity ? "is-single" : ""}`}>
              {showDiningOrderIdentity ? (
                <>
                  {isAddingMoreToExistingOrder ? (
                    <div className="pos-order-identity-field pos-order-identity-table is-locked" aria-label={`Table ${selectedTableNo}, fixed for Add More`}>
                      <span className="pos-order-identity-copy">
                        <span className="pos-order-identity-label">{visibleOrderPanelTab === "current" ? "Adding to · Table No" : "This order · Table No"}</span>
                        <strong>{selectedTableNo}</strong>
                      </span>
                      <span className="pos-order-identity-lock" aria-hidden="true">🔒</span>
                    </div>
                  ) : (
                    <button className="pos-order-identity-field pos-order-identity-table" type="button" onClick={openCurrentContext} aria-label={`Selected table ${selectedTableNo}. Change table`}>
                      <span className="pos-order-identity-copy">
                        <span className="pos-order-identity-label">Table No</span>
                        <strong>{selectedTableNo}</strong>
                      </span>
                      <span className="pos-order-identity-chevron" aria-hidden="true">›</span>
                    </button>
                  )}
                  <div className="pos-order-identity-field pos-order-identity-pax">
                    <span className="pos-order-identity-copy">
                      <span className="pos-order-identity-label">Guests</span>
                      <span className="pos-order-identity-pax-count"><strong>{localPaxCount}</strong> Local <i aria-hidden="true">·</i> <strong>{foreignPaxCount}</strong> Foreign</span>
                    </span>
                    <button type="button" onClick={() => openDiningPaxEntry(false)} aria-label="Edit local and foreign pax counts">Edit</button>
                  </div>
                </>
              ) : (
                <div className="pos-order-identity-field pos-order-identity-table is-locked is-wide" aria-label={`Take Away order ${editingReference}`}>
                  <span className="pos-order-identity-copy">
                    <span className="pos-order-identity-label">Adding to · Take Away No</span>
                    <strong>{editingReference}</strong>
                  </span>
                  <span className="pos-order-identity-lock" aria-hidden="true">🔒</span>
                </div>
              )}
            </div>
          )}

          {visibleOrderPanelTab === "current" ? (
          <div className="pos-order-scroll" id="pos-order-panel-content" role="tabpanel" aria-labelledby="pos-current-order-tab">
            <div className="pos-meta-grid">
              <div className="pos-steward-field">
                <span className="pos-steward-field-label">Steward{serviceType === "Dining" ? " · Required" : " · Optional"}</span>
                <button className="pos-steward-trigger" type="button" onClick={openStewardPicker} aria-haspopup="dialog" aria-controls="pos-modal-title">
                  <StewardAvatar person={currentSteward} />
                  <span className="pos-steward-trigger-copy"><strong>{currentSteward?.name ?? (stewardsLoading ? "Loading stewards…" : "Select steward")}</strong><small>{currentSteward ? `User ID: ${currentSteward.id}` : serviceType === "Dining" ? stewardsError || "Steward required for Dining" : "Optional for this order"}</small></span>
                  <span className="pos-steward-chevron" aria-hidden="true">⌄</span>
                </button>
              </div>
              <div className="pos-customer-field">
                <span className="pos-steward-field-label">Customer</span>
                <button className="pos-steward-trigger pos-customer-trigger" type="button" onClick={openCustomerDetails} aria-haspopup="dialog" aria-controls="pos-modal-title" aria-label={customer.name ? `Edit customer ${customer.name}` : "Add customer details"}>
                  <span className="pos-customer-avatar" aria-hidden="true">{customer.name.trim() ? customer.name.trim().slice(0, 1).toLocaleUpperCase() : <Icon name="plus" size={15} />}</span>
                  <span className="pos-steward-trigger-copy"><strong>{customer.name || "Add customer"}</strong><small>{customer.phone || "Customer details"}</small></span>
                  <span className="pos-steward-chevron" aria-hidden="true">⌄</span>
                </button>
              </div>
            </div>

            {serviceType !== "Take Away" && !(serviceType === "Dining" && selectedTable) && (
              <div className="pos-context-row">
                <span>{contextCaption}</span>
                <button type="button" onClick={openCurrentContext}>
                  {currentContext}<span aria-hidden="true">›</span>
                </button>
              </div>
            )}

            <div className="pos-service-modes" role="group" aria-label="Service type">
              {(["Take Away", "Dining", "Pick Up", "Delivery"] as const).map((mode) => (
                <button
                  key={mode}
                  className={serviceType === mode ? "is-active" : ""}
                  type="button"
                  aria-pressed={serviceType === mode}
                  disabled={Boolean(editingOrderId)}
                  title={editingOrderId ? "Service type is fixed while adding items to an existing order" : undefined}
                  onClick={() => chooseServiceType(mode)}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="pos-cart-table-wrap">
              <table className="pos-cart-table">
                <thead><tr><th>Item Name</th><th>Qty</th><th>Amount</th><th><span className="pos-sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {cart.length === 0 ? (
                    <tr><td colSpan={4}><div className="pos-empty-cart">{isAddingMoreToExistingOrder ? <>No new items yet.<br />Add items here for the next KOT / BOT batch; sent items stay in Previous Order.</> : editingOrderId ? <>Order saved in Orders.<br />Select Add More on that order to start another batch.</> : <>No items yet.<br />Tap a menu item to add it.</>}</div></td></tr>
                  ) : cart.map((line) => (
                    <tr key={line.id} className={selectedLineId === line.id ? "is-selected" : ""}>
                      <td className="pos-cart-item">
                        <button
                          type="button"
                          onClick={() => setSelectedLineId(line.id)}
                          onPointerDown={(event) => handleCartItemPointerDown(line.id, event)}
                          onDoubleClick={() => handleCartItemDoubleClick(line.id)}
                          aria-label={`${cartLineName(line)}. Double-click or double-tap to show Edit and Delete.`}
                          title="Double-click or double-tap to show Edit and Delete"
                        >
                          <strong>{cartLineName(line)}</strong>
                          <small>{line.isSetMenu ? `Set Menu · ${money(line.unitPrice)} per plate` : `${money(line.unitPrice)} each`}</small>
                          {line.openItm === "Y" && <small className="pos-cart-item-flag">Open Item</small>}
                          {(line.remark || line.comboSelections?.length || line.comboRmks?.length) && <span className="pos-cart-tree-branch">
                            {line.remark && <span className="pos-cart-tree-detail">{line.remark}</span>}
                            {line.comboSelections?.map((selection, index) => <span className="pos-cart-tree-detail" key={`${selection.plate}-${selection.comboTypeCode}-${selection.itemId}-${index}`}>Plate {selection.plate} · {selection.comboTypeName}: {selection.itemName} (+{money(selection.price)})</span>)}
                            {line.comboRmks?.map((entry) => <span className="pos-cart-tree-detail" key={`plate-note-${entry.plate}`}>Plate {entry.plate} note: {entry.remark}</span>)}
                          </span>}
                        </button>
                        {serviceType === "Dining" && line.people?.length ? (
                          <div className="pos-cart-people pos-cart-tree-branch" aria-label={`Assigned to ${line.people.map((person) => paxDisplayLabel(person, paxNames)).join(", ")}`}>
                            {line.people.map((person) => <span className={`pos-cart-person-tag ${paxToneClass(person)}`} style={paxColors[person] === undefined ? { backgroundColor: "#F3F1ED", borderColor: "#D9D3CA", color: "#60594F" } : { backgroundColor: `hsl(${paxColors[person]} 75% 95%)`, borderColor: `hsl(${paxColors[person]} 45% 76%)`, color: `hsl(${paxColors[person]} 45% 30%)` }} key={person}><strong>{person}</strong>{paxNames[person] && <small>{paxNames[person]}</small>}</span>)}
                          </div>
                        ) : null}
                        {openCartActionsLineId === line.id && (
                          <div className="pos-cart-line-actions">
                            <button type="button" className="pos-cart-line-edit" onClick={() => openCartLineEditor(line)}>Edit</button>
                            <button type="button" className="pos-cart-line-delete" onClick={() => removeLine(line.id)}>Delete</button>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="pos-qty-control">
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, -1); }} aria-label={`Remove one ${cartLineName(line)}`}>−</button>
                          <span>{line.qty}</span>
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, 1); }} aria-label={`Add one ${cartLineName(line)}`}>+</button>
                        </div>
                      </td>
                      <td className="pos-cart-amount">{money(cartLineAmount(line))}</td>
                      <td><span className="pos-sr-only">Double-click or double-tap the item name for Edit or Delete.</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pos-order-summary pos-order-summary-compact">
              <div className="pos-count-row"><span>Items</span><strong>{totalItems}</strong></div>
              <div className="pos-total-row"><span>{isAddingMoreToExistingOrder ? "New Order Net Total" : "Net Total"}</span><strong>{registrationCalculation ? money(registrationCalculation.netTotal) : "—"}</strong></div>
              {isAddingMoreToExistingOrder && <div className="pos-new-batch-total"><span>Total price · new items only</span><strong>{registrationCalculation ? money(registrationCalculation.netTotal) : "—"}</strong></div>}
            </div>
          </div>
          ) : (
            <div className="pos-order-scroll pos-previous-order-panel" id="pos-order-panel-content" role="tabpanel" aria-labelledby="pos-previous-order-tab">
              {editingSavedOrder ? (
                <div className="pos-previous-order-list">
                  <article className="pos-previous-order-card" key={editingSavedOrder.id}>
                    <header>
                      <div><strong>{editingSavedOrder.reference}</strong><small>{editingSavedOrder.serviceType} · {editingSavedOrder.time}</small></div>
                      <div className="pos-previous-order-summary">
                        <span className={`pos-order-status pos-previous-status is-${editingSavedOrder.status.toLocaleLowerCase()}`}>{editingSavedOrder.status}</span>
                        <span className="pos-previous-net-label">Previous Order Net Total</span><b>{previousOrderCalculation ? money(previousOrderCalculation.netTotal) : "—"}</b>
                      </div>
                    </header>
                    {editingSavedOrder.tableContext && <p className="pos-previous-order-context">{editingSavedOrder.tableContext}</p>}
                    <div className="pos-previous-order-lines">
                      {editingSavedOrder.lines.map((line) => (
                        <div className="pos-previous-order-line" key={line.id}>
                          <span>{line.qty}×</span>
                          <div className="pos-previous-line-details"><strong>{cartLineName(line)}</strong>{(line.remark || line.comboSelections?.length || line.comboRmks?.length || line.people?.length) ? <span className="pos-previous-tree-branch">{line.remark && <small>{line.remark}</small>}{line.comboSelections?.map((entry, index) => <small key={`${entry.plate}-${entry.itemId}-${index}`}>Plate {entry.plate} · {entry.itemName}</small>)}{line.comboRmks?.map((entry) => <small key={`note-${entry.plate}`}>Plate {entry.plate} note: {entry.remark}</small>)}{line.people?.length ? <small>{line.people.map((person) => paxDisplayLabel(person, editingSavedOrder.paxNames)).join(" · ")}</small> : null}</span> : null}</div>
                          <b>{money(cartLineAmount(line))}</b>
                          <button className="pos-previous-add-button" type="button" onClick={() => addPreviousOrderLineToNewOrder(line)} aria-label={`Add one ${cartLineName(line)} to New Order`} title="Add one to New Order">＋</button>
                        </div>
                      ))}
                    </div>
                    <footer>Previously sent items stay unchanged. Tap + to copy one unit into New Order.</footer>
                  </article>
                </div>
              ) : previousOrders.length ? (
                <div className="pos-previous-order-list">
                  {previousOrders.map((order) => (
                    <article className="pos-previous-order-card" key={order.id}>
                      <header>
                        <div><strong>{order.reference}</strong><small>{order.serviceType} · {order.time}</small></div>
                        <div className="pos-previous-order-summary">
                          <span className={`pos-order-status pos-previous-status is-${order.status.toLocaleLowerCase()}`}>{order.status}</span>
                          <b>{money(order.total)}</b>
                        </div>
                      </header>
                      {order.tableContext && <p className="pos-previous-order-context">{order.tableContext}</p>}
                      <div className="pos-previous-order-lines">
                        {order.lines.map((line) => (
                          <div className="pos-previous-order-line" key={line.id}>
                            <span>{line.qty}×</span>
                            <div className="pos-previous-line-details"><strong>{cartLineName(line)}</strong>{(line.remark || line.comboSelections?.length || line.comboRmks?.length || line.people?.length) ? <span className="pos-previous-tree-branch">{line.remark && <small>{line.remark}</small>}{line.comboSelections?.map((entry, index) => <small key={`${entry.plate}-${entry.itemId}-${index}`}>Plate {entry.plate} · {entry.itemName}</small>)}{line.comboRmks?.map((entry) => <small key={`note-${entry.plate}`}>Plate {entry.plate} note: {entry.remark}</small>)}{line.people?.length ? <small>{line.people.map((person) => paxDisplayLabel(person, order.paxNames)).join(" · ")}</small> : null}</span> : null}</div>
                            <b>{money(cartLineAmount(line))}</b>
                            <button className="pos-previous-add-button" type="button" onClick={() => addPreviousOrderLineToNewOrder(line)} aria-label={`Add one ${cartLineName(line)} to New Order`} title="Add one to New Order">＋</button>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              ) : showSamplePreviousHistory ? (
                <div className="pos-previous-sample-history">
                  <div className="pos-previous-history-heading"><strong>Order History</strong><span>{SAMPLE_HISTORY.length} previous orders</span></div>
                  <div className="pos-history-table-wrap">
                    <table className="pos-history-table">
                      <thead><tr><th>Invoice</th><th>Amount</th><th>Date</th><th>Visits</th></tr></thead>
                      <tbody>{SAMPLE_HISTORY.map((row) => <tr key={row.invoice}><td>{row.invoice}</td><td>{money(row.amount)}</td><td>{row.date}</td><td>{row.visits}</td></tr>)}</tbody>
                    </table>
                  </div>
                  <div className="pos-history-total"><span>Total</span><strong>{money(SAMPLE_HISTORY.reduce((sum, row) => sum + row.amount, 0))}</strong></div>
                </div>
              ) : (
                <div className="pos-previous-empty">
                  <strong>{serviceType === "Dining" && !selectedTable ? "Select a table to check previous orders" : currentCustomerDigits ? "No previous orders found" : "Add a customer or select a table to see previous orders"}</strong>
                  <span>Matching customer or table order history will appear here.</span>
                </div>
              )}
            </div>
          )}

          {visibleOrderPanelTab === "current" && (
            <footer className={`pos-order-actions ${isAddingMoreToExistingOrder ? "has-new-order-action" : ""}`}>
              {isAddingMoreToExistingOrder && (
                <button
                  className="pos-order-new-order"
                  type="button"
                  onClick={startNewRegistration}
                  title="Discard this unsent batch and start a completely new order registration."
                  aria-label="Get a new order and clear the unsent items"
                >Get New Order</button>
              )}
              <button className="pos-order-kot" type="button" onClick={sendKitchenTicket} disabled={!cart.length || kotSending} title={isAddingMoreToExistingOrder ? "Send only the new items in New Order; previously sent items are not resent." : "Send the New Order items as a KOT / BOT batch."} aria-label={isAddingMoreToExistingOrder ? "Send only newly added items as the next KOT / BOT batch" : "Send New Order items as KOT / BOT"}>KOT / BOT</button>
            </footer>
          )}
        </aside>

        <div
          ref={regGripRef}
          className="pos-panel-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize menu and order panels"
          title="Drag to resize panels"
          onPointerDown={(event) => beginPanelResize(event, workspaceRef.current, regGripRef.current, 981)}
        />
      </div>

      <button className="pos-mobile-orderbar" type="button" onClick={() => setOrderPanelOpen((open) => !open)} aria-expanded={orderPanelOpen}>
        <span><Icon name="cart" size={17} /> View order · {totalItems} item{totalItems === 1 ? "" : "s"}</span>
        <strong>{registrationCalculation ? money(registrationCalculation.netTotal) : "—"}</strong>
      </button>
      </section>
      ) : (
      <section className="pos-orders-view" id="pos-orders-panel" role="tabpanel" aria-labelledby="pos-orders-tab">
        <div className="pos-payment-mobile-tabs" role="tablist" aria-label="Orders and payment">
          <button type="button" role="tab" aria-selected={mobilePaymentView === "orders"} className={mobilePaymentView === "orders" ? "is-active" : ""} onClick={() => setMobilePaymentView("orders")}>Orders <b>{orders.length}</b></button>
          <button type="button" role="tab" aria-selected={mobilePaymentView === "payment"} className={mobilePaymentView === "payment" ? "is-active" : ""} onClick={() => setMobilePaymentView("payment")} disabled={!selectedPaymentOrder}>Payment{selectedPaymentOrder ? <b>{selectedPaymentOrder.reference}</b> : null}</button>
        </div>
        <div ref={ordersLayoutRef} className={`pos-orders-payment-layout ${selectedPaymentOrder ? "has-payment-selection" : "is-orders-fullscreen"} ${mobilePaymentView === "payment" ? "is-mobile-payment" : ""} ${paymentPanelsReversed ? "is-reversed" : ""} ${paymentFullscreen ? "is-payment-fullscreen" : ""}`}>
          <section className="pos-orders-left" aria-label="Orders by service mode">
            <header className="pos-orders-header">
              <div>
                <div className="pos-orders-eyebrow">ORDERS · {orderCounts[orderServiceFilter]} OPEN</div>
                <h2>Orders</h2>
                <p>Choose a service, then select Pay to load that order into settlement.</p>
              </div>
              <button className="pos-new-registration" type="button" onClick={startNewRegistration}>
                <Icon name="plus" size={15} /> New Registration
              </button>
            </header>
            <div className="pos-order-service-tabs" role="tablist" aria-label="Filter orders by service">
              {(["Dining", "Take Away", "Pick Up", "Delivery"] as const).map((service) => (
                <button
                  key={service}
                  className={`pos-order-service-tab ${orderServiceFilter === service ? "is-active" : ""}`}
                  type="button"
                  role="tab"
                  aria-selected={orderServiceFilter === service}
                  onClick={() => { setOrderServiceFilter(service); setMobilePaymentView("orders"); }}
                >
                  <span>{service}</span><b>{orderCounts[service]}</b>
                </button>
              ))}
            </div>
            <label className="pos-orders-search">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={ordersSearch}
                onChange={(event) => setOrdersSearch(event.target.value)}
                placeholder="Search table / takeaway code, steward or item…"
                aria-label="Search orders"
              />
            </label>
            <div className="pos-order-grid" aria-live="polite">
              {visibleOrders.map((order, index) => {
                const isSettled = settledOrderIds.has(order.id);
                const isSelectedForPayment = paymentOrderId === order.id;
                const orderIdentifier = order.serviceType === "Dining"
                  ? order.tableContext.split(" · ")[0] || order.reference
                  : order.reference;
                const setMenuPlateCount = order.lines.reduce((sum, line) => sum + (line.isSetMenu ? line.qty : 0), 0);
                return (
                  <Fragment key={order.id}>
                  {(index === 0 || Boolean(visibleOrders[index - 1]?.slipRefNo) !== Boolean(order.slipRefNo)) && (
                    <div className={`pos-order-list-divider ${order.slipRefNo ? "is-printed" : "is-not-printed"}`}>
                      <span>{order.slipRefNo ? "Customer Slip Printed" : "Customer Slip Not Printed"}</span>
                      <small>{order.slipRefNo ? "Printed orders · first" : "Other open orders"}</small>
                    </div>
                  )}
                  <article className={`pos-order-card ${order.slipRefNo ? "is-customer-slip-printed" : ""} ${isSelectedForPayment ? "is-payment-selected" : ""}`} data-service={order.serviceType}>
                    <div className="pos-order-card-main">
                      <div className="pos-order-card-top">
                        <div className="pos-order-reference-text">
                          <small>{order.serviceType === "Dining" ? "TABLE NO." : "ORDER NO."}</small>
                          <strong>{orderIdentifier}</strong>
                        </div>
                        <span className={`pos-order-card-status is-${order.status.toLocaleLowerCase()}`}>{isSettled ? "Settled" : order.status}</span>
                      </div>
                      <div className="pos-order-card-context">
                        <span>{order.serviceType}</span><small>{order.time}</small>
                      </div>
                      {order.slipRefNo ? <span className="pos-order-slip-printed-badge">✓ Customer Slip Printed · RF {order.slipRefNo}</span> : null}
                      {setMenuPlateCount > 0 && (
                        <span className="pos-order-set-menu-badge"><span aria-hidden="true">▦</span>Set Menu · {setMenuPlateCount} plate{setMenuPlateCount === 1 ? "" : "s"}</span>
                      )}
                      <div className="pos-order-card-total"><span>Order total</span><strong>{money(order.total)}</strong></div>
                    </div>
                    <div className="pos-order-card-bottom">
                      <span className="pos-order-card-actions">
                        <button className="pos-order-action is-add-more" type="button" onClick={() => addMoreToOrder(order)}><Icon name="plus" size={13} /> Add More</button>
                        <button className="pos-order-action is-pay" type="button" onClick={() => openPaymentForOrder(order)} disabled={isSettled} aria-pressed={isSelectedForPayment} title={isSettled ? "This order has been settled in this session" : `Pay ${order.reference}`}>{isSettled ? "Settled" : "Pay"}</button>
                      </span>
                    </div>
                  </article>
                  </Fragment>
                );
              })}
              {visibleOrders.length === 0 && (
                <div className="pos-orders-empty">
                  <span className="pos-orders-empty-icon"><Icon name="cart" size={21} /></span>
                  <strong>{ordersSearch.trim() ? "No matching orders" : "No orders in this service yet"}</strong>
                  <span>{ordersSearch.trim() ? "Try a different reference, steward or item name." : "Send KOT / BOT from Registration to see orders here. Choose Pay to open settlement on the right."}</span>
                </div>
              )}
            </div>
          </section>

          <aside className="pos-payment-pane" aria-label="Order payment details">
            {selectedPaymentOrder ? (
              <>
                <header className="pos-payment-header">
                  <div className="pos-payment-heading-copy">
                    <div className="pos-payment-heading-title-row">
                      <h2>Payment Details</h2>
                      <span className="pos-payment-service-type">{selectedPaymentOrder.serviceType.toLocaleUpperCase()}</span>
                    </div>
                    <p>{selectedPaymentOrder.time} · {selectedPaymentOrder.items} items</p>
                  </div>
                  <nav className="pos-payment-order-nav" aria-label="Switch open order">
                    <button
                      className="pos-payment-order-nav-arrow"
                      type="button"
                      aria-label="Scroll orders left"
                      onClick={() => paymentOrderSelectorRef.current?.scrollBy({ left: -Math.max(180, (paymentOrderSelectorRef.current?.clientWidth ?? 240) * 0.75), behavior: "smooth" })}
                    >‹</button>
                    <div className="pos-payment-order-nav-track" ref={paymentOrderSelectorRef}>
                      {paymentOrderSelectorOrders.map((order) => {
                        const identifier = order.serviceType === "Dining"
                          ? order.tableContext.split(" · ")[0]?.trim() || order.reference
                          : order.reference;
                        const isSelected = order.id === selectedPaymentOrder.id;
                        return (
                          <button
                            key={order.id}
                            className={`pos-payment-order-card${isSelected ? " is-active" : ""}`}
                            type="button"
                            data-payment-order-id={order.id}
                            aria-pressed={isSelected}
                            aria-label={`Open ${order.serviceType} order ${identifier}`}
                            title={`${order.serviceType} · ${identifier}`}
                            onClick={() => openPaymentForOrder(order)}
                          >{identifier}</button>
                        );
                      })}
                    </div>
                    <button
                      className="pos-payment-order-nav-arrow"
                      type="button"
                      aria-label="Scroll orders right"
                      onClick={() => paymentOrderSelectorRef.current?.scrollBy({ left: Math.max(180, (paymentOrderSelectorRef.current?.clientWidth ?? 240) * 0.75), behavior: "smooth" })}
                    >›</button>
                  </nav>
                  <div className="pos-payment-head-actions">
                    <button
                      className="pos-payment-table-identifier pos-payment-table-identifier-right"
                      type="button"
                      onClick={togglePaymentFullscreen}
                      aria-label="Toggle Payment Details full screen"
                      title={paymentFullscreen ? "Exit Payment Details full screen" : "Show Payment Details full screen"}
                    >
                      <span>{selectedPaymentOrder.serviceType === "Dining" ? "TABLE NO." : "ORDER NO."}</span>
                      <strong>{selectedPaymentOrder.serviceType === "Dining" ? selectedPaymentOrder.tableContext.split(" · ")[0] || selectedPaymentOrder.reference : selectedPaymentOrder.reference}</strong>
                    </button>
                    <span className="pos-payment-due-chip">{selectedPaymentBalance > 0 ? `${money(selectedPaymentBalance)} due` : `${money(selectedPaymentNet)} ready`}</span>
                    <button
                      className={`pos-fs-button ${paymentFullscreen ? "is-active" : ""}`}
                      type="button"
                      onClick={togglePaymentFullscreen}
                      aria-pressed={paymentFullscreen}
                      title={paymentFullscreen ? "Back to split view" : "Show payment details full screen"}
                      aria-label={paymentFullscreen ? "Exit full screen" : "Payment details full screen"}
                    >
                      {paymentFullscreen ? "⇲" : "⛶"}
                    </button>
                    <button className="pos-payment-close" type="button" onClick={cancelSelectedPayment} aria-label="Close payment details"><Icon name="close" size={16} /></button>
                  </div>
                </header>
                <div className="pos-payment-scroll">
                  <section className="pos-payment-item-card" aria-label="Item details for selected order">
                    <div className="pos-payment-section-heading"><div><strong>Item Details</strong><small>Order contents loaded from {selectedPaymentOrder.reference}</small></div><div className="pos-payment-item-heading-actions"><b>{selectedPaymentOrder.items} items</b><button type="button" className="pos-payment-items-open" onClick={() => setPaymentItemsModalOpen(true)} aria-haspopup="dialog" aria-label="Open all item details in a popup" title="View all item details">▢ <span>View all</span></button></div></div>
                    {missingPaymentCostLines.length > 0 && <p className="pos-payment-cost-warning" role="alert">Cost price is missing for {missingPaymentCostLines.length} item{missingPaymentCostLines.length === 1 ? "" : "s"}. Add each item's cost price before choosing Cost or Complimentary.</p>}
                    <div className="pos-payment-item-table-wrap">
                      <table className="pos-payment-item-table">
                        <thead><tr><th>Description</th><th>Qty</th><th>UnitPrice</th><th>Amount</th><th>Item discount</th></tr></thead>
                        <tbody>
                          {selectedPaymentOrder.lines.map((line) => {
                            const itemDiscount = paymentLineDiscounts.find((entry) => entry.lineId === line.id);
                            const costMissing = selectedPaymentBillType !== "Standard" && Boolean(itemDiscount?.costMissing);
                            return <tr key={line.id}><td>{cartLineName(line)}</td><td>{line.qty}</td><td>{costMissing ? <span className="pos-payment-cost-missing">Cost not set</span> : money(itemDiscount?.unitPrice ?? line.unitPrice)}</td><td>{costMissing ? <span className="pos-payment-cost-missing">—</span> : money(itemDiscount?.gross ?? cartLineAmount(line))}</td><td className={itemDiscount?.discountedItem ? "pos-payment-item-discount" : "pos-payment-item-discount is-none"}>{itemDiscount?.discountedItem ? <><button type="button" className="pos-payment-item-discount-edit" onClick={() => openPaymentItemDiscountEdit(line.id)} title="Change this item's discount percentage">{itemDiscount.percentage}% <span>Edit</span></button><small>−{money(itemDiscount.amount)}</small></> : <span>—</span>}</td></tr>;
                          })}
                        </tbody>
                        <tfoot><tr><td colSpan={4}>Gross</td><td>{money(selectedPaymentGross)}</td></tr><tr className="pos-payment-item-discount-total"><td colSpan={4}>Item discount total</td><td>−{money(selectedItemDiscount)}</td></tr></tfoot>
                      </table>
                    </div>
                  </section>

                  <div className="pos-payment-main-grid">
                    <section className="pos-payment-entry-card" aria-label="Enter payment methods">
                      <div className="pos-payment-section-heading"><div><strong>Payment Tender</strong></div><span className="pos-payment-currency">LKR · Rs.</span></div>
                      <div className={`pos-payment-balance-hero ${selectedPaymentChange > 0 ? "is-change" : paymentCalculationReady && selectedPaymentBalance <= 0 ? "is-paid" : ""}`} aria-label="Payment balance" aria-live="polite">
                        <div className="pos-payment-balance-main">
                          <span>{!paymentCalculationReady ? "Calculating total" : selectedPaymentChange > 0 ? "Change due" : selectedPaymentBalance > 0 ? "Balance due" : "Fully paid"}</span>
                          <strong>{paymentCalculationReady ? money(selectedPaymentChange > 0 ? selectedPaymentChange : selectedPaymentBalance) : "—"}</strong>
                        </div>
                        <div className="pos-payment-balance-side">
                          <div><span>Net total</span><b>{paymentCalculation ? money(selectedPaymentNet) : "—"}</b></div>
                          <div><span>Paid</span><b>{money(selectedPaymentPaid)}</b></div>
                        </div>
                      </div>
                      <div className="pos-payment-tender-label"><span>Active tenders</span><small>{selectedPaymentModes.length} payment method{selectedPaymentModes.length === 1 ? "" : "s"}</small></div>
                      <div className="pos-payment-method-grid pos-payment-table-head"><span>Payment Mode</span><span>Amount</span><span>Remark</span><span aria-label="Remove payment row">×</span></div>
                      <div className="pos-payment-method-list">
                        {selectedPaymentModes.map((mode) => {
                          const method = mode.code;
                          const label = mode.label;
                          return (
                            <div className={`pos-payment-method-row ${effectiveActivePaymentMethod === method ? "is-active" : ""}`} key={method}>
                              <button className="pos-payment-method-name" type="button" onClick={() => setActivePaymentMethod(method)} aria-pressed={effectiveActivePaymentMethod === method}><span>{paymentModeGlyph(mode)}</span>{label}</button>
                              <div className="pos-payment-amount-field"><span>Rs.</span><input className="pos-payment-amount-input is-keypad-input" type="text" inputMode="none" readOnly value={selectedPaymentAmounts[method] ?? 0} onClick={() => openPaymentKeypad({ kind: "payment", method })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPaymentKeypad({ kind: "payment", method }); } }} aria-haspopup="dialog" aria-label={`${label} payment amount · open touch keypad`} title="Tap to enter amount with the touch keypad" /></div>
                              <input className="pos-payment-remark-input" type="text" maxLength={50} value={selectedPaymentRemarks[method] ?? ""} onFocus={() => setActivePaymentMethod(method)} onChange={(event) => updatePaymentRemark(method, event.target.value)} placeholder={mode.remarksNeed ? "Remark required" : "Remark"} aria-required={mode.remarksNeed} aria-label={`${label} payment remark${mode.remarksNeed ? " required" : ""}`} />
                              <button className="pos-payment-method-remove" type="button" onClick={() => removePaymentModeRow(method)} disabled={selectedPaymentBillType === "Complimentary"} aria-label={`Remove ${label} payment row`} title={`Remove ${label} and return it to the available modes`}>×</button>
                            </div>
                          );
                        })}
                      </div>
                      <div className="pos-payment-available" aria-label="Available payment modes">
                        <div className="pos-payment-available-heading"><strong>Other payment modes</strong><small>{availablePaymentModes.length} available · scroll →</small></div>
                        {availablePaymentModes.length > 0 ? (
                          <div className="pos-payment-mode-strip" role="group" aria-label="Available payment modes. Scroll horizontally to see all methods" tabIndex={0}>
                            {availablePaymentModes.map((mode) => <button type="button" key={mode.code} onClick={() => addPaymentModeRow(mode)} title={`Add ${mode.label} and enter its amount`}><span aria-hidden="true">＋</span>{mode.label}</button>)}
                          </div>
                        ) : (
                          <p className="pos-payment-no-modes">{paymentModesStatus === "loading" ? "Loading available modes…" : paymentModesStatus === "unavailable" ? "Payment modes could not be loaded." : "All available payment modes are already listed."}</p>
                        )}
                      </div>
                      <div className="pos-payment-entry-actions">
                        <button type="button" onClick={clearPaymentAmounts} disabled={!selectedPaymentMethodIds.length}>Clear</button>
                        <button type="button" onClick={backspacePaymentAmount} disabled={!selectedPaymentMethodIds.includes(effectiveActivePaymentMethod)} title={`Remove the last digit from ${activePaymentMode.label}`}>Back Sp.</button>
                        <button className="is-primary" type="button" onClick={fillPaymentBalance} disabled={!selectedPaymentMethodIds.includes(effectiveActivePaymentMethod)}>Full Payment</button>
                      </div>
                    </section>

                    <section className="pos-payment-summary-card" aria-label="Bill totals and settlement options">
                      <div className="pos-payment-section-heading"><div><strong>Bill Summary</strong><small>{selectedPaymentOrder.reference}</small></div></div>
                      <div className="pos-payment-billtypes" role="group" aria-label="Bill type">
                        {(["Standard", "Cost", "Complimentary"] as const).map((type) => <button type="button" key={type} className={selectedPaymentBillType === type ? "is-active" : ""} aria-pressed={selectedPaymentBillType === type} onClick={() => setSelectedPaymentBillType(type)}><span aria-hidden="true">{type === "Standard" ? "⌂" : type === "Cost" ? "▤" : "◇"}</span>{type}</button>)}
                      </div>
                      <div className="pos-payment-credit-toggle" role="group" aria-label="Customer credit type">
                        <button type="button" className={selectedPaymentIsCredit ? "is-active" : ""} aria-pressed={selectedPaymentIsCredit} onClick={openCreditCustomerPicker}>Credit Cus{selectedPaymentCreditCustomer ? ` · ${selectedPaymentCreditCustomer.cusName}` : ""}</button>
                        <button type="button" className={!selectedPaymentIsCredit ? "is-active" : ""} aria-pressed={!selectedPaymentIsCredit} onClick={() => { setPaymentCustomerModes((current) => ({ ...current, [selectedPaymentOrder.id]: "non-credit" })); setCreditCustomerModalOpen(false); setCreditCustomerModalOrderId(null); }}>Non Credit Cus</button>
                      </div>
                      {selectedPaymentIsCredit && selectedPaymentCreditCustomer ? (
                        <div className="pos-payment-credit-values"><span>Available Credit <b>{selectedPaymentCreditCustomer.creditValue == null ? "—" : money(Math.max(0, selectedPaymentCreditCustomer.creditValue - (selectedPaymentCreditCustomer.usedCredit ?? 0)))}</b></span><span>Used Credit <b>{selectedPaymentCreditCustomer.usedCredit == null ? "—" : money(selectedPaymentCreditCustomer.usedCredit)}</b></span></div>
                      ) : null}
                      <div className="pos-payment-guest-type"><span>Guest Type</span><div role="group" aria-label="Guest type">{(["Standard Guest", "VAT Free"] as const).map((type) => <button type="button" key={type} className={(paymentGuestTypes[selectedPaymentOrder.id] ?? "Standard Guest") === type ? "is-active" : ""} aria-pressed={(paymentGuestTypes[selectedPaymentOrder.id] ?? "Standard Guest") === type} onClick={() => setPaymentGuestTypes((current) => ({ ...current, [selectedPaymentOrder.id]: type }))}>{type === "Standard Guest" ? "Std.Guest" : "VAT Free"}</button>)}</div></div>
                      <div className="pos-payment-collapsed-summary" aria-label="Total discount, taxes and charges">
                        <div><small>Total Discount</small><strong>−{money(selectedPaymentDiscount)}</strong></div>
                        <div><small>Total VAT &amp; Taxes</small><strong>{money(selectedPaymentTaxTotal)}</strong></div>
                        <div><small>Total Charges</small><strong>{money(selectedPaymentChargesTotal)}</strong></div>
                      </div>
                      <button
                        className="pos-payment-breakdown-toggle"
                        type="button"
                        aria-expanded={paymentBreakdownExpanded}
                        aria-controls="pos-payment-breakdown-details"
                        onClick={() => setPaymentBreakdownExpanded((expanded) => !expanded)}
                      >
                        <span><span className="pos-payment-breakdown-chevron" aria-hidden="true">⌄</span> Tax &amp; charge breakdown</span>
                        <small>{paymentBreakdownExpanded ? "Hide details" : "Show details"}</small>
                      </button>
                      {paymentBreakdownExpanded && (
                        <div className="pos-payment-breakdown-details" id="pos-payment-breakdown-details">
                          {selectedPaymentIsCredit ? (
                            <div className="pos-payment-customer-discount"><span>Customer discount · {selectedCustomerDiscountPercentage.toFixed(2)}% of eligible items</span><strong>−{money(selectedCustomerDiscount)}</strong></div>
                          ) : (
                            <div className="pos-payment-summary-discount" aria-label="Additional bill-level discount">
                              <strong>Bill-wise discount</strong>
                              <label><small>Percent</small><span><input className="is-keypad-input" type="text" inputMode="none" readOnly value={selectedPaymentManualDiscountPercentage.toFixed(2)} onClick={() => openPaymentKeypad({ kind: "discount-percent" })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPaymentKeypad({ kind: "discount-percent" }); } }} aria-haspopup="dialog" aria-label="Bill discount percentage · open touch keypad" title="Enter percentage; value is calculated from eligible items" />%</span></label>
                              <label><small>Value</small><span>Rs. <input className="is-keypad-input" type="text" inputMode="none" readOnly value={selectedPaymentManualDiscount.toFixed(2)} onClick={() => openPaymentKeypad({ kind: "discount-value" })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPaymentKeypad({ kind: "discount-value" }); } }} aria-haspopup="dialog" aria-label="Bill discount value · open touch keypad" title="Enter value; percentage is calculated from eligible items" /></span></label>
                            </div>
                          )}
                          {selectedPaymentOrder.serviceType === "Delivery" && (
                            <label className="pos-payment-discount"><span>Delivery Charge</span><span>Rs. <input type="number" min="0" step="0.01" inputMode="decimal" value={selectedPaymentDeliveryCharge} onChange={(event) => updatePaymentDeliveryCharge(Number(event.target.value))} aria-label="Delivery charge amount" /></span></label>
                          )}
                          {calculationUnavailableReason && (
                            <div className="pos-forward-calculation-message" role="alert">
                              <span>{calculationUnavailableReason}</span>
                              {!forwardConfigLoading && (!calculationConfigReady || forwardConfigError) && <button type="button" className="pos-forward-retry" onClick={() => setForwardConfigReload((value) => value + 1)}>Retry</button>}
                            </div>
                          )}
                          <dl className="pos-payment-totals pos-payment-breakdown-totals">
                            <div><dt>Gross</dt><dd>{money(selectedPaymentGross)}</dd></div>
                            <div><dt>Item discount total</dt><dd>−{money(selectedItemDiscount)}</dd></div>
                            <div><dt>Bill-wise discount</dt><dd>−{money(selectedPaymentOrderDiscount)}</dd></div>
                            <div><dt>Customer discount</dt><dd>−{money(selectedCustomerDiscount)}</dd></div>
                            <div className="pos-payment-discount-total"><dt>Total Bill Discount</dt><dd>−{money(selectedPaymentDiscount)}</dd></div>
                            <div><dt>Gross After Discount</dt><dd>{money(paymentCalculation?.grossAfterDiscount ?? Math.max(0, selectedPaymentGross - selectedPaymentDiscount))}</dd></div>
                            {paymentCalculation?.dynamicBreakdown ? paymentCalculation.dynamicBreakdown.map((rule) => <div key={rule.code}><dt>{rule.name}</dt><dd>{money(rule.amount)}</dd></div>) : <>
                              <div><dt>Ser. Chg</dt><dd>{money(paymentCalculation?.serviceCharge ?? 0)}</dd></div>
                              <div><dt>TDL</dt><dd>{money(paymentCalculation?.tdl ?? 0)}</dd></div>
                              <div><dt>{paymentCalculation?.otherVatName ?? forwardConfig?.otherVatName ?? "SSCL"}</dt><dd>{money(paymentCalculation?.otherVat ?? 0)}</dd></div>
                              <div><dt>VAT</dt><dd>{money(paymentCalculation?.vat ?? 0)}</dd></div>
                            </>}
                            {selectedPaymentOrder.serviceType === "Delivery" && <div><dt>Delivery Chg</dt><dd>{money(paymentCalculation?.deliveryCharge ?? 0)}</dd></div>}
                          </dl>
                        </div>
                      )}


                    </section>
                  </div>
                  <div
                    ref={paymentItemsGripRef}
                    className="pos-payment-column-grip"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize Item Details and Bill Summary"
                    title="Drag to resize Item Details and Bill Summary"
                    tabIndex={0}
                    onPointerDown={(event) => beginPaymentColumnResize(event, 0)}
                    onKeyDown={(event) => onPaymentColumnGripKeyDown(event, 0)}
                  ><span aria-hidden="true">↔</span></div>
                  <div
                    ref={paymentSummaryGripRef}
                    className="pos-payment-column-grip"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize Bill Summary and Payment Tender"
                    title="Drag to resize Bill Summary and Payment Tender"
                    tabIndex={0}
                    onPointerDown={(event) => beginPaymentColumnResize(event, 1)}
                    onKeyDown={(event) => onPaymentColumnGripKeyDown(event, 1)}
                  ><span aria-hidden="true">↔</span></div>
                </div>
                <div className="pos-payment-actions">
                  <span className="pos-payment-settlement-status">{selectedPaymentOrder.serviceType === "Dining" ? `Table ${selectedPaymentOrder.tableContext.split(" · ")[0] || selectedPaymentOrder.reference}` : `Order ${selectedPaymentOrder.reference}`} · {paymentCalculationReady ? "Ready for settlement" : "Calculating total…"}</span>
                  <button className="is-settle" type="button" onClick={settleSelectedPayment} disabled={!paymentCalculationReady || settlementSubmitting} title={missingPaymentCostLines.length ? "Cost price is missing for one or more items." : !paymentCalculationReady ? "Settlement is disabled until current tax settings are available." : undefined}><span aria-hidden="true">{settlementSubmitting ? "…" : "✓"}</span><span>{settlementSubmitting ? "Saving…" : "Settlement"}</span></button>
                  <button className="is-slip" type="button" onClick={() => void printCustomerSlip()} disabled={!paymentCalculationReady || customerSlipPrinting}><span aria-hidden="true">▤</span><span>{customerSlipPrinting ? "Saving slip…" : "Cus. Slip"}</span></button>
                  <button className="is-cancel" type="button" onClick={cancelSelectedPayment}><span aria-hidden="true">×</span><span>Cancel</span></button>
                </div>
              </>
            ) : (
              <div className="pos-payment-empty">
                <span className="pos-payment-empty-icon" aria-hidden="true">▤</span>
                <strong>Payment details appear here</strong>
                <span>Select a service mode on the left and press <b>Pay</b> on an order. Its items, total and payment balance will load here.</span>
                <small>Settlement writes the bill, item lines and payment tenders to the database.</small>
              </div>
            )}
          </aside>
          <div
            ref={ordGripRef}
            className="pos-panel-grip pos-orders-grip"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize orders and payment panels"
            title="Drag to resize panels"
            onPointerDown={(event) => beginPanelResize(event, ordersLayoutRef.current, ordGripRef.current, 768)}
          />
        </div>
      </section>
      )}

      {reprintOpen && <PosReprintWorkflow onClose={closeReprintWorkflow} />}

      {tableTransferOpen && (
        <div className="pos-transfer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelTableTransfer(); }}>
          <section className="pos-transfer-modal" role="dialog" aria-modal="true" aria-labelledby="pos-table-transfer-title" onKeyDown={(event) => { if (event.key === "Escape") cancelTableTransfer(); }}>
            <header className="pos-transfer-header"><div><span className="pos-orders-eyebrow">ORDER TOOLS · TABLE TRANSFER</span><h2 id="pos-table-transfer-title">Transfer an open table order</h2><p>Choose an open Dining order and move its HoldUps item rows to an available enabled database table.</p></div><button type="button" onClick={cancelTableTransfer} aria-label="Close table transfer">×</button></header>
            <div className="pos-transfer-scroll"><div className="pos-transfer-layout">
              <section className="pos-transfer-panel"><header><div><strong>Open Dining orders</strong><small>{tableTransferLoading ? "Refreshing from HoldUps…" : `${tableTransferOrders.length} open`}</small></div><span>HoldUps</span></header><div className="pos-transfer-order-list">{tableTransferOrders.map((order) => <button type="button" key={order.id} className={`pos-transfer-order-card ${tableTransferOrderId === order.id ? "is-selected" : ""}`} onClick={() => { setTableTransferOrderId(order.id); setTableTransferTarget(""); setTableTransferError(""); }}><span className="pos-transfer-badge">{order.tableContext.split(" · ")[0] || order.reference}</span><span><strong>{order.items} items · {order.localPax + order.foreignPax} Pax</strong><small>{order.lines.slice(0, 2).map(cartLineName).join(" · ")}</small></span><b>{money(order.total)}</b></button>)}{tableTransferOrders.length === 0 && <p className="pos-transfer-empty">No open Dine-in orders found.</p>}</div></section>
              <div className="pos-transfer-center"><div className="pos-transfer-route"><article><small>MAIN TABLE · FROM</small><strong>{tableTransferOrder ? tableTransferOrder.tableContext.split(" · ")[0] || tableTransferOrder.reference : "Choose order"}</strong></article><span aria-hidden="true">→</span><article className="is-target"><small>TABLE · TO</small><strong>{tableTransferTarget || "Select destination"}</strong></article></div><section className="pos-transfer-panel pos-transfer-detail"><header><div><strong>{tableTransferOrder ? `${tableTransferOrder.reference} · Table Details` : "Table Details"}</strong><small>{tableTransferOrder ? `${tableTransferOrder.lines.length} order lines · ${money(tableTransferOrder.total)}` : "Select an open source order"}</small></div></header><div className="pos-transfer-items"><table><thead><tr><th>Item code · Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{tableTransferOrder ? tableTransferOrder.lines.map((line) => <tr key={line.id}><td><strong>{line.product.id}</strong><small>{cartLineName(line)}</small></td><td>{line.qty}</td><td>{money(line.unitPrice)}</td><td>{money(cartLineAmount(line))}</td></tr>) : <tr><td colSpan={4} className="pos-transfer-empty">Choose an order to see its item lines.</td></tr>}</tbody></table></div><footer>All active HoldUps item rows for this table and order date will move together.</footer></section></div>
              <aside className="pos-transfer-panel pos-transfer-destinations"><header><div><strong>Available database tables</strong><small>Only free enabled Dining tables</small></div></header><div className="pos-transfer-dest-list">{tableConfigurationLoading ? <p className="pos-transfer-empty">Loading enabled database tables…</p> : tableConfigurationError ? <p className="pos-transfer-empty" role="alert">{tableConfigurationError}</p> : tableTransferDestinations.map((destination) => <button type="button" key={destination.id} className={tableTransferTarget === destination.id ? "is-selected" : ""} onClick={() => { setTableTransferTarget(destination.id); setTableTransferError(""); }}><strong>{destination.tableNo}</strong><small>{destination.area} · {destination.chairs || "—"} seats</small></button>)}{!tableConfigurationLoading && !tableConfigurationError && tableTransferDestinations.length === 0 && <p className="pos-transfer-empty">No available database tables found.</p>}</div></aside>
            </div>{tableTransferError && <p className="pos-transfer-error" role="alert">{tableTransferError}</p>}</div>
            <footer className="pos-transfer-footer"><span>Transfers update the selected Dining order’s TableNo in HoldUps.</span><div><button type="button" onClick={() => { setTableTransferTarget(""); setTableTransferError(""); }}>Clear</button><button type="button" onClick={cancelTableTransfer}>Cancel</button><button type="button" className="is-confirm" disabled={!tableTransferOrder || !tableTransferTarget || tableTransferSaving} onClick={() => void confirmTableTransfer()}>{tableTransferSaving ? "Transferring…" : "Transfer"}</button></div></footer>
          </section>
        </div>
      )}

      {stewardTransferOpen && (
        <div className="pos-transfer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelStewardTransfer(); }}>
          <section className="pos-transfer-modal" role="dialog" aria-modal="true" aria-labelledby="pos-steward-transfer-title" onKeyDown={(event) => { if (event.key === "Escape") cancelStewardTransfer(); }}>
            <header className="pos-transfer-header"><div><span className="pos-orders-eyebrow">ORDER TOOLS · STEWARD TRANSFER</span><h2 id="pos-steward-transfer-title">Transfer to another steward</h2><p>Only open Dining orders are shown. Select an order, review the current steward, then choose a new steward.</p></div><button type="button" onClick={cancelStewardTransfer} aria-label="Close steward transfer">×</button></header>
            <div className="pos-transfer-scroll"><div className="pos-transfer-layout pos-steward-transfer-layout">
              <section className="pos-transfer-panel"><header><div><strong>Open Dining orders</strong><small>{stewardTransferLoading ? "Refreshing from HoldUps…" : `${stewardTransferOrders.length} open`}</small></div><span>HoldUps</span></header><div className="pos-transfer-order-list">{stewardTransferOrders.map((order) => <button type="button" key={order.id} className={`pos-transfer-order-card ${stewardTransferOrderId === order.id ? "is-selected" : ""}`} onClick={() => { setStewardTransferOrderId(order.id); setStewardTransferNewId(""); setStewardTransferPickerOpen(false); setStewardTransferError(""); }}><span className="pos-transfer-badge">{order.tableContext.split(" · ")[0] || order.reference}</span><span><strong>{order.serviceType} · {order.items} items</strong><small>{order.steward.name || order.steward.id} · {order.lines.slice(0, 2).map(cartLineName).join(" · ")}</small></span><b>{money(order.total)}</b></button>)}{stewardTransferOrders.length === 0 && <p className="pos-transfer-empty">No open orders found.</p>}</div></section>
              <div className="pos-transfer-center">
                <div className="pos-transfer-route">
                  <article><small>SELECTED DINING ORDER</small><strong>{stewardTransferOrder ? stewardTransferOrder.tableContext.split(" · ")[0] || stewardTransferOrder.reference : "Choose an order"}</strong></article>
                  <span aria-hidden="true">→</span>
                  <article className="is-target"><small>TRANSFER TO</small><strong>{stewardTransferTarget?.name || "New steward"}</strong></article>
                </div>
                <div className="pos-transfer-steward-compare">
                  <section className="pos-transfer-current-steward is-highlighted">
                    <span>CURRENT STEWARD</span>
                    <strong>{stewardTransferOrder?.steward.name || "Select a Dining order"}</strong>
                    <small>{stewardTransferOrder?.steward.id ? `User ID · ${stewardTransferOrder.steward.id}` : "—"}</small>
                  </section>
                  <span className="pos-transfer-steward-arrow" aria-hidden="true">→</span>
                  <section className={`pos-transfer-next-steward ${stewardTransferTarget ? "is-selected" : ""}`}>
                    <span>NEW STEWARD</span>
                    <strong>{stewardTransferTarget?.name || "Choose a new steward"}</strong>
                    <small>{stewardTransferTarget?.id ? `User ID · ${stewardTransferTarget.id}` : "Not selected"}</small>
                  </section>
                </div>
                <button type="button" className="pos-transfer-pick-steward" disabled={!stewardTransferOrder || stewardsLoading} onClick={() => { setStewardTransferSearch(""); setStewardTransferError(""); setStewardTransferPickerOpen(true); }}>
                  <span aria-hidden="true">＋</span> Choose New Steward
                </button>
                <section className="pos-transfer-panel pos-transfer-detail">
                  <header><div><strong>{stewardTransferOrder ? `${stewardTransferOrder.reference} · Table Details` : "Table Details"}</strong><small>{stewardTransferOrder ? `${stewardTransferOrder.lines.length} order lines · ${money(stewardTransferOrder.total)}` : "Select a Dining order"}</small></div></header>
                  <div className="pos-transfer-items"><table><thead><tr><th>Item code · Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{stewardTransferOrder ? stewardTransferOrder.lines.map((line) => <tr key={line.id}><td><strong>{line.product.id}</strong><small>{cartLineName(line)}</small></td><td>{line.qty}</td><td>{money(line.unitPrice)}</td><td>{money(cartLineAmount(line))}</td></tr>) : <tr><td colSpan={4} className="pos-transfer-empty">Select an open Dining order to view its items.</td></tr>}</tbody></table></div>
                  <footer>Steward assignment is shown for this POS session.</footer>
                </section>
              </div>
            </div>{stewardTransferError && <p className="pos-transfer-error" role="alert">{stewardTransferError}</p>}</div>
            <footer className="pos-transfer-footer"><span>Steward information is loaded from the existing POS steward list. No database update is made.</span><div><button type="button" onClick={() => { setStewardTransferNewId(""); setStewardTransferError(""); }}>Clear</button><button type="button" onClick={cancelStewardTransfer}>Cancel</button><button type="button" className="is-confirm" disabled={!stewardTransferOrder || !stewardTransferTarget || stewardTransferTarget.id === stewardTransferOrder.steward.id} onClick={confirmStewardTransfer}>Transfer</button></div></footer>
          </section>
        </div>
      )}

      {stewardTransferPickerOpen && stewardTransferOpen && (
        <ModalFrame
          title="Choose New Steward"
          description={stewardTransferOrder ? `${stewardTransferOrder.tableContext.split(" · ")[0] || stewardTransferOrder.reference} · current steward ${stewardTransferOrder.steward.name || stewardTransferOrder.steward.id}. Select a replacement.` : "Select a steward for the selected Dining order."}
          className="pos-modal-steward"
          fullScreen
          onClose={() => setStewardTransferPickerOpen(false)}
        >
          <div className="pos-steward-transfer-picker-content">
            {stewardTransferOrder && <div className="pos-steward-dining-summary" aria-label="Selected Dining order and current steward">
              <div><span>Order</span><strong>{stewardTransferOrder.reference}</strong></div>
              <div><span>Table</span><strong>{stewardTransferOrder.tableContext.split(" · ")[0] || stewardTransferOrder.reference}</strong></div>
              <div><span>Current steward</span><strong>{stewardTransferOrder.steward.name || stewardTransferOrder.steward.id}</strong></div>
            </div>}
            <label className="pos-steward-search">
              <Icon name="search" size={16} />
              <input type="search" value={stewardTransferSearch} onChange={(event) => setStewardTransferSearch(event.target.value)} placeholder="Search by User ID or User Name…" aria-label="Search enabled stewards" />
            </label>
            <p className="pos-steward-hint">Only enabled stewards are shown. The current steward is excluded from the new steward choices.</p>
            <div className="pos-steward-grid" role="listbox" aria-label="Choose a new steward">
              {stewardsLoading && <div className="pos-steward-empty" role="status">Loading stewards…</div>}
              {!stewardsLoading && stewardsError && <div className="pos-steward-empty" role="alert"><span>{stewardsError}</span><button className="pos-steward-retry" type="button" onClick={() => { setStewardsLoading(true); setStewardsError(""); setStewardReload((current) => current + 1); }}>Try again</button></div>}
              {!stewardsLoading && !stewardsError && stewardTransferChoices.map((person) => <button key={person.id} className={`pos-steward-card ${person.id === stewardTransferNewId ? "is-selected" : ""}`} type="button" role="option" aria-selected={person.id === stewardTransferNewId} onClick={() => { setStewardTransferNewId(person.id); setStewardTransferError(""); setStewardTransferPickerOpen(false); }}><StewardAvatar person={person} /><span className="pos-steward-card-copy"><strong>{person.name}</strong><small>User ID: {person.id}</small></span><span className="pos-steward-radio" aria-hidden="true" /></button>)}
              {!stewardsLoading && !stewardsError && stewardTransferChoices.length === 0 && <div className="pos-steward-empty">No other enabled stewards match this search.</div>}
            </div>
          </div>
        </ModalFrame>
      )}

      {mergeTablesOpen && (
        <div className="pos-merge-tables-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelMergeTables(); }}>
          <section className="pos-merge-tables-modal" role="dialog" aria-modal="true" aria-labelledby="pos-merge-tables-title" onKeyDown={(event) => { if (event.key === "Escape") cancelMergeTables(); }}>
            <header className="pos-merge-tables-header">
              <div><span className="pos-orders-eyebrow">ORDER TOOLS · MERGE TABLES</span><h2 id="pos-merge-tables-title">Merge open bills</h2><p>Choose a main table and add one or more source tables. Orders are loaded from HoldUps; merging is session-only.</p></div>
              <button type="button" onClick={cancelMergeTables} aria-label="Close merge tables">×</button>
            </header>
            <div className="pos-merge-service-row"><span>Service type</span><div role="tablist" aria-label="Merge service type"><button type="button" className={mergeServiceFilter === "Dining" ? "is-active" : ""} onClick={() => { setMergeServiceFilter("Dining"); setMergeTargetOrderId(null); setMergePreviewOrderId(null); setMergeSourceOrderId(""); setMergeSourceOrderIds([]); setMergeTablesError(""); }}>Dine-in</button><button type="button" className={mergeServiceFilter === "Take Away" ? "is-active" : ""} onClick={() => { setMergeServiceFilter("Take Away"); setMergeTargetOrderId(null); setMergePreviewOrderId(null); setMergeSourceOrderId(""); setMergeSourceOrderIds([]); setMergeTablesError(""); }}>Take Away</button></div><small>Only open {mergeServiceFilter === "Dining" ? "Dine-in table" : "Take Away"} bills appear below.</small></div>
            <div className="pos-merge-tables-scroll">
              <div className="pos-merge-layout">
                <section className="pos-merge-panel pos-merge-available"><header><div><strong>Available {mergeServiceFilter === "Dining" ? "tables" : "Take Away bills"}</strong><small>{mergeTablesLoading ? "Refreshing from HoldUps…" : `${mergeServiceOrders.length} open`}</small></div><span className="pos-merge-db-pill">HoldUps</span></header><div className="pos-merge-order-list">{mergeTablesLoading && mergeServiceOrders.length === 0 ? <p className="pos-merge-empty">Loading open bills…</p> : mergeServiceOrders.map((order) => <article className={`pos-merge-order-card ${mergeTargetOrderId === order.id ? "is-target" : ""} ${mergeSourceOrderIds.includes(order.id) ? "is-source" : ""}`} key={order.id}><div className="pos-merge-order-card-main"><span className="pos-merge-order-badge">{order.tableContext.split(" · ")[0] || order.reference}</span><div><strong>{order.items} items · {order.localPax + order.foreignPax} Pax</strong><small>{order.lines.slice(0, 2).map(cartLineName).join(" · ")}{order.lines.length > 2 ? " · …" : ""}</small></div><b>{money(order.total)}</b></div><div className="pos-merge-order-card-actions"><button type="button" className={mergeTargetOrderId === order.id ? "is-selected" : ""} onClick={() => { setMergeTargetOrderId(order.id); setMergePreviewOrderId(order.id); setMergeSourceOrderIds((current) => current.filter((id) => id !== order.id)); if (mergeSourceOrderId === order.id) setMergeSourceOrderId(""); setMergeTablesError(""); }}>Set as Main</button><button type="button" disabled={mergeTargetOrderId === order.id || mergeSourceOrderIds.includes(order.id)} onClick={() => { setMergeSourceOrderId(order.id); addMergeSourceOrder(order.id); }}>Add as Source</button></div></article>)}{!mergeTablesLoading && mergeServiceOrders.length === 0 && <p className="pos-merge-empty">No open {mergeServiceFilter === "Dining" ? "Dine-in" : "Take Away"} bills found in HoldUps.</p>}</div></section>
                <div className="pos-merge-center-column">
                  <section className="pos-merge-panel pos-merge-select-panel"><div className="pos-merge-select-field"><label htmlFor="pos-merge-target-select">Main table · Merge to</label><select id="pos-merge-target-select" value={mergeTargetOrderId ?? ""} onChange={(event) => { const nextId = event.target.value; setMergeTargetOrderId(nextId || null); setMergePreviewOrderId(nextId || null); setMergeSourceOrderIds((current) => current.filter((id) => id !== nextId)); if (mergeSourceOrderId === nextId) setMergeSourceOrderId(""); setMergeTablesError(""); }}><option value="">Choose main table</option>{mergeServiceOrders.map((order) => <option value={order.id} key={order.id}>{order.tableContext.split(" · ")[0] || order.reference}</option>)}</select></div><div className="pos-merge-select-field"><label htmlFor="pos-merge-source-select">Source table · Merge from</label><div><select id="pos-merge-source-select" value={mergeSourceOrderId} onChange={(event) => { const id = event.target.value; setMergeSourceOrderId(id); if (id) addMergeSourceOrder(id); }}><option value="">Choose source table</option>{mergeServiceOrders.filter((order) => order.id !== mergeTargetOrderId && (!mergeSourceOrderIds.includes(order.id) || order.id === mergeSourceOrderId)).map((order) => <option value={order.id} key={order.id}>{order.tableContext.split(" · ")[0] || order.reference}</option>)}</select><button type="button" onClick={() => addMergeSourceOrder(mergeSourceOrderId)} disabled={!mergeSourceOrderId || mergeSourceOrderId === mergeTargetOrderId || mergeSourceOrderIds.includes(mergeSourceOrderId)}>{mergeSourceOrderIds.includes(mergeSourceOrderId) ? "Added" : "Add"}</button></div></div></section>
                  <section className="pos-merge-panel pos-merge-items-panel">
                    <div className="pos-merge-preview-tabs" role="tablist" aria-label="Preview main and source table items">
                      <button type="button" role="tab" aria-selected={mergePreviewOrderId === mergeTargetOrder?.id || (!mergePreviewOrderId && Boolean(mergeTargetOrder))} className={mergePreviewOrder?.id === mergeTargetOrder?.id ? "is-active is-main" : "is-main"} disabled={!mergeTargetOrder} onClick={() => setMergePreviewOrderId(mergeTargetOrder?.id ?? null)}><span>PRIMARY · MAIN</span><strong>{mergeTargetOrder ? (mergeTargetOrder.tableContext.split(" · ")[0] || mergeTargetOrder.reference) : "Select a main table"}</strong></button>
                      {mergeSourceOrders.map((order, index) => <button type="button" role="tab" aria-selected={mergePreviewOrder?.id === order.id} className={mergePreviewOrder?.id === order.id ? "is-active is-source" : "is-source"} key={order.id} onClick={() => setMergePreviewOrderId(order.id)}><span>SOURCE {index + 1} · MERGE FROM</span><strong>{order.tableContext.split(" · ")[0] || order.reference}</strong></button>)}
                    </div>
                    <header><div><strong>{mergePreviewOrder ? `${mergePreviewOrder.tableContext.split(" · ")[0] || mergePreviewOrder.reference} · Table Details` : "Table Details"}</strong><small>{mergePreviewOrder ? `${mergePreviewOrder.lines.length} order lines · ${money(mergePreviewOrder.total)}` : "Select a main table or source bill to preview its items"}</small></div><span className={`pos-merge-preview-label ${mergePreviewOrder?.id === mergeTargetOrder?.id ? "is-main" : "is-source"}`}>{mergePreviewOrder?.id === mergeTargetOrder?.id ? "Main Table" : mergePreviewOrder ? `Source · ${mergePreviewOrder.tableContext.split(" · ")[0] || mergePreviewOrder.reference}` : "Preview"}</span></header>
                    <div className="pos-merge-items-scroll"><table><thead><tr><th>Item code · Description</th><th>Qty</th><th>Amount</th></tr></thead><tbody>{mergePreviewOrder ? mergePreviewOrder.lines.map((line) => <tr key={line.id}><td><strong>{line.product.id}</strong><small>{cartLineName(line)}</small></td><td>{line.qty}</td><td>{money(cartLineAmount(line))}</td></tr>) : <tr><td colSpan={3} className="pos-merge-empty-cell">Choose a table to preview its order lines.</td></tr>}</tbody></table></div>
                    <footer>{mergePreviewOrder ? `Showing ${mergePreviewOrder.id === mergeTargetOrder?.id ? "primary main table" : "selected source table"} items. Select another caption above to compare.` : "Order items from each selected table appear here."}</footer>
                  </section>
                </div>
                <aside className="pos-merge-panel pos-merge-summary"><header><div><strong>Merge summary</strong><small>Review the target and source bills</small></div></header><section className="pos-merge-main-target"><span>MAIN TABLE · MERGE TO</span><strong>{mergeTargetOrder ? mergeTargetOrder.tableContext.split(" · ")[0] || mergeTargetOrder.reference : "Choose a main table"}</strong><small>{mergeTargetOrder ? `${mergeTargetOrder.localPax + mergeTargetOrder.foreignPax} Pax · ${money(mergeTargetOrder.total)}` : "The selected bill stays as primary."}</small></section><section className="pos-merge-source-list"><div className="pos-merge-source-heading"><strong>SUB TABLES · MERGE FROM</strong><b>{mergeSourceOrders.length}</b></div>{mergeSourceOrders.length ? mergeSourceOrders.map((order) => <article className="pos-merge-source-card" key={order.id}><div><strong>{order.tableContext.split(" · ")[0] || order.reference}</strong><small>{order.items} items · {money(order.total)}</small></div><button type="button" onClick={() => removeMergeSourceOrder(order.id)} aria-label={`Remove ${order.reference} from merge`}>×</button></article>) : <div className="pos-merge-source-empty">Add one or more source tables to merge.</div>}</section><footer className="pos-merge-total"><span>Combined preview total</span><strong>{money((mergeTargetOrder?.total ?? 0) + mergeSourceOrders.reduce((sum, order) => sum + order.total, 0))}</strong></footer></aside>
              </div>
              {mergeTablesError && <p className="pos-merge-error" role="alert">{mergeTablesError}</p>}
            </div>
            <footer className="pos-merge-footer"><span>Loaded from dbo.Tbl_HoldUps · Changes stay in this POS session; nothing is saved back to the database.</span><div><button type="button" onClick={clearMergeTablesDraft}>Clear</button><button type="button" onClick={cancelMergeTables}>Cancel</button><button type="button" className="is-confirm" disabled={!mergeTargetOrder || !mergeSourceOrders.length} onClick={confirmMergeTables}>Merge tables</button></div></footer>
          </section>
        </div>
      )}

      {splitBillOpen && (
        <div className="pos-split-bill-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelSplitBill(); }}>
          <section className="pos-split-bill-modal" role="dialog" aria-modal="true" aria-labelledby="pos-split-bill-title" onKeyDown={(event) => { if (event.key === "Escape") cancelSplitBill(); }}>
            <header className="pos-split-bill-header">
              <div><span className="pos-orders-eyebrow">ORDER TOOLS · SPLIT BILL</span><h2 id="pos-split-bill-title">Split an open bill</h2><p>Choose an open Dine-in or Take Away order. The original stays unchanged until you confirm.</p></div>
              <button type="button" onClick={cancelSplitBill} aria-label="Close split bill">×</button>
            </header>
            <div className="pos-split-service-row"><span>Service type</span><div role="tablist" aria-label="Split service type"><button type="button" className={splitBillServiceFilter === "Dining" ? "is-active" : ""} onClick={() => { setSplitBillServiceFilter("Dining"); setSplitBillOrderId(null); setSplitBillCount(0); setSplitBillError(""); }}>Dine-in</button><button type="button" className={splitBillServiceFilter === "Take Away" ? "is-active" : ""} onClick={() => { setSplitBillServiceFilter("Take Away"); setSplitBillOrderId(null); setSplitBillCount(0); setSplitBillError(""); }}>Take Away</button></div><small>Open {splitBillServiceFilter === "Dining" ? "table" : "Take Away"} bills from HoldUps.</small></div>
            <div className="pos-split-bill-scroll">
              {!splitBillOrder ? (
                <section className="pos-split-order-picker">
                  <div className="pos-split-step-title"><span>01</span><div><strong>Select the open table order</strong><small>Only open orders in the selected service type can be split here.</small></div></div>
                  <div className="pos-split-order-list">
                    {splitBillServiceOrders.map((order) => (
                      <button key={order.id} type="button" className="pos-split-order-choice" onClick={() => selectOrderForSplit(order)}>
                        <span className="pos-split-order-table">{order.tableContext.split(" · ")[0] || order.reference}</span>
                        <span className="pos-split-order-copy"><strong>{order.items} items · {order.localPax + order.foreignPax} Pax</strong><small>{order.lines.slice(0, 3).map(cartLineName).join(" · ")}{order.lines.length > 3 ? " · …" : ""}</small></span>
                        <span className="pos-split-order-total">{money(order.total)}</span><b aria-hidden="true">›</b>
                      </button>
                    ))}
                    {splitBillServiceOrders.length === 0 && <p className="pos-split-empty">No open {splitBillServiceFilter === "Dining" ? "Dine-in" : "Take Away"} orders are available.</p>}
                  </div>
                </section>
              ) : (
                <>
                  <div className="pos-split-selected-order">
                    <div><span className="pos-split-table-badge">{splitBillOrder.tableContext.split(" · ")[0] || splitBillOrder.reference}</span><div><strong>{splitBillOrder.serviceType} · {splitBillOrder.items} items</strong><small>{splitBillOrder.localPax + splitBillOrder.foreignPax} Pax · {splitBillOrder.time} · {splitBillOrder.steward.name || splitBillOrder.steward.id}</small></div></div>
                    <button type="button" onClick={() => { setSplitBillOrderId(null); setSplitBillCount(0); setSplitBillLineQuantities({}); }}>Change order</button>
                  </div>
                  <section className="pos-split-stage">
                    <div className="pos-split-stage-heading">
                      <div className="pos-split-step-title"><span>01</span><div><strong>Split existing item quantities</strong><small>Started with 2 bills. Move any existing units between bills; each line's total quantity stays exactly the same. You cannot add or remove units here.</small></div></div>
                      <label className="pos-split-count-control">Bills <select value={splitBillCount} onChange={(event) => chooseSplitBillCount(Number(event.target.value))} aria-label="Change bill count">{Array.from({ length: Math.max(0, splitItemUnitCount(splitBillOrder) - 1) }, (_, index) => index + 2).map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
                    </div>
                    <div className="pos-split-pivot-wrap"><table className="pos-split-pivot pos-split-bill-pivot"><thead><tr><th>Order item</th><th>Original qty</th>{Array.from({ length: splitBillCount }, (_, billIndex) => <th key={billIndex}>{billIndex === 0 ? "Primary · Table" : splitBillNames[billIndex] ?? `Bill ${billIndex + 1}`}</th>)}<th>Assigned</th></tr></thead><tbody>{splitBillOrder.lines.map((line) => { const allocation = splitBillLineQuantities[line.id] ?? {}; const assignedCount = Array.from({ length: splitBillCount }, (_, index) => Number(allocation[`B${index + 1}`] ?? 0)).reduce((sum, qty) => sum + qty, 0); return <tr key={line.id}><td><strong>{cartLineName(line)}</strong><small>{money(line.unitPrice)} each{line.remark ? ` · ${line.remark}` : ""}</small></td><td>{line.qty}</td>{Array.from({ length: splitBillCount }, (_, billIndex) => { const hue = billIndex === 0 ? 25 : (118 + billIndex * 47) % 360; const billName = billIndex === 0 ? splitBillOrder.tableContext.split(" · ")[0] || splitBillOrder.reference : splitBillNames[billIndex] ?? `Bill ${billIndex + 1}`; return <td key={billIndex} style={{ backgroundColor: `hsl(${hue} 52% 96%)` }}><input type="number" min="0" max={Math.floor(Number(line.qty) || 0)} step="1" value={Number(allocation[`B${billIndex + 1}`] ?? 0)} onChange={(event) => setSplitLineBillQuantity(line, billIndex, event.target.value)} aria-label={`${cartLineName(line)} quantity assigned to ${billName}`} /></td>; })}<td>{assignedCount === Math.floor(Number(line.qty) || 0) ? <span className="pos-split-qty-ok">{assignedCount} / {line.qty}</span> : <span className="pos-split-invalid">{assignedCount} / {line.qty}</span>}</td></tr>; })}</tbody></table></div>
                    <div className="pos-split-info"><span aria-hidden="true">✓</span>Changing a bill's number automatically transfers units from another bill. The original quantity cannot increase or decrease.</div>
                  </section>
                  <section className="pos-split-stage">
                    <div className="pos-split-step-title"><span>02</span><div><strong>Bill preview</strong><small>The original table is the primary bill. Rename any secondary bill; no physical table is required.</small></div></div>
                    <div className="pos-split-bill-cards">{Array.from({ length: splitBillCount }, (_, billIndex) => { const billKey = `B${billIndex + 1}`; const billLines = splitBillOrder.lines.map((line) => ({ line, qty: Number(splitBillLineQuantities[line.id]?.[billKey] ?? 0) })).filter((entry) => entry.qty > 0); const total = billLines.reduce((sum, entry) => sum + entry.qty * entry.line.unitPrice, 0); const title = billIndex === 0 ? splitBillOrder.tableContext.split(" · ")[0] || splitBillOrder.reference : splitBillNames[billIndex] ?? `Bill ${billIndex + 1}`; return <article className={`pos-split-bill-card ${billIndex === 0 ? "is-primary" : "is-secondary"}`} key={billIndex}><header><div><small>{billIndex === 0 ? "PRIMARY BILL · ORIGINAL TABLE" : "SECONDARY BILL"}</small><strong>{title}</strong></div>{billIndex > 0 && <button type="button" onClick={() => openSplitBillName(billIndex)}>Define Table</button>}</header><div className="pos-split-bill-lines">{billLines.length ? billLines.map(({ line, qty }) => <div key={line.id}><span>{cartLineName(line)} × {qty}</span><b>{money(qty * line.unitPrice)}</b></div>) : <small>No item units assigned yet.</small>}</div><footer><span>Items subtotal</span><strong>{money(total)}</strong></footer></article>; })}</div>
                    <p className="pos-split-session-note">The bills show only items already on the selected order. Tax and charge formulas are not changed by this split setup.</p>
                  </section>
                  {splitBillError && <p className="pos-split-bill-error" role="alert">{splitBillError}</p>}
                </>
              )}
            </div>
            <footer className="pos-split-bill-footer"><span>{splitBillCount ? "Existing item units only · quantity totals stay unchanged." : "Select an open order to start with 2 bills."}</span><div><button type="button" onClick={cancelSplitBill}>Cancel</button>{splitBillCount > 0 && <button type="button" className="is-confirm" onClick={confirmSplitBill}>Confirm split</button>}</div></footer>
          </section>
          {splitBillNameIndex !== null && <div className="pos-split-name-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSplitBillNameIndex(null); }}><section className="pos-split-name-modal" role="dialog" aria-modal="true" aria-labelledby="pos-split-name-title"><h3 id="pos-split-name-title">Define secondary bill</h3><p>Enter the name customers or staff will use for this separate bill.</p><input autoFocus maxLength={40} value={splitBillNameDraft} onChange={(event) => setSplitBillNameDraft(event.target.value)} placeholder="For example: P1 Solo or Family Bill"/><div><button type="button" onClick={() => setSplitBillNameIndex(null)}>Cancel</button><button type="button" className="is-confirm" onClick={saveSplitBillName}>Save name</button></div></section></div>}
        </div>
      )}

      {creditCustomerModalOpen && creditCustomerModalOrderId && (
        <div className="pos-credit-customer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCreditCustomerPicker(); }}>
          <section className="pos-credit-customer-modal" role="dialog" aria-modal="true" aria-labelledby="pos-credit-customer-title" onKeyDown={(event) => { if (event.key === "Escape") closeCreditCustomerPicker(); }}>
            <header><div><span className="pos-orders-eyebrow">CREDIT CUSTOMER</span><h2 id="pos-credit-customer-title">Select a customer</h2><small>Only enabled credit customers are shown.</small></div><button type="button" onClick={closeCreditCustomerPicker} aria-label="Close credit customer list">×</button></header>
            <label className="pos-credit-customer-search"><span aria-hidden="true">⌕</span><input autoFocus type="search" value={creditCustomerSearch} onChange={(event) => setCreditCustomerSearch(event.target.value)} placeholder="Search ID, name, address, or phone" aria-label="Search credit customers" /></label>
            <div className="pos-credit-customer-list" aria-live="polite">
              {creditCustomerLoading ? <p className="pos-credit-customer-message">Loading credit customers…</p> : creditCustomerError ? <p className="pos-credit-customer-message is-error" role="alert">{creditCustomerError}</p> : creditCustomerRows.length === 0 ? <p className="pos-credit-customer-message">No enabled credit customers found.</p> : creditCustomerRows.map((entry) => (
                <button className="pos-credit-customer-row" type="button" key={entry.cusCode} onClick={() => selectCreditCustomer(entry)}>
                  <span className="pos-credit-customer-code">{entry.cusCode}</span>
                  <span className="pos-credit-customer-main"><strong>{entry.cusName}</strong><small>{entry.address || "Address not available"}</small><small>{[entry.phone, entry.email].filter(Boolean).join(" · ") || "Contact details not available"}</small></span>
                  <span className="pos-credit-customer-discount">{entry.disPre.toFixed(2)}%<small>Discount</small></span>
                </button>
              ))}
            </div>
            <footer><span>Select a customer to apply their customer discount.</span><button type="button" onClick={closeCreditCustomerPicker}>Cancel</button></footer>
          </section>
        </div>
      )}

      {paymentItemsModalOpen && selectedPaymentOrder && (
        <div
          className="pos-payment-items-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentItemsModalOpen(false); }}
        >
          <section
            className="pos-payment-items-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pos-payment-items-modal-title"
            onKeyDown={(event) => { if (event.key === "Escape") setPaymentItemsModalOpen(false); }}
          >
            <header>
              <div><span className="pos-orders-eyebrow">ORDER ITEMS · {selectedPaymentOrder.reference}</span><h2 id="pos-payment-items-modal-title">Item Details</h2><small>{selectedPaymentOrder.items} items · discount and configured tax/charge breakdown</small></div>
              <button type="button" onClick={() => setPaymentItemsModalOpen(false)} aria-label="Close item details">×</button>
            </header>
            <div className="pos-payment-items-modal-scroll">
              <table className="pos-payment-items-modal-table">
                <thead><tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Amount</th><th>Item Discount</th>{paymentCalculation?.dynamicBreakdown ? paymentCalculation.dynamicBreakdown.map((rule) => <th key={rule.code}>{rule.name}</th>) : <><th>Other VAT</th><th>Service Charge</th></>}<th>Line Total</th></tr></thead>
                <tbody>
                  {selectedPaymentOrder.lines.map((line, index) => {
                    const discount = paymentLineDiscounts.find((entry) => entry.lineId === line.id);
                    const lineCalculation = paymentCalculation?.lines?.[index];
                    return <tr key={line.id}>
                      <td>{cartLineName(line)}</td><td>{line.qty}</td>
                      <td>{money(discount?.unitPrice ?? line.unitPrice)}</td><td>{money(discount?.gross ?? cartLineAmount(line))}</td>
                      <td className={discount?.discountedItem ? "is-discounted" : "is-none"}>{discount?.discountedItem ? <><button type="button" className="pos-payment-item-discount-edit" onClick={() => openPaymentItemDiscountEdit(line.id)}>{discount.percentage}% · Edit</button><small>−{money(discount.amount)}</small></> : "—"}</td>
                      {paymentCalculation?.dynamicBreakdown ? paymentCalculation.dynamicBreakdown.map((rule) => <td key={rule.code}>{lineCalculation ? money(lineCalculation.dynamicValues?.[rule.code] ?? 0) : "—"}</td>) : <><td>{lineCalculation ? money(lineCalculation.otherVat) : "—"}</td><td>{lineCalculation ? money(lineCalculation.serviceCharge) : "—"}</td></>}
                      <td className="is-line-total">{lineCalculation ? money(lineCalculation.netTotal) : "—"}</td>
                    </tr>;
                  })}
                </tbody>
                <tfoot><tr><td colSpan={3}>Order totals</td><td>{money(selectedPaymentGross)}</td><td>−{money(selectedItemDiscount)}</td>{paymentCalculation?.dynamicBreakdown ? paymentCalculation.dynamicBreakdown.map((rule) => <td key={rule.code}>{money(rule.amount)}</td>) : <><td>{money(paymentCalculation?.otherVat ?? 0)}</td><td>{money(paymentCalculation?.serviceCharge ?? 0)}</td></>}<td className="is-line-total">{paymentCalculation ? money(paymentCalculation.netTotal) : "—"}</td></tr></tfoot>
              </table>
            </div>
          </section>
        </div>
      )}

      {paymentItemDiscountEdit && (
        <div className="pos-item-discount-edit-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentItemDiscountEdit(null); }}>
          <section className="pos-item-discount-edit-modal" role="dialog" aria-modal="true" aria-labelledby="pos-item-discount-edit-title" onKeyDown={(event) => { if (event.key === "Escape") setPaymentItemDiscountEdit(null); }}>
            <header><div><span className="pos-orders-eyebrow">ITEM DISCOUNT</span><h2 id="pos-item-discount-edit-title">Change item discount</h2><small>{paymentItemDiscountEdit.itemName}</small></div><button type="button" onClick={() => setPaymentItemDiscountEdit(null)} aria-label="Close item discount editor">×</button></header>
            <div className="pos-item-discount-edit-body">
              <label>Configured discount rate<input type="text" value={`${paymentItemDiscountEdit.basePercentage.toFixed(2)}%`} readOnly /></label>
              <label>New discount percentage<input type="number" min="0" max="100" step="0.01" value={paymentItemDiscountEdit.percentage} onChange={(event) => setPaymentItemDiscountEdit((current) => current ? { ...current, percentage: event.target.value } : current)} /></label>
              <label>Remark{Number(paymentItemDiscountEdit.percentage) > paymentItemDiscountEdit.basePercentage ? <strong className="is-required">Required</strong> : <small>Required when increasing the configured rate</small>}<textarea maxLength={300} value={paymentItemDiscountEdit.remark} onChange={(event) => setPaymentItemDiscountEdit((current) => current ? { ...current, remark: event.target.value } : current)} placeholder="Reason for increasing this item's discount" /></label>
              <p>A lower rate can be applied directly. An increased rate is currently available to any user, but needs a remark.</p>
            </div>
            <footer><button type="button" onClick={() => setPaymentItemDiscountEdit(null)}>Cancel</button><button className="is-confirm" type="button" onClick={savePaymentItemDiscountEdit}>Apply discount</button></footer>
          </section>
        </div>
      )}

      {selectedPaymentOrder && <div className={`pos-print-document pos-customer-slip ${printDocumentKind === "customer" ? "is-active" : ""}`} aria-hidden="true">
        <header className="pos-receipt-brand"><img className="pos-receipt-logo" src="/millamirissa.png" alt="Mila Mirissa" /><small>{customerSlipLocationName || "—"} · CUSTOMER COPY</small></header>
        <div className="pos-receipt-banner">ORDER CONFIRMATION</div>
        <p className="pos-receipt-intro">Dear Customer,<br />Please check the items listed below. Let us know if any correction is needed before the final bill.</p>
        <div className="pos-receipt-meta">
          <div><b>Order type</b><span>{selectedPaymentOrder.serviceType.toUpperCase()}</span></div>
          <div><b>Steward</b><span>{selectedPaymentOrder.steward.name || selectedPaymentOrder.steward.id || "—"}</span></div>
          <div><b>Order / table no.</b><span>{selectedPaymentOrder.serviceType === "Dining" ? selectedPaymentOrder.tableContext.split(" · ")[0] || selectedPaymentOrder.reference : selectedPaymentOrder.reference}</span></div>
          <div><b>Date in</b><span>{new Date().toLocaleString("en-LK", { dateStyle: "short", timeStyle: "short" })}</span></div>
          <div><b>Reference No.</b><span>{customerSlipRefNo ?? ""}</span></div>
          <div className="is-wide"><b>Customer</b><span>{selectedPaymentOrder.customer.name || ""}</span></div>
        </div>
        <div className="pos-receipt-food-band">FOOD</div>
        <table className="pos-receipt-table"><thead><tr><th>Item description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>
          {selectedPaymentOrder.lines.map((line, index) => {
            const paymentLine = paymentLineDiscounts.find((entry) => entry.lineId === line.id);
            const unitPrice = paymentLine?.unitPrice ?? line.unitPrice;
            const amount = paymentLine?.gross ?? cartLineAmount(line);
            return <tr key={`${line.id}-${index}`}><td><strong>{cartLineName(line)}</strong><small>{line.product.id}</small></td><td>{line.qty.toFixed(2)}</td><td>{money(unitPrice).replace("Rs. ", "")}</td><td>{money(amount).replace("Rs. ", "")}</td></tr>;
          })}
        </tbody></table>
        <div className="pos-receipt-totals">
          <div><span>Gross</span><b>{money(selectedPaymentGross)}</b></div>
          {selectedPaymentDiscount > 0 && <div><span>Discount</span><b>−{money(selectedPaymentDiscount)}</b></div>}
          {selectedPaymentDeliveryCharge > 0 && <div><span>Delivery charge</span><b>{money(selectedPaymentDeliveryCharge)}</b></div>}
          {paymentCalculation?.dynamicBreakdown?.map((rule) => <div key={rule.code}><span>{rule.name}</span><b>{money(rule.amount)}</b></div>)}
          <div className="is-grand"><span>NET TOTAL</span><b>{money(selectedPaymentNet)}</b></div>
        </div>
        <p className="pos-receipt-not-final">PLEASE NOTE: THIS IS NOT YOUR FINAL BILL</p>
        <footer className="pos-receipt-powered"><span>POWERED BY</span><img src="/echef-powered-by-v2.png" alt="EChef Software Solutions" /><b>0772336233</b></footer>
      </div>}

      {settlementPrintData && <div className={`pos-print-document pos-settlement-slip ${printDocumentKind === "settlement" ? "is-active" : ""}`} aria-hidden="true">
        <header className="pos-receipt-brand"><img className="pos-receipt-logo is-settlement-logo" src="/millamirissa.png" alt="Mila Mirissa" /><small>{settlementPrintData.locationName || "—"} · FINAL BILL</small></header>
        <div className="pos-receipt-meta">
          <div><b>Order type</b><span>{settlementPrintData.order.serviceType.toUpperCase()}</span></div><div><b>Bill type</b><span>{settlementPrintData.billType.toUpperCase()}</span></div>
          <div><b>Cashier</b><span>{settlementPrintData.cashierName || "—"}</span></div><div><b>Steward</b><span>{settlementPrintData.order.steward.name || settlementPrintData.order.steward.id || "—"}</span></div>
          <div><b>Bill No.</b><span>{settlementPrintData.billNo}</span></div><div><b>Table / order</b><span>{settlementPrintData.order.serviceType === "Dining" ? settlementPrintData.order.tableContext.split(" · ")[0] || settlementPrintData.order.reference : settlementPrintData.order.reference}</span></div>
          <div><b>Pax count</b><span>{settlementPrintData.order.localPax + settlementPrintData.order.foreignPax || 1}</span></div><div><b>Date in</b><span>{new Date().toLocaleString("en-LK", { dateStyle: "short", timeStyle: "short" })}</span></div>
        </div>
        <div className="pos-receipt-food-band">FOOD</div>
        <table className="pos-receipt-table"><thead><tr><th>Item description</th><th>Qty</th><th>Price</th><th>Amount</th><th>Item disc.</th></tr></thead><tbody>
          {settlementPrintData.order.lines.map((line, index) => {
            const itemDiscount = settlementPrintData.itemDiscounts[index];
            return <tr key={`${line.id}-${index}`}><td><strong>{cartLineName(line)}</strong><small>{line.product.id}</small></td><td>{line.qty.toFixed(2)}</td><td>{money(itemDiscount?.unitPrice ?? line.unitPrice).replace("Rs. ", "")}</td><td>{money(itemDiscount?.gross ?? cartLineAmount(line)).replace("Rs. ", "")}</td><td>{itemDiscount?.amount ? `−${money(itemDiscount.amount).replace("Rs. ", "")}` : "—"}</td></tr>;
          })}
        </tbody></table>
        <div className="pos-receipt-totals">
          <div><span>Gross</span><b>{money(settlementPrintData.gross)}</b></div>
          <div className="is-discount"><span>Line-item discount total</span><b>−{money(settlementPrintData.itemDiscountTotal)}</b></div>
          <div className="is-discount"><span>Bill-level discount</span><b>−{money(settlementPrintData.billDiscount)}</b></div>
          <div className="is-discount is-total-discount"><span>TOTAL DISCOUNT</span><b>−{money(settlementPrintData.discount)}</b></div>
          {settlementPrintData.deliveryCharge > 0 && <div><span>Delivery charge</span><b>{money(settlementPrintData.deliveryCharge)}</b></div>}
          {settlementPrintData.taxes.map((tax, index) => <div key={`${tax.name}-${index}`}><span>{tax.name}</span><b>{money(tax.amount)}</b></div>)}
          <div className="is-grand"><span>NET TOTAL</span><b>{money(settlementPrintData.netTotal)}</b></div>
        </div>
        <div className="pos-receipt-payments-title">· · · · · PAYMENTS · · · · ·</div>
        {settlementPrintData.payments.map((payment, index) => <div className="pos-receipt-payment" key={`${payment.label}-${index}`}><span>{payment.label}</span><b>{money(payment.amount)}</b></div>)}
        <div className="pos-receipt-payment is-paid"><span>PAID AMOUNT</span><b>{money(settlementPrintData.payments.reduce((sum, payment) => sum + payment.amount, 0))}</b></div>
        <div className="pos-receipt-payment"><span>{settlementPrintData.payments.reduce((sum, payment) => sum + payment.amount, 0) >= settlementPrintData.netTotal ? "CHANGE" : "BALANCE DUE"}</span><b>{money(Math.abs(settlementPrintData.payments.reduce((sum, payment) => sum + payment.amount, 0) - settlementPrintData.netTotal))}</b></div>
        <p className="pos-receipt-thanks">THANK YOU · COME AGAIN</p>
        <footer className="pos-receipt-powered"><span>POWERED BY</span><img src="/echef-powered-by-v2.png" alt="EChef Software Solutions" /><b>0772336233</b></footer>
      </div>}

      {paymentKeypadTarget && selectedPaymentOrder && <div className="pos-payment-keypad-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closePaymentKeypad(false); }}>
        <section className="pos-payment-keypad" role="dialog" aria-modal="true" aria-labelledby="pos-payment-keypad-title" onKeyDown={(event) => { if (event.key === "Escape") closePaymentKeypad(false); }}>
          <header><div><span className="pos-orders-eyebrow">TOUCH INPUT · {selectedPaymentOrder.reference}</span><h2 id="pos-payment-keypad-title">{paymentKeypadTarget.kind === "discount-percent" ? "Enter Discount Percentage" : paymentKeypadTarget.kind === "discount-value" ? "Enter Discount Value" : `Enter ${getPaymentModeDisplay(paymentKeypadTarget.method, paymentModeCatalog).label} Amount`}</h2></div><button type="button" onClick={() => closePaymentKeypad(false)} aria-label="Close keypad">×</button></header>
          <output className="pos-payment-keypad-display" aria-live="polite"><small>{paymentKeypadTarget.kind === "discount-percent" ? "%" : "Rs."}</small>{paymentKeypadValue || "0"}</output>
          <div className={`pos-payment-keypad-body ${paymentKeypadTarget.kind === "payment" && getPaymentModeDisplay(paymentKeypadTarget.method, paymentModeCatalog).isCash ? "has-cash-denominations" : ""}`}>
            <div className="pos-payment-keypad-grid" aria-label="Touch number pad">
              {["7", "8", "9", "4", "5", "6", "1", "2", "3"].map((key) => <button key={key} type="button" onClick={() => pressPaymentKeypad(key)}>{key}</button>)}
              <button className="is-utility" type="button" onClick={() => pressPaymentKeypad("clear")}>Clear</button>
              <button type="button" onClick={() => pressPaymentKeypad("0")}>0</button>
              <button type="button" onClick={() => pressPaymentKeypad(".")}>.</button>
              <button className="is-utility" type="button" onClick={() => pressPaymentKeypad("backspace")} aria-label="Backspace">⌫</button>
            </div>
            {paymentKeypadTarget.kind === "payment" && getPaymentModeDisplay(paymentKeypadTarget.method, paymentModeCatalog).isCash && <aside className="pos-payment-keypad-cash" aria-label="All cash denominations">
              <strong>Cash Amount · All Values</strong>
              <small>Tap a denomination to add it to Cash. Apply to save.</small>
              <div className="pos-payment-keypad-cash-grid">
                {CASH_DENOMINATIONS.map((denomination) => <button key={denomination} type="button" onClick={() => addCashDenominationToKeypad(denomination)}>{denomination % 1 ? denomination.toFixed(2) : denomination.toLocaleString("en-LK")}</button>)}
              </div>
            </aside>}
          </div>
          <footer className={paymentKeypadTarget.kind === "payment" ? "has-full-payment" : ""}>
            <button type="button" onClick={() => closePaymentKeypad(false)}>Cancel</button>
            {paymentKeypadTarget.kind === "payment" && <button className="is-full-payment" type="button" onClick={fillPaymentKeypadBalance}>Full Payment</button>}
            <button className="is-confirm" type="button" onClick={() => closePaymentKeypad(true)}>Apply amount</button>
          </footer>
        </section>
      </div>}

      </>
      )}

      {modal === "stewards" && (
        <ModalFrame
          title="Choose Steward"
          description={diningSetupInProgress && selectedTable
            ? `${selectedTable} · ${tablePaxTotal} guests. Select a steward to open Registration.`
            : "Choose the POS user responsible for this order."}
          className="pos-modal-steward"
          fullScreen
          onClose={cancelServiceSwitch}
        >
          {diningSetupInProgress && selectedTable && (
            <div className="pos-steward-dining-summary" aria-label="Selected table and pax">
              <div><span>Table</span><strong>{selectedTable.split(" · ")[0]}</strong></div>
              <div><span>Area</span><strong>{areaName}</strong></div>
              <div><span>Local Pax</span><strong>{tablePaxLocal}</strong></div>
              <div><span>Foreign Pax</span><strong>{tablePaxForeign}</strong></div>
              <div><span>Total Pax</span><strong>{tablePaxTotal}</strong></div>
            </div>
          )}
          <label className="pos-steward-search">
            <Icon name="search" size={16} />
            <input type="search" value={stewardSearch} onChange={(event) => setStewardSearch(event.target.value)} placeholder="Search by User ID or User Name…" aria-label="Search stewards by User ID or User Name" />
          </label>
          <p className="pos-steward-hint">Only enabled stewards with GroupID 002 are shown. User ID, User Name, and Picture are displayed.</p>
          <div className="pos-steward-grid" role="listbox" aria-label="Available stewards">
            {stewardsLoading && <div className="pos-steward-empty" role="status">Loading stewards…</div>}
            {!stewardsLoading && stewardsError && (
              <div className="pos-steward-empty" role="alert">
                <span>{stewardsError}</span>
                <button className="pos-steward-retry" type="button" onClick={() => { setStewardsLoading(true); setStewardsError(""); setStewardReload((current) => current + 1); }}>Try again</button>
              </div>
            )}
            {!stewardsLoading && !stewardsError && filteredStewards.map((person) => (
              <button
                key={person.id}
                className={`pos-steward-card ${person.id === currentSteward?.id ? "is-selected" : ""}`}
                type="button"
                role="option"
                aria-selected={person.id === currentSteward?.id}
                onClick={() => selectSteward(person)}
              >
                <StewardAvatar person={person} />
                <span className="pos-steward-card-copy">
                  <strong>{person.name}</strong>
                  <small>User ID: {person.id}</small>
                </span>
                <span className="pos-steward-radio" aria-hidden="true" />
              </button>
            ))}
            {!stewardsLoading && !stewardsError && filteredStewards.length === 0 && <div className="pos-steward-empty">No users match that search.</div>}
          </div>
        </ModalFrame>
      )}

      {modal === "pax" && (
        <ModalFrame
          title="Dining Pax Details"
          description="Enter local and foreign guest counts separately to complete dining registration."
          className="pos-modal-narrow pos-modal-pax"
          onClose={cancelServiceSwitch}
        >
          <div className="pos-pax-context">
            <span>Table</span><strong>{selectedTable || "Not selected"}</strong>
            <span>Steward</span><strong>{currentSteward?.name ?? "Not selected"}</strong>
          </div>
          <div className="pos-pax-fields">
            <label className="pos-field">
              <span>Local pax</span>
              <input type="number" min="0" max="99" step="1" inputMode="numeric" value={paxDraft.local} onChange={(event) => setPaxDraft((current) => ({ ...current, local: event.target.value }))} />
            </label>
            <label className="pos-field">
              <span>Foreign pax</span>
              <input type="number" min="0" max="99" step="1" inputMode="numeric" value={paxDraft.foreign} onChange={(event) => setPaxDraft((current) => ({ ...current, foreign: event.target.value }))} />
            </label>
          </div>
          <div className="pos-pax-total" aria-live="polite">
            <span>Total guests</span>
            <strong>{(Number(paxDraft.local) || 0) + (Number(paxDraft.foreign) || 0)}</strong>
          </div>
          <div className="pos-modal-actions">
            {diningSetupInProgress && <button className="pos-button" type="button" onClick={() => setModal("stewards")}>Back to Steward</button>}
            <button className="pos-button" type="button" onClick={cancelServiceSwitch}>Cancel</button>
            <button className="pos-button pos-button-primary" type="button" onClick={confirmPaxCounts}>{pendingServiceType === "Dining" ? "Confirm Dining · Start New Order" : "Continue to Menu"}</button>
          </div>
        </ModalFrame>
      )}

      {modal === "qr-orders" && (
        <ModalFrame
          title="Waiting QR Orders"
          description="Review unpaid orders received from table and takeaway QR codes."
          className="pos-modal-qr-orders"
          onClose={() => setModal(null)}
        >
          <div className="pos-qr-modal-toolbar">
            <span aria-live="polite">
              {qrOrdersLoading
                ? "Refreshing waiting orders…"
                : `${qrOrders.length} waiting order${qrOrders.length === 1 ? "" : "s"}`}
            </span>
            <button
              className="pos-qr-modal-refresh"
              type="button"
              onClick={() => void refreshQrOrders(true)}
              disabled={qrOrdersLoading}
            >
              <Icon name="refresh" size={14} /> Refresh
            </button>
          </div>

          {qrOrdersError && <div className="pos-qr-modal-error" role="alert">{qrOrdersError}</div>}

          {qrOrdersLoading && qrOrders.length === 0 ? (
            <div className="pos-qr-modal-empty" role="status">Loading waiting QR orders…</div>
          ) : qrOrders.length ? (
            <div className="pos-qr-order-list">
              {qrOrders.map((order) => {
                const key = qrOrderKey(order);
                const isAdded = addedQrOrderKeys.has(key);
                const isTakeaway = order.orderType === "TA" || /^TA(?:-|$)/i.test(order.tableNo || "");
                const itemCount = new Set(order.lines.map((line) => line.itemCode.trim().toLocaleUpperCase())).size;
                return (
                  <article className="pos-qr-order-card" key={key}>
                    <header className="pos-qr-order-card-header">
                      <div className="pos-qr-order-title-group">
                        <strong>{isTakeaway ? order.tableNo || "Take Away" : `Table ${order.tableNo || "—"}`}</strong>
                        <span>{order.invoiceNo}</span>
                      </div>
                      <time>{timeSince(order.placedAt)}</time>
                    </header>

                    {(order.tableGroup || order.customerName || order.customerPhone || order.pax > 0) && (
                      <div className="pos-qr-order-meta">
                        {order.tableGroup && <span>{order.tableGroup}</span>}
                        {order.pax > 0 && <span>{order.pax} guests</span>}
                        {order.customerName && <span>{order.customerName}</span>}
                        {order.customerPhone && <span>{order.customerPhone}</span>}
                      </div>
                    )}

                    <div className="pos-qr-order-lines">
                      {order.lines.map((line, index) => (
                        <div className="pos-qr-order-line" key={`${line.itemCode}-${line.remark}-${index}`}>
                          <span className="pos-qr-line-qty">{line.qty}×</span>
                          <span className="pos-qr-line-copy">
                            <strong>{line.name || line.itemCode}</strong>
                            {line.remark && <small>{line.remark}</small>}
                          </span>
                          <b>{money((Number(line.unitPrice) || 0) * (Number(line.qty) || 0))}</b>
                        </div>
                      ))}
                    </div>

                    <footer className="pos-qr-order-card-footer">
                      <span>{itemCount.toLocaleString("en-LK")} item{itemCount === 1 ? "" : "s"} · <strong>{money(order.total)}</strong></span>
                      <button
                        type="button"
                        onClick={() => addQrOrderToCart(order)}
                        disabled={isAdded}
                        title={isAdded ? "Items from this order are already in the current cart." : "Add these QR-order items to the current cart."}
                      >
                        {isAdded ? <><Icon name="check" size={14} /> Added to New Order</> : <><Icon name="plus" size={14} /> Add to New Order</>}
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          ) : qrOrdersError ? (
            <div className="pos-qr-modal-empty">QR orders could not be loaded. Refresh to try again.</div>
          ) : (
            <div className="pos-qr-modal-empty">No waiting QR orders right now.</div>
          )}
        </ModalFrame>
      )}

      {modal === "open-item" && selectedProduct && (
        <ModalFrame
          title={editingCartLineId ? "Edit Open Item" : "Open Item"}
          description="Set the item description, starting price, portions, and remarks before adding it."
          className={`pos-modal-open-item ${remarkPickerOpen ? "is-remark-picker-open" : ""}`}
          onClose={closeItemEditor}
        >
          <div className={`pos-open-item-editor-layout ${remarkPickerOpen ? "has-remark-picker" : ""}`}>
            <div className="pos-open-item-editor-main">
              <div className="pos-editor-product-summary">
                <span>Menu item</span>
                <strong>{selectedProduct.name}</strong>
                <small>Starting price: {money(selectedProduct.price)}</small>
              </div>
              <div className="pos-open-item-fields">
                <label className="pos-field">
                  <span>Item name</span>
                  <input autoFocus value={openItemNameDraft} onChange={(event) => setOpenItemNameDraft(event.target.value)} maxLength={120} placeholder="Enter item description" />
                </label>
                <label className="pos-field">
                  <span>Price per item</span>
                  <input type="number" min="0" step="0.01" inputMode="decimal" value={openItemPriceDraft} onChange={(event) => setOpenItemPriceDraft(event.target.value)} />
                </label>
                <label className="pos-field">
                  <span>Quantity</span>
                  <input type="number" min="1" max="999" step="1" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} onBlur={() => setQuantity(String(editorQuantity))} />
                </label>
              </div>
              <div className="pos-item-remark-editor pos-open-item-remark-editor">
                <div className="pos-item-remark-toolbar">
                  <label htmlFor="pos-open-item-remark">Item remarks <small>Use the button to show presets · text remains editable</small></label>
                </div>
                <div className="pos-item-remark-input">
                  <textarea
                    id="pos-open-item-remark"
                    ref={itemRemarkInputRef}
                    aria-controls="pos-open-item-remark-picker-panel"
                    rows={3}
                    value={itemRemark}
                    onBlur={handleRemarkPickerFocusExit}
                    onChange={(event) => setItemRemark(event.target.value)}
                    maxLength={500}
                    placeholder="Add a preparation note or special request"
                  />
                  {renderRemarkPickerToggle("pos-open-item-remark-picker-panel")}
                </div>
              </div>
            </div>
            {renderRemarkPickerPanel("pos-open-item-remark-picker-panel")}
          </div>
          <div className="pos-editor-total"><span>Line total</span><strong>{money(openItemDraftTotal)}</strong></div>
          <div className="pos-modal-actions">
            <button className="pos-button" type="button" onClick={closeItemEditor}>Cancel</button>
            <button className="pos-button pos-button-primary" type="button" onClick={confirmOpenItem}>{editingCartLineId ? "Save Changes" : "Add Open Item"}</button>
          </div>
        </ModalFrame>
      )}

      {modal === "set-menu" && selectedProduct && (
        <ModalFrame
          title={editingCartLineId ? "Edit Set Menu" : "Set Menu"}
          description="Choose optional combo items and add a note to each plate."
          className="pos-modal-set-menu"
          onClose={closeItemEditor}
        >
          <div className="pos-set-menu-header">
            <div className="pos-editor-product-summary">
              <span>Set-menu item</span>
              <strong>{selectedProduct.name}</strong>
              <small>Base price per plate: {money(selectedProduct.price)}</small>
            </div>
            <label className="pos-field pos-plate-count-field">
              <span>Plate count</span>
              <input type="number" min="1" max="99" step="1" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} onBlur={() => setQuantity(String(editorPlateCount))} />
            </label>
          </div>
          {comboTypesError && <p className="pos-editor-inline-note">Combo labels could not be loaded. Choices are grouped by their menu combo-type codes.</p>}
          {!comboGroups.length && <p className="pos-editor-inline-note">No enabled combo-item choices are available for this set menu. Plate notes can still be entered.</p>}
          <div className="pos-set-menu-plates">
            {Array.from({ length: editorPlateCount }, (_, index) => {
              const plate = index + 1;
              const plateRemark = comboRmksDraft[plate] ?? "";
              return (
                <section className="pos-set-menu-plate" key={plate}>
                  <header className="pos-set-menu-plate-header"><span>{plate}</span><strong>Plate {plate}</strong><small>{money(selectedProduct.price)} base</small></header>
                  {comboGroups.length > 0 && (
                    <div className="pos-set-menu-combo-grid">
                      {comboGroups.map((group) => {
                        const key = comboDraftKey(plate, group.code);
                        return (
                          <label className="pos-field pos-combo-choice" key={group.code}>
                            <span style={{ color: group.color }}>{group.name}</span>
                            <select value={comboSelectionDraft[key] ?? ""} onChange={(event) => setComboSelectionDraft((current) => ({ ...current, [key]: event.target.value }))}>
                              <option value="">No selection</option>
                              {group.items.map((item) => <option key={item.id} value={item.id}>{item.name} (+{money(item.price)})</option>)}
                            </select>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <label className="pos-field pos-plate-remark-field">
                    <span>Plate {plate} note</span>
                    <textarea rows={2} value={plateRemark} onChange={(event) => setComboRmksDraft((current) => ({ ...current, [plate]: event.target.value }))} maxLength={500} placeholder="Optional note for this plate" />
                  </label>
                  {remarkSuggestions.combo.length > 0 && (
                    <div className="pos-remark-suggestion-list pos-combo-suggestion-list">
                      {remarkSuggestions.combo.map((suggestion) => (
                        <button key={suggestion} type="button" className={hasRemarkSuggestion(plateRemark, suggestion) ? "is-selected" : ""} aria-pressed={hasRemarkSuggestion(plateRemark, suggestion)} onClick={() => setComboRmksDraft((current) => ({ ...current, [plate]: toggleRemarkSuggestion(current[plate] ?? "", suggestion) }))}>{suggestion}</button>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          <div className="pos-editor-total"><span>Set-menu total · {editorPlateCount} plate{editorPlateCount === 1 ? "" : "s"} + selected combos</span><strong>{money(setMenuDraftTotal)}</strong></div>
          <div className="pos-modal-actions">
            <button className="pos-button" type="button" onClick={closeItemEditor}>Cancel</button>
            <button className="pos-button pos-button-primary" type="button" onClick={confirmSetMenu}>{editingCartLineId ? "Save Changes" : "Add Set Menu"}</button>
          </div>
        </ModalFrame>
      )}

      {modal === "quantity" && selectedProduct && (
        <ModalFrame
          title={editingCartLine ? "Edit Item" : "Item Quantity"}
          description={editingCartLine ? "This item is already in the order. Adjust its total quantity and save changes." : "Set quantity, add editable remarks, and assign diners for Dining orders."}
          className={`pos-modal-item-quantity ${remarkPickerOpen ? "is-remark-picker-open" : ""}`}
          onClose={closeItemEditor}
        >
          <div className={`pos-item-quantity-layout ${remarkPickerOpen ? "has-remark-picker" : ""}`}>
            <div className="pos-item-quantity-details">
              <div className="pos-qty-product">
                <div className="pos-qty-product-info">
                  <strong>{selectedProduct.name}</strong>
                  <span>Unit price</span>
                  {editingCartLine && <span className="pos-qty-existing-badge"><span aria-hidden="true">✓</span>Already added · Qty {editingCartLine.qty}</span>}
                </div>
                <b>{money(selectedProduct.price)}</b>
              </div>
              <div className="pos-item-remark-editor">
                <div className="pos-item-remark-toolbar">
                  <label htmlFor="pos-quick-item-remark">Item Remark <small>Use the button to show presets · text remains editable</small></label>
                </div>
                <div className="pos-item-remark-input">
                  <textarea
                    id="pos-quick-item-remark"
                    ref={itemRemarkInputRef}
                    aria-controls="pos-quantity-remark-picker-panel"
                    rows={3}
                    value={itemRemark}
                    onBlur={handleRemarkPickerFocusExit}
                    onChange={(event) => setItemRemark(event.target.value)}
                    placeholder="Add a preparation note or special request"
                    maxLength={500}
                  />
                  {renderRemarkPickerToggle("pos-quantity-remark-picker-panel")}
                </div>
              </div>
              {serviceType === "Dining" && selectedTable ? (
                <section className="pos-dining-person-picker" aria-label="Assign item to diners">
                  <header>
                    <div><strong>Assign to pax</strong><small>P1, P2, etc. follow the party count. Details are optional.</small></div>
                    <div className="pos-pax-header-actions"><span>{selectedDiningCapacity} seat{selectedDiningCapacity === 1 ? "" : "s"}</span><button type="button" className="pos-manage-pax-button" onClick={openPaxManager}>Manage pax</button></div>
                  </header>
                  <div className="pos-dining-person-options">
                    {diningPeople.map((person) => (
                      <div className="pos-dining-person-option" key={person}>
                        <button
                          className={`pos-dining-person-choice ${paxToneClass(person)} ${diningPersonDraft.includes(person) ? "is-selected" : ""}`}
                          style={paxColors[person] === undefined ? { backgroundColor: "#F3F1ED", borderColor: "#D9D3CA", color: "#60594F" } : { backgroundColor: `hsl(${paxColors[person]} 75% 95%)`, borderColor: `hsl(${paxColors[person]} 45% 76%)`, color: `hsl(${paxColors[person]} 45% 30%)` }}
                          type="button"
                          aria-pressed={diningPersonDraft.includes(person)}
                          title={paxDisplayLabel(person, paxNames)}
                          onClick={() => toggleDiningPerson(person)}
                        >
                          <strong>{person}</strong>
                          {paxNames[person] && <small>{paxNames[person]}</small>}
                        </button>
                      </div>
                    ))}
                    {!diningPeople.length && <span className="pos-dining-person-empty">Set the guest count to show pax labels.</span>}
                  </div>
                  <div className="pos-dining-assigned-summary"><span>Assigned to</span><strong>{diningPersonDraft.length ? diningPersonDraft.map((person) => paxDisplayLabel(person, paxNames)).join(" · ") : "No person selected"}</strong></div>
                  {tableConfigurationError && <p className="pos-table-capacity-note">Live capacity could not be loaded; the POS floor-plan chair count is being used.</p>}
                </section>
              ) : serviceType === "Dining" ? (
                <p className="pos-dining-assignment-note">Select a dining table to enable person assignment.</p>
              ) : (
                <p className="pos-dining-assignment-note">Person assignment is available for Dining orders only.</p>
              )}
            </div>
            <aside className="pos-item-quantity-controls" aria-label="Quantity controls">
              <div className="pos-qty-control-heading"><span>Quantity</span><small>Tap a number or adjust</small></div>
              <div className="pos-qty-adjust-row">
                <button type="button" onClick={() => stepQuantity(-1)} aria-label="Decrease quantity">−</button>
                <div className="pos-qty-display" aria-live="polite">{quantity}</div>
                <button type="button" onClick={() => stepQuantity(1)} aria-label="Increase quantity">+</button>
              </div>
              <div className="pos-numpad">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((key) => (
                  <button key={key} className={key === "Clear" ? "is-clear" : ""} type="button" onClick={() => handleNumpad(key)}>{key}</button>
                ))}
              </div>
              <div className="pos-item-quantity-total"><span>Line total</span><strong>{money(selectedProduct.price * editorQuantity)}</strong></div>
            </aside>
            {renderRemarkPickerPanel("pos-quantity-remark-picker-panel")}
          </div>
          {paxManagerOpen && (
            <div className="pos-pax-rename-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setPaxManagerOpen(false); }}>
              <section className="pos-pax-manager-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-pax-manager-title">
                <header><div><h3 id="pos-pax-manager-title">Manage pax</h3><p>Names, colors, and photos are optional. Colors start unset.</p></div><button className="pos-pax-manager-close" type="button" aria-label="Close" onClick={() => setPaxManagerOpen(false)}>×</button></header>
                <div className="pos-pax-manager-rows">
                  {paxCameraTarget && <div className="pos-pax-camera-preview">{pendingPaxCapture ? <Image className="pos-pax-captured-preview" src={pendingPaxCapture.dataUrl} alt={`Captured photo preview for ${pendingPaxCapture.person}`} width={320} height={240} unoptimized /> : <video ref={paxCameraVideoRef} autoPlay muted playsInline aria-label="Live camera preview"/>}<div>{pendingPaxCapture ? <><button className="pos-button" type="button" onClick={retakePaxPhoto}>Retake photo</button><button className="pos-button pos-button-primary" type="button" onClick={confirmPaxPhoto}>Use this photo</button></> : <><button className="pos-button pos-button-primary" type="button" onClick={capturePaxPhoto}>Capture photo</button><button className="pos-button" type="button" onClick={closePaxCamera}>Close camera</button></>}</div></div>}
                  {paxCameraError && <p className="pos-pax-camera-error" role="status">{paxCameraError}</p>}
                  {diningPeople.map((person) => (
                    <div className="pos-pax-manager-row" key={person}>
                      <strong className="pos-pax-manager-label">{person}</strong>
                      <label className="pos-pax-manager-name"><span className="pos-sr-only">Optional name for {person}</span><input maxLength={24} value={paxNameDrafts[person] ?? ""} onChange={(event) => setPaxNameDrafts((current) => ({ ...current, [person]: event.target.value }))} placeholder="Optional name" /></label>
                      <label className="pos-pax-color-picker"><span>Color <small>{paxColorDrafts[person] == null ? "Not set" : `Hue ${paxColorDrafts[person]}°`}</small></span><input aria-label={`Choose color for ${person}`} type="range" min="0" max="359" step="1" value={paxColorDrafts[person] ?? 180} onChange={(event) => setPaxColorDrafts((current) => ({ ...current, [person]: Number(event.target.value) }))} /></label>
                      <button className="pos-pax-color-clear" type="button" onClick={() => setPaxColorDrafts((current) => ({ ...current, [person]: null }))} disabled={paxColorDrafts[person] == null}>Clear</button>
                      <div className="pos-pax-photo-control">
                        {paxPhotoDrafts[person] && <Image src={paxPhotoDrafts[person]} alt={`${person} preview`} width={32} height={32} unoptimized />}
                        <button className="pos-pax-camera-button" type="button" title={`Take photo for ${person}`} aria-label={`Take photo for ${person}`} onClick={() => openPaxCamera(person)}><span aria-hidden="true">📷</span><span>Take photo</span></button>
                        <label className="pos-pax-camera-button pos-pax-upload-button" title={`Choose image for ${person}`} aria-label={`Choose image for ${person}`}><span aria-hidden="true">＋</span><span>Upload</span><input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) readPaxPhoto(file, person); event.currentTarget.value = ""; }} /></label>
                      </div>
                    </div>
                  ))}
                  {!diningPeople.length && <p className="pos-pax-manager-empty">Set the guest count to show P1, P2, etc.</p>}
                </div>
                <footer><button className="pos-button" type="button" onClick={() => setPaxManagerOpen(false)}>Cancel</button><button className="pos-button pos-button-primary" type="button" onClick={savePaxManager}>Save pax details</button></footer>
              </section>
            </div>
          )}
          <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={closeItemEditor}>Cancel</button><button className="pos-button pos-button-primary" type="button" onClick={confirmQuantity}>{editingCartLineId ? "Save Changes" : "Add to Order"}</button></div>
        </ModalFrame>
      )}

      {modal === "tables" && (
        <ModalFrame
          title="Table Layout"
          description="Set local and foreign pax above the floor plan. Exact-fit and larger tables proceed directly; smaller available tables ask for confirmation."
          className="pos-modal-floorplan"
          fullScreen
          onClose={cancelServiceSwitch}
        >
          <div className="pos-floorplan-toolbar">
            <div className="pos-area-tabs" role="tablist" aria-label="Dining areas">
              {tableAreas.map((area, index) => <button key={`${area.groupId}-${area.name}-${index}`} className={area.name === areaName ? "is-active" : ""} type="button" role="tab" aria-selected={area.name === areaName} onClick={() => selectTableMapArea(area)}>{area.name}<small className="pos-area-table-count">{area.count}</small></button>)}
              {!tableAreas.length && <span className="pos-table-data-message">{tableConfigurationLoading ? "Loading table groups…" : tableConfigurationError || "No enabled table groups found."}</span>}
            </div>
            <div className="pos-floorplan-pax-toolbar" aria-label="Dining guest counts">
              <div className="pos-floorplan-pax-copy">
                <strong>Guest count before table selection</strong>
                <small>Tap a count for direct number entry.</small>
              </div>
              <div className="pos-floorplan-pax-controls">
                <div className="pos-floorplan-pax-control">
                  <span>Local Pax</span>
                  <button type="button" aria-label="Decrease Local Pax" disabled={tablePaxLocal <= 0} onClick={() => adjustPaxDraft("local", -1)}>−</button>
                  <button className="pos-floorplan-pax-value" type="button" aria-label={`Enter Local Pax directly; currently ${tablePaxLocal}`} onClick={() => openFloorPaxKeypad("local")}>{tablePaxLocal}</button>
                  <button type="button" aria-label="Increase Local Pax" disabled={tablePaxLocal >= 99} onClick={() => adjustPaxDraft("local", 1)}>+</button>
                </div>
                <div className="pos-floorplan-pax-control">
                  <span>Foreign Pax</span>
                  <button type="button" aria-label="Decrease Foreign Pax" disabled={tablePaxForeign <= 0} onClick={() => adjustPaxDraft("foreign", -1)}>−</button>
                  <button className="pos-floorplan-pax-value" type="button" aria-label={`Enter Foreign Pax directly; currently ${tablePaxForeign}`} onClick={() => openFloorPaxKeypad("foreign")}>{tablePaxForeign}</button>
                  <button type="button" aria-label="Increase Foreign Pax" disabled={tablePaxForeign >= 99} onClick={() => adjustPaxDraft("foreign", 1)}>+</button>
                </div>
                <div className="pos-floorplan-pax-total"><strong>{tablePaxTotal}</strong><span>Total Pax</span></div>
              </div>
            </div>
          </div>
          <div className="pos-floorplan-pax-hint" role="status" aria-live="polite">
            {tableConfigurationLoading ? "Refreshing live table availability…" : tablePaxTotal < 1
              ? "Add at least one Local or Foreign Pax. Table selection is locked until pax is entered."
              : <><strong>{paxEligibleMapTables.length} available table{paxEligibleMapTables.length === 1 ? "" : "s"} meet or exceed {tablePaxTotal} pax.</strong> {exactPaxTableCount} exact-fit table{exactPaxTableCount === 1 ? " gets" : "s get"} a ripple highlight; larger tables proceed directly.{paxUnderCapacityMapTables.length ? ` ${paxUnderCapacityMapTables.length} smaller available table${paxUnderCapacityMapTables.length === 1 ? " requires" : "s require"} confirmation.` : ""}</>}
          </div>

          <div className="pos-floorplan-layout">
            <section className="pos-floorplan-map-panel" aria-label={`${areaName} table map`}>
              <div className="pos-floorplan-board" data-outline={currentArea.outline} data-density={currentArea.autoGrid ? "compact-grid" : "saved-layout"} style={{ height: `${currentArea.boardHeight}px` }}>
                <div className="pos-floorplan-boundary" aria-hidden="true" />
                <span className="pos-floorplan-area-label">{areaName}</span>
                <span className="pos-floorplan-fixture">{currentArea.fixture}</span>
                <span className="pos-floorplan-entry">Entrance</span>
                {visibleMapTables.map((table) => {
                  const occupied = !table.vacant && !table.reserved;
                  const reserved = table.reserved;
                  const unavailable = occupied || reserved;
                  const seatCapacity = capacityForMapTable(areaName, table);
                  const isAvailableAfterPax = tablePaxTotal > 0 && table.vacant && !reserved;
                  const isEligible = isAvailableAfterPax && seatCapacity >= tablePaxTotal;
                  const isExactFit = isAvailableAfterPax && seatCapacity === tablePaxTotal;
                  const isUndersized = isAvailableAfterPax && seatCapacity < tablePaxTotal;
                  const tableFitClass = reserved
                    ? "is-reserved"
                    : occupied
                      ? "is-occupied"
                      : tablePaxTotal < 1
                      ? "is-pax-unset"
                      : isExactFit
                        ? "is-exact-fit"
                        : isUndersized
                          ? "is-pax-under-capacity"
                          : "is-pax-fit";
                  const tableStatusDescription = reserved
                    ? "reserved"
                    : occupied
                      ? "occupied"
                      : tablePaxTotal < 1
                      ? "add pax before selecting"
                      : isExactFit
                        ? "available, exact capacity; select directly"
                        : isEligible
                          ? "available and larger than the party; select directly"
                          : "available but below the pax count; confirmation required";
                  return (
                    <div key={`${currentArea.groupId}-${table.tableNo}`} className={`pos-floor-table ${tableFitClass}`} data-shape={table.shape} style={{ left: `${table.x}%`, top: `${table.y}%` }}>
                      {(!currentArea.autoGrid || selectedMapTable === table.tableNo) && Array.from({ length: seatCapacity }, (_, seatIndex) => {
                        const angle = -90 + (360 / Math.max(1, seatCapacity)) * seatIndex;
                        const radians = angle * Math.PI / 180;
                        const left = 50 + Math.cos(radians) * 42;
                        const top = 50 + Math.sin(radians) * 42;
                        return <span key={seatIndex} className="pos-floorplan-chair" aria-hidden="true" style={{ left: `${left}%`, top: `${top}%`, transform: `translate(-50%, -50%) rotate(${angle + 90}deg)` }} />;
                      })}
                      <button
                        className="pos-floor-table-button"
                        type="button"
                        data-status={reserved ? "reserved" : occupied ? "occupied" : "available"}
                        disabled={unavailable || tablePaxTotal < 1 || tableConfigurationLoading}
                        aria-disabled={unavailable || tablePaxTotal < 1 || tableConfigurationLoading}
                        aria-label={`${tableLabel(table.tableNo)}, seating capacity ${seatCapacity}, ${tableStatusDescription}`}
                        title={`${tableLabel(table.tableNo)} · ${seatCapacity} seats · ${tableStatusDescription}`}
                        onClick={() => confirmTableSelection(table)}
                      >
                        <strong>{tableLabel(table.tableNo)}</strong><small>{seatCapacity} seats</small>
                      </button>
                    </div>
                  );
                })}
                {!visibleMapTables.length && <div className="pos-floorplan-empty">{tableConfigurationLoading ? "Loading tables…" : tableConfigurationError || "No enabled tables in this group."}</div>}
              </div>
              <div className="pos-floorplan-legend">
                <span><i className="pos-floorplan-status-dot is-available" />Available</span>
                <span><i className="pos-floorplan-status-dot is-occupied" />Occupied</span>
                <span><i className="pos-floorplan-status-dot is-reserved" />Reserved</span>
                <span><i className="pos-floorplan-chair-key" />Chair position</span>
              </div>
            </section>

          </div>

          {floorPaxKeypadTarget && (
            <div className="pos-floorplan-pax-keypad-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) { setFloorPaxKeypadTarget(null); setFloorPaxKeypadValue(""); } }}>
              <section className="pos-floorplan-pax-keypad" role="dialog" aria-modal="true" aria-labelledby="pos-floor-pax-keypad-title" onMouseDown={(event) => event.stopPropagation()}>
                <header>
                  <div><h3 id="pos-floor-pax-keypad-title">Enter {floorPaxKeypadTarget === "local" ? "Local" : "Foreign"} Pax</h3><p>Current count: {floorPaxKeypadTarget === "local" ? tablePaxLocal : tablePaxForeign}. Enter 0–99.</p></div>
                  <button className="pos-icon-button" type="button" aria-label="Close pax numpad" onClick={() => { setFloorPaxKeypadTarget(null); setFloorPaxKeypadValue(""); }}><Icon name="close" size={16} /></button>
                </header>
                <div className="pos-floorplan-pax-keypad-display" aria-live="polite"><span>New count</span><strong>{floorPaxKeypadValue || "—"}</strong></div>
                <div className="pos-floorplan-pax-keypad-grid">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((key) => <button key={key} className={key === "Clear" ? "is-clear" : key === "⌫" ? "is-backspace" : ""} type="button" onClick={() => handleFloorPaxKeypad(key)}>{key}</button>)}
                </div>
                <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={() => { setFloorPaxKeypadTarget(null); setFloorPaxKeypadValue(""); }}>Cancel</button><button className="pos-button pos-button-primary" type="button" disabled={!/^\d{1,2}$/.test(floorPaxKeypadValue)} onClick={applyFloorPaxKeypad}>Apply count</button></div>
              </section>
            </div>
          )}
          {pendingUndersizedTable && (
            <div className="pos-floorplan-capacity-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setPendingUndersizedTable(null); }}>
              <section className="pos-floorplan-capacity-confirm" role="alertdialog" aria-modal="true" aria-labelledby="pos-floor-capacity-confirm-title" aria-describedby="pos-floor-capacity-confirm-message" onMouseDown={(event) => event.stopPropagation()}>
                <span className="pos-floorplan-capacity-confirm-icon" aria-hidden="true">!</span>
                <h3 id="pos-floor-capacity-confirm-title">Confirm smaller-capacity table</h3>
                <p id="pos-floor-capacity-confirm-message"><strong>{tableLabel(pendingUndersizedTable.table.tableNo)}</strong> seats {pendingUndersizedTable.capacity}, but the pax count is {pendingUndersizedTable.paxCount}. Continue with this table?</p>
                <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={() => setPendingUndersizedTable(null)}>Cancel</button><button className="pos-button pos-button-primary" type="button" onClick={confirmUndersizedTable}>OK</button></div>
              </section>
            </div>
          )}
        </ModalFrame>
      )}

      {modal === "customer" && (
        <ModalFrame
          title={customerModalService === "Pick Up" ? "Pick Up Order" : customerModalService === "Delivery" ? "Delivery Order" : "Customer Details"}
          description={pendingServiceType
            ? `Confirming starts a clean ${pendingServiceType} order. Cancelling keeps ${serviceType} and its current order.`
            : customerModalService === "Pick Up" || customerModalService === "Delivery"
              ? "Enter contact details and review previous orders."
              : "Add optional customer details to this order."}
          className="pos-modal-wide pos-modal-customer"
          fullScreen
          onClose={pendingServiceType ? cancelServiceSwitch : () => setModal(null)}
        >
          <form className="pos-customer-form" onSubmit={saveCustomer}>
            <div className="pos-customer-layout">
              <section className="pos-form-card">
                <div className="pos-form-two">
                  <label className="pos-field"><span>Contact Number {customerModalService === "Pick Up" || customerModalService === "Delivery" ? "*" : "(optional)"}</span><input required={customerModalService === "Pick Up" || customerModalService === "Delivery"} inputMode="tel" value={customerDraft.phone} onChange={(event) => setCustomerDraft((value) => ({ ...value, phone: event.target.value }))} placeholder="077 123 4567" /></label>
                  <label className="pos-field"><span>Name</span><input value={customerDraft.name} onChange={(event) => setCustomerDraft((value) => ({ ...value, name: event.target.value }))} placeholder="Customer name" /></label>
                </div>
                {customerModalService === "Delivery" && <label className="pos-field"><span>Delivery Address *</span><input required value={customerDraft.address} onChange={(event) => setCustomerDraft((value) => ({ ...value, address: event.target.value }))} placeholder="Street, area and landmark" /></label>}
                <label className="pos-field"><span>{customerModalService} Remarks</span><textarea rows={2} value={customerDraft.remarks} onChange={(event) => setCustomerDraft((value) => ({ ...value, remarks: event.target.value }))} placeholder="Order notes" /></label>
                <div className="pos-form-two">
                  <label className="pos-field"><span>{customerModalService} Time</span><input type="time" value={customerDraft.time} onChange={(event) => setCustomerDraft((value) => ({ ...value, time: event.target.value }))} /></label>
                  <label className="pos-field"><span>Customer Remarks</span><input value={customerDraft.customerRemarks} onChange={(event) => setCustomerDraft((value) => ({ ...value, customerRemarks: event.target.value }))} placeholder="Optional" /></label>
                </div>
                <div className="pos-behaviour-label">Customer Behaviour</div>
                <div className="pos-behaviour-scale" role="group" aria-label="Customer behaviour score">
                  {[1, 2, 3, 4, 5].map((score) => <button key={score} className={customerDraft.behaviour === score ? "is-active" : ""} type="button" aria-pressed={customerDraft.behaviour === score} onClick={() => setCustomerDraft((value) => ({ ...value, behaviour: score }))}>{score}</button>)}
                </div>
              </section>
              <section className="pos-history-card">
                <h3>ORDER HISTORY</h3>
                <div className="pos-history-table-wrap"><table className="pos-history-table"><thead><tr><th>Invoice</th><th>Amount</th><th>Date</th><th>Visits</th></tr></thead><tbody>
                  {historyMatchesSample ? SAMPLE_HISTORY.map((row) => <tr key={row.invoice}><td>{row.invoice}</td><td>{money(row.amount)}</td><td>{row.date}</td><td>{row.visits}</td></tr>) : <tr><td colSpan={4} className="pos-history-empty">{historyDigits.length < 9 ? "Enter a contact number." : "No previous orders found."}</td></tr>}
                </tbody></table></div>
                <div className="pos-history-total"><span>Total</span><strong>{money(historyTotal)}</strong></div>
                <p className="pos-history-hint">Enter a contact number to check previous orders.</p>
              </section>
            </div>
            <div className="pos-modal-actions">
              <button className="pos-button" type="button" onClick={pendingServiceType ? cancelServiceSwitch : () => setModal(null)}>Cancel</button>
              <button className="pos-button" type="button" onClick={() => { setCustomerDraft(EMPTY_CUSTOMER); }}>Reset</button>
              <button className="pos-button pos-button-primary" type="submit">{pendingServiceType ? `Confirm ${pendingServiceType} · Start New Order` : "Save &amp; Return to Menu"}</button>
            </div>
          </form>
        </ModalFrame>
      )}

      <section
        id="pos-options-screen"
        ref={optionsScreenRef}
        className={`pos-options-screen ${optionsOpen ? "is-open" : ""}`}
        role="dialog"
        aria-modal={optionsOpen}
        aria-labelledby="pos-options-title"
        aria-hidden={!optionsOpen}
      >
        <aside className="pos-options-rail">
          <div className="pos-options-brand">
            <span>EChef<small>Mila Mirissa · Point of Sale</small></span>
          </div>
          <div className="pos-options-rail-heading">
            <h2 id="pos-options-title">Options</h2>
            <p>Order tools and terminal controls, all in one place.</p>
          </div>
          <div className="pos-options-keyboard-setting">
            <div className="pos-options-keyboard-copy">
              <span className="pos-options-keyboard-icon" aria-hidden="true">⌨</span>
              <span><strong>On-screen keyboard</strong><small id="pos-onscreen-keyboard-description">POS Split layout · shown when an editable field is focused.</small></span>
            </div>
            <button
              className={`pos-options-switch ${onScreenKeyboardEnabled ? "is-on" : ""}`}
              type="button"
              role="switch"
              aria-checked={onScreenKeyboardEnabled}
              aria-label="On-screen keyboard"
              aria-describedby="pos-onscreen-keyboard-description"
              onClick={toggleOnScreenKeyboard}
            >
              <span className="pos-options-switch-track" aria-hidden="true"><span /></span>
              <span className="pos-options-switch-state">{onScreenKeyboardEnabled ? "ON" : "OFF"}</span>
            </button>
          </div>
          <div className="pos-options-navigation">
            <button ref={optionsCloseRef} className="pos-options-back" type="button" onClick={() => setOptionsOpen(false)}>
              <span aria-hidden="true">←</span> Back to POS
            </button>
            <button className="pos-options-cancel" type="button" onClick={() => setOptionsOpen(false)}>Cancel</button>
          </div>
        </aside>

        <main className="pos-options-main">
          <header className="pos-options-main-head">
            <div>
              <div className="pos-options-eyebrow">MILA MIRISSA · POS CONTROLS</div>
              <p>Choose an action for this terminal.</p>
            </div>
            <div className="pos-options-main-head-actions">
              <span className="pos-options-total">{POS_OPTION_ACTION_COUNT} actions</span>
              <button className="pos-options-close" type="button" onClick={() => setOptionsOpen(false)} aria-label="Return to Point of Sale" title="Return to Point of Sale">
                <Icon name="close" size={15} />
              </button>
            </div>
          </header>
          <div className="pos-options-groups">
            {POS_OPTION_GROUPS.map((group) => (
              <section className={`pos-options-group is-${group.tone}`} key={group.title}>
                <header className="pos-options-group-head">
                  <h3>{group.title}</h3>
                  <span>{group.actions.length} actions</span>
                </header>
                <div className="pos-options-action-grid">
                  {group.actions.map((action) => (
                    <button
                      className="pos-options-action"
                      key={action.label}
                      type="button"
                      onClick={() => {
                        if (action.label === "Reprint") {
                          setOptionsOpen(false);
                          setReprintOpen(true);
                          return;
                        }
                        if (action.label === "Table Configuration") {
                          setOptionsOpen(false);
                          router.push("/pos/table-configuration");
                          return;
                        }
                        if (action.label === "Merge") {
                          void openMergeTablesWorkflow();
                          return;
                        }
                        if (action.label === "Split") {
                          openSplitBillWorkflow();
                          return;
                        }
                        if (action.label === "Table Transfer") {
                          void openTableTransferWorkflow();
                          return;
                        }
                        if (action.label === "Steward Transfer") {
                          void openStewardTransferWorkflow();
                          return;
                        }
                        notify(`${action.label} is not connected yet.`);
                      }}
                      title={action.label === "Table Configuration" ? "Open the full-screen floor layout editor" : action.label === "Reprint" ? "Find a bill and load its database details" : `${action.label} is not connected yet`}
                    >
                      <span className="pos-options-action-icon" aria-hidden="true">{action.icon}</span>
                      <span className="pos-options-action-label"><strong>{action.label}</strong><small>{action.description}</small></span>
                      <span className="pos-options-action-arrow" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>
      </section>

      {onScreenKeyboardEnabled && keyboardTarget?.isConnected && !optionsOpen && !reprintOpen && (
        <TouchKeyboard
          mode={getTouchKeyboardMode(keyboardTarget)}
          multiline={keyboardTarget instanceof HTMLTextAreaElement}
          fieldLabel={keyboardTarget.getAttribute("aria-label") || keyboardTarget.getAttribute("placeholder") || keyboardTarget.name || "Touch input"}
          shifted={keyboardShifted}
          symbols={keyboardSymbols}
          onKey={handleTouchKeyboardKey}
          onClose={() => { keyboardTarget.blur(); setKeyboardTarget(null); }}
        />
      )}

      {settlementSuccess && (
        <div className={`pos-success-backdrop ${settlementSuccess.isClosing ? "is-closing" : ""}`}>
          <section className="pos-success-card" role="status" aria-live="polite" aria-atomic="true">
            <div className="pos-success-accent" />
            <div className="pos-success-confetti" aria-hidden="true">
              {Array.from({ length: 32 }, (_, index) => (
                <i
                  key={index}
                  style={{
                    left: `${(index * 37 + 5) % 96}%`,
                    animationDelay: `${((index * 17) % 95) / 100}s`,
                    backgroundColor: ["#C99F68", "#62A27B", "#E7BF74", "#87BDA0", "#DF9579", "#A9875C"][index % 6],
                  }}
                />
              ))}
            </div>
            <div className="pos-success-content">
              <div className="pos-success-seal" aria-hidden="true">
                <span className="pos-success-halo" />
                <svg viewBox="0 0 48 48"><path d="m10 25 9 9L38 14" /></svg>
              </div>
              <div className="pos-success-kicker">Settlement complete</div>
              <h2>Payment Successful!</h2>
              <p className="pos-success-message">Payment confirmed. Returning to Orders…</p>
              <div className="pos-success-amount"><small>Amount paid</small><strong>{money(settlementSuccess.amount)}</strong></div>
              <p className="pos-success-bill">Bill <b>{settlementSuccess.billNo}</b><span>·</span>Order <b>{settlementSuccess.reference}</b></p>
              {settlementPrintData && <button className="pos-success-print" type="button" onClick={() => window.print()}>Print settlement receipt</button>}
            </div>
          </section>
        </div>
      )}
      {toast && <div className="pos-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

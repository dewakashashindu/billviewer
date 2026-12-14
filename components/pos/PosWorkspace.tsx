"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import type { MenuLevelNode, PosComboType, PosMenuItem } from "@/lib/menuTypes";
import type { LiveOrder } from "@/lib/orderService";

type ServiceType = "Take Away" | "Dining" | "Pick Up" | "Delivery";
type ModalName = "quantity" | "open-item" | "set-menu" | "tables" | "customer" | "stewards" | "qr-orders" | null;
type PosSection = "registration" | "orders";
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
};

type CustomerDetails = {
  phone: string;
  name: string;
  address: string;
  remarks: string;
  time: string;
  customerRemarks: string;
  behaviour: number;
};

type Steward = {
  id: string;
  name: string;
  username: string;
  role: string;
  avatar: { background: string; skin: string; hair: string; shirt: string };
};

type PosOrder = {
  id: string;
  reference: string;
  serviceType: ServiceType;
  time: string;
  steward: Steward;
  lines: CartLine[];
  total: number;
  items: number;
  status: OrderStatus;
  tableContext: string;
  customer: CustomerDetails;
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

const STEWARDS: Steward[] = [
  { id: "ST-104", name: "Nimal Perera", username: "nimal.perera", role: "Cashier · Front Counter", avatar: { background: "#E7D7C6", skin: "#C98D68", hair: "#38271F", shirt: "#456B63" } },
  { id: "ST-118", name: "Kasun Silva", username: "kasun.silva", role: "Steward · Dining Area", avatar: { background: "#D8E6DE", skin: "#B97C5D", hair: "#34271F", shirt: "#596C85" } },
  { id: "ST-126", name: "Amaya Fernando", username: "amaya.fernando", role: "Cashier · Take Away", avatar: { background: "#E8DCE9", skin: "#D49B79", hair: "#30231F", shirt: "#845D76" } },
  { id: "ST-131", name: "Sajith Jayawardena", username: "sajith.j", role: "Steward · Service Team", avatar: { background: "#E3E5D1", skin: "#B97B5A", hair: "#29231E", shirt: "#71804B" } },
  { id: "ST-147", name: "Ishara Wijesinghe", username: "ishara.w", role: "Cashier · Front Counter", avatar: { background: "#F0E0D1", skin: "#D49A78", hair: "#46352D", shirt: "#A86F4A" } },
];
const DEFAULT_STEWARD_ID = STEWARDS[0].id;

const CATEGORY_FILTERS = [
  { value: "All", label: "All Items" },
  { value: "Food", label: "Food" },
  { value: "Beverage", label: "Beverage" },
  { value: "Siga", label: "Siga" },
  { value: "Other", label: "Other" },
] as const;
type CategoryFilter = (typeof CATEGORY_FILTERS)[number]["value"];

const POS_OPTION_ACTIONS = [
  { label: "Merge", icon: "⧉" },
  { label: "Split", icon: "⫮" },
  { label: "Table Transfer", icon: "⇄" },
  { label: "Steward Transfer", icon: "♙" },
  { label: "Void Items/Bill", icon: "⌫" },
  { label: "Reprint", icon: "▤" },
  { label: "Sign Off Slip", icon: "✓" },
  { label: "Performance Report", icon: "▥" },
  { label: "Cash IN/OUT", icon: "¤" },
  { label: "Table Configuration", icon: "▦" },
  { label: "Printer Registration", icon: "▧" },
  { label: "Advance Payment", icon: "▣" },
  { label: "Change Order Mode", icon: "⇆" },
  { label: "Clear Driver Printing", icon: "⊘" },
  { label: "PDR Reservation", icon: "▣" },
] as const;

type MenuCategoryBucket = Exclude<CategoryFilter, "All">;

const getCategoryBucket = (category: string): MenuCategoryBucket => {
  const value = category.trim().toLocaleUpperCase().replace(/[^A-Z0-9]/g, "");
  if (["F", "FOOD", "FOODS"].includes(value)) return "Food";
  if (["B", "BEVERAGE", "BEVERAGES", "DRINK", "DRINKS"].includes(value)) return "Beverage";
  if (["S", "SIGA"].includes(value)) return "Siga";
  return "Other";
};

const getCategoryLabel = (category: CategoryFilter) =>
  CATEGORY_FILTERS.find((filter) => filter.value === category)?.label ?? "All Items";

const TABLE_AREAS = [
  { name: "In House", count: 12, occupied: [2, 5, 9] },
  { name: "Outside", count: 8, occupied: [4] },
  { name: "Outside 2", count: 6, occupied: [1, 6] },
] as const;

const SAMPLE_HISTORY = [
  { invoice: "INV-1042", amount: 6450, date: "02 Dec 2026", visits: 4 },
  { invoice: "INV-0988", amount: 2550, date: "20 Nov 2026", visits: 3 },
];

const money = (value: number) =>
  `Rs. ${Number(value || 0).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const cartLineName = (line: CartLine) =>
  line.openItm === "Y" ? line.openItemDes || line.product.name : line.product.name;

const cartLineAmount = (line: CartLine) =>
  line.unitPrice * line.qty + (line.comboSelections ?? []).reduce((sum, selection) => sum + selection.price, 0);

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

function StewardAvatar({ person }: { person: Steward }) {
  return (
    <span className="pos-person-avatar" aria-hidden="true">
      <svg viewBox="0 0 80 80" focusable="false">
        <rect width="80" height="80" rx="40" fill={person.avatar.background} />
        <path d="M12 80c2-18 13-29 28-29s26 11 28 29" fill={person.avatar.shirt} />
        <circle cx="40" cy="33" r="15" fill={person.avatar.skin} />
        <path d="M22 32c0-16 8-25 19-25 12 0 19 10 19 24-3-4-6-6-10-8-7 7-17 10-28 9z" fill={person.avatar.hair} />
        <path d="M25 29c1-14 8-22 17-22 9 0 16 6 18 18-7-1-13-5-16-10-4 8-10 12-19 14z" fill={person.avatar.hair} />
        <path d="M34 35h.7M46 35h.7" stroke="#4A3328" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M36 42c2 2 6 2 8 0" fill="none" stroke="#8A5142" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function ModalFrame({
  title,
  description,
  onClose,
  className = "",
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className="pos-modal-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        className={`pos-modal ${className}`}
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

export default function PosWorkspace() {
  const [category, setCategory] = useState<CategoryFilter>("All");
  const [search, setSearch] = useState("");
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
  const [openItemNameDraft, setOpenItemNameDraft] = useState("");
  const [openItemPriceDraft, setOpenItemPriceDraft] = useState("");
  const [comboTypes, setComboTypes] = useState<PosComboType[]>([]);
  const [comboTypesLoaded, setComboTypesLoaded] = useState(false);
  const [comboTypesError, setComboTypesError] = useState("");
  const [remarkSuggestions, setRemarkSuggestions] = useState<{ openItem: string[]; combo: string[] }>({ openItem: [], combo: [] });
  const [remarkSuggestionsLoading, setRemarkSuggestionsLoading] = useState(true);
  const [remarkSuggestionsError, setRemarkSuggestionsError] = useState("");
  const [comboSelectionDraft, setComboSelectionDraft] = useState<Record<string, string>>({});
  const [comboRmksDraft, setComboRmksDraft] = useState<Record<number, string>>({});
  const [panelsReversed, setPanelsReversed] = useState(false);
  const [serviceType, setServiceType] = useState<ServiceType>("Take Away");
  const [areaName, setAreaName] = useState<string>(TABLE_AREAS[0].name);
  const [selectedTable, setSelectedTable] = useState("");
  const [steward, setSteward] = useState(DEFAULT_STEWARD_ID);
  const [stewardSearch, setStewardSearch] = useState("");
  const [customer, setCustomer] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [customerDraft, setCustomerDraft] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [takeawaySequence, setTakeawaySequence] = useState(23);
  const [orderIdSequence, setOrderIdSequence] = useState(1);
  const [orderStatus, setOrderStatus] = useState("New");
  const [activeSection, setActiveSection] = useState<PosSection>("registration");
  const [orderServiceFilter, setOrderServiceFilter] = useState<ServiceType>("Dining");
  const [ordersSearch, setOrdersSearch] = useState("");
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingReference, setEditingReference] = useState("");
  const [modal, setModal] = useState<ModalName>(null);
  const [toast, setToast] = useState("");
  const [orderPanelOpen, setOrderPanelOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const optionsCloseRef = useRef<HTMLButtonElement | null>(null);
  const toastTimer = useRef<number | null>(null);
  const qrRequestSequence = useRef(0);
  const cartLineSequence = useRef(0);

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
          suggestions?: { openItem?: unknown; combo?: unknown };
        } | null;
        if (!response.ok || payload?.ok !== true || !Array.isArray(payload.suggestions?.openItem) || !Array.isArray(payload.suggestions?.combo)) {
          throw new Error("Unable to load remark suggestions.");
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
  const categoryItems = useMemo(() => menuItems.filter((item) =>
    activeCategory === "All" || getCategoryBucket(item.category) === activeCategory,
  ), [menuItems, activeCategory]);
  const searchTerm = search.trim().toLocaleLowerCase();
  const pathItems = useMemo(() => {
    const inSelectedLevels = categoryItems.filter((item) =>
      selectedLevels.every((selected) => item.levels.some((level) => level.level === selected.level && level.id === selected.id)),
    );
    if (!searchTerm) return inSelectedLevels;
    return inSelectedLevels.filter((item) => `${item.name} ${item.description}`.toLocaleLowerCase().includes(searchTerm));
  }, [categoryItems, searchTerm, selectedLevels]);
  const availableLevelNumbers = useMemo(() => {
    const numbers = new Set(pathItems.flatMap((item) => item.levels.map((level) => level.level)));
    return Array.from(numbers).sort((left, right) => left - right);
  }, [pathItems]);
  const activeLevelNumber = availableLevelNumbers.includes(selectedLevelNumber)
    ? selectedLevelNumber
    : availableLevelNumbers[0] ?? selectedLevelNumber;
  const levelOptions = useMemo(() => {
    const groups = new Map<string, MenuLevelNode>();
    for (const item of pathItems) {
      const level = item.levels.find((entry) => entry.level === activeLevelNumber);
      if (!level) continue;
      const alreadySelected = selectedLevels.some((selected) => selected.level === level.level && selected.id === level.id);
      const key = `${level.level}:${level.id}`;
      if (!alreadySelected && !groups.has(key)) groups.set(key, level);
    }
    return Array.from(groups.values());
  }, [activeLevelNumber, pathItems, selectedLevels]);
  const currentViewDepth = Math.max(
    activeLevelNumber - 1,
    selectedLevels[selectedLevels.length - 1]?.level ?? 0,
  );
  const visibleProducts = useMemo(() => {
    if (levelOptions.length) return [];
    return pathItems.filter((item) => !item.levels.some((level) => level.level > currentViewDepth));
  }, [currentViewDepth, levelOptions.length, pathItems]);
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
  const totalItems = useMemo(() => cart.reduce((sum, line) => sum + line.qty, 0), [cart]);
  const orderTotal = useMemo(() => cart.reduce((sum, line) => sum + cartLineAmount(line), 0), [cart]);
  const historyDigits = customerDraft.phone.replace(/\D/g, "");
  const historyMatchesSample = historyDigits.length >= 9 && historyDigits.endsWith("1234567");
  const historyTotal = historyMatchesSample
    ? SAMPLE_HISTORY.reduce((sum, row) => sum + row.amount, 0)
    : 0;
  const currentArea = TABLE_AREAS.find((area) => area.name === areaName) ?? TABLE_AREAS[0];
  const currentSteward = STEWARDS.find((person) => person.id === steward) ?? STEWARDS[0];
  const stewardSearchTerm = stewardSearch.trim().toLocaleLowerCase();
  const filteredStewards = useMemo(() => STEWARDS.filter((person) =>
    `${person.name} ${person.id} ${person.username} ${person.role}`.toLocaleLowerCase().includes(stewardSearchTerm),
  ), [stewardSearchTerm]);
  const orderSearchTerm = ordersSearch.trim().toLocaleLowerCase();
  const visibleOrders = useMemo(() => orders.filter((order) => {
    if (order.serviceType !== orderServiceFilter) return false;
    const searchable = `${order.reference} ${order.serviceType} ${order.steward.name} ${order.steward.username} ${order.status} ${order.lines.map(cartLineName).join(" ")}`;
    return searchable.toLocaleLowerCase().includes(orderSearchTerm);
  }), [orders, orderServiceFilter, orderSearchTerm]);
  const orderCounts = useMemo<Record<ServiceType, number>>(() => ({
    "Take Away": orders.filter((order) => order.serviceType === "Take Away").length,
    Dining: orders.filter((order) => order.serviceType === "Dining").length,
    "Pick Up": orders.filter((order) => order.serviceType === "Pick Up").length,
    Delivery: orders.filter((order) => order.serviceType === "Delivery").length,
  }), [orders]);
  const qrIndicatorStatus = qrOrdersLoading && qrOrders.length === 0
    ? "Checking…"
    : qrOrdersError && qrOrders.length === 0
      ? "Unavailable"
      : `${qrOrders.length} waiting`;
  const takeawayReference = `TA${String(takeawaySequence).padStart(5, "0")}`;
  const currentReference = editingOrderId && editingReference
    ? editingReference
    : serviceType === "Dining"
      ? selectedTable.split(" · ")[0] || "Select table"
      : serviceType === "Take Away"
        ? takeawayReference
        : customer.name || customerDraft.name || "Enter customer details";

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2500);
  };

  useEffect(() => {
    if (!modal && !optionsOpen) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (optionsOpen) setOptionsOpen(false);
      else setModal(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [modal, optionsOpen]);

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
    setModal(null);
    notify(`${person.name} selected as steward.`);
  };

  const openQuantity = (product: Product) => {
    setSelectedProduct(product);
    setQuantity("1");
    setItemRemark("");
    setModal("quantity");
  };

  const openOpenItemEditor = (product: Product) => {
    setSelectedProduct(product);
    setQuantity("1");
    setItemRemark("");
    setOpenItemNameDraft(product.name);
    setOpenItemPriceDraft(String(product.price));
    setModal("open-item");
  };

  const openSetMenuEditor = (product: Product) => {
    setSelectedProduct(product);
    setQuantity("1");
    setComboSelectionDraft({});
    setComboRmksDraft({});
    setModal("set-menu");
  };

  const addProduct = (product: Product, qty: number, remark = "", options: CartLineOptions = {}) => {
    const cleanRemark = remark.trim();
    const isSpecialLine = options.openItm === "Y" || options.isSetMenu === true;
    const unitPrice = Number.isFinite(options.unitPrice) ? Number(options.unitPrice) : product.price;
    const lineId = isSpecialLine
      ? `${product.id}::${options.openItm === "Y" ? "open-item" : "set-menu"}::${++cartLineSequence.current}`
      : `${product.id}::${cleanRemark.toLocaleLowerCase() || "no-remark"}`;
    const newLine: CartLine = {
      id: lineId,
      product,
      qty,
      unitPrice,
      remark: cleanRemark,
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
    setOrderStatus("New");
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
    addProduct(selectedProduct, qty, itemRemark);
    setModal(null);
    setSelectedProduct(null);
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
    addProduct(selectedProduct, qty, itemRemark, { unitPrice: price, openItm: "Y", openItemDes: name });
    setModal(null);
    setSelectedProduct(null);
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
    addProduct(selectedProduct, qty, "", {
      unitPrice: selectedProduct.price,
      isSetMenu: true,
      comboSelections: setMenuDraftSelections,
      comboRmks,
    });
    setModal(null);
    setSelectedProduct(null);
    setComboSelectionDraft({});
    setComboRmksDraft({});
    notify(`Set menu added · ${qty} plate${qty === 1 ? "" : "s"} · ${money(setMenuDraftTotal)}.`);
  };

  const chooseServiceType = (type: ServiceType) => {
    setServiceType(type);
    setOrderStatus("New");
    if (type === "Dining") {
      setAreaName(TABLE_AREAS[0].name);
      setModal("tables");
    } else if (type === "Pick Up" || type === "Delivery") {
      setSelectedTable("");
      setCustomerDraft({ ...customer });
    } else {
      setSelectedTable("");
    }
  };

  const openCurrentContext = () => {
    if (serviceType === "Dining") {
      setModal("tables");
    } else if (serviceType === "Pick Up" || serviceType === "Delivery") {
      setCustomerDraft({ ...customer });
      setModal("customer");
    } else {
      notify("This order is set to Take Away.");
    }
  };

  const saveCustomer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const digits = customerDraft.phone.replace(/\D/g, "");
    if (digits.length < 9) {
      notify("Enter a valid contact number.");
      return;
    }
    if (serviceType === "Delivery" && !customerDraft.address.trim()) {
      notify("Enter a delivery address.");
      return;
    }
    setCustomer({
      ...customerDraft,
      phone: customerDraft.phone.trim(),
      name: customerDraft.name.trim() || "Customer",
      address: customerDraft.address.trim(),
    });
    setModal(null);
    notify("Customer details added to the order.");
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
    setOrderStatus("New");
  };

  const removeLine = (lineId: string) => {
    setCart((current) => current.filter((line) => line.id !== lineId));
    setSelectedLineId((current) => current === lineId ? null : current);
    setOrderStatus("New");
  };

  const resetOrder = (showMessage = true) => {
    setCart([]);
    setAddedQrOrderKeys(new Set());
    setSelectedLineId(null);
    setServiceType("Take Away");
    setSelectedTable("");
    setCustomer(EMPTY_CUSTOMER);
    setCustomerDraft(EMPTY_CUSTOMER);
    setSteward(DEFAULT_STEWARD_ID);
    setEditingOrderId(null);
    setEditingReference("");
    setOrderStatus("New");
    setOrderPanelOpen(false);
    setItemRemark("");
    if (showMessage) notify("A new order is ready.");
  };

  const clearAndReturnToStart = () => {
    resetOrder(false);
    setActiveSection("registration");
    setCategory("All");
    setSearch("");
    setSelectedLevels([]);
    setSelectedLevelNumber(1);
    setSelectedProduct(null);
    setModal(null);
    notify("Current order cleared. POS is back at the start.");
  };

  const registerOrder = () => {
    if (!cart.length) {
      notify("Add menu items before adding this registration to Orders.");
      return;
    }
    if (serviceType === "Dining" && !selectedTable) {
      setModal("tables");
      notify("Select a table before saving this order.");
      return;
    }
    if ((serviceType === "Pick Up" || serviceType === "Delivery") && (!customer.phone || (serviceType === "Delivery" && !customer.address))) {
      setCustomerDraft({ ...customer });
      setModal("customer");
      notify("Add the customer details before saving this order.");
      return;
    }

    const now = new Date().toLocaleTimeString("en-LK", { hour: "2-digit", minute: "2-digit" });
    const savedOrder: PosOrder = {
      id: editingOrderId ?? `pos-${orderIdSequence}`,
      reference: currentReference,
      serviceType,
      time: now,
      steward: currentSteward,
      lines: cart.map((line) => ({ ...line })),
      total: orderTotal,
      items: totalItems,
      status: "Preparing",
      tableContext: serviceType === "Dining" ? selectedTable : "",
      customer: { ...customer },
    };

    if (editingOrderId) {
      setOrders((current) => current.map((order) => order.id === editingOrderId ? savedOrder : order));
      notify(`${currentReference} updated in Orders.`);
    } else {
      setOrders((current) => [savedOrder, ...current]);
      setOrderIdSequence((current) => current + 1);
      if (serviceType === "Take Away") setTakeawaySequence((current) => current + 1);
      notify(`${currentReference} added to Orders.`);
    }

    setOrderServiceFilter(serviceType);
    setOrdersSearch("");
    setEditingOrderId(null);
    setEditingReference("");
    setCart([]);
    setAddedQrOrderKeys(new Set());
    setSelectedLineId(null);
    setOrderStatus("New");
    setActiveSection("orders");
    setOrderPanelOpen(false);
    setModal(null);
  };

  const addMoreToOrder = (order: PosOrder) => {
    setEditingOrderId(order.id);
    setEditingReference(order.reference);
    setServiceType(order.serviceType);
    setSelectedTable(order.tableContext || (order.serviceType === "Dining" ? order.reference : ""));
    if (order.tableContext) {
      const area = order.tableContext.split(" · ")[1];
      if (area && TABLE_AREAS.some((entry) => entry.name === area)) setAreaName(area);
    }
    setCustomer({ ...order.customer });
    setCustomerDraft({ ...order.customer });
    setSteward(order.steward.id);
    setAddedQrOrderKeys(new Set());
    setCart(order.lines.map((line) => ({ ...line })));
    setSelectedLineId(order.lines[0]?.id ?? null);
    setOrderStatus("New");
    setActiveSection("registration");
    setOrderPanelOpen(false);
    setModal(null);
    notify(`Add more items to ${order.reference}.`);
  };

  const startNewRegistration = () => {
    resetOrder(false);
    setActiveSection("registration");
    setModal(null);
    notify("Start a new order registration.");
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
        category: matched?.category ?? "O",
        levels: matched?.levels ?? [],
        description: matched?.description ?? "",
        available: matched?.available ?? true,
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
        !line.openItm && !line.isSetMenu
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

      const baseId = `${addition.product.id}::${normalizedRemark || "no-remark"}`;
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
    setSelectedLineId(firstAddedId || null);
    setOrderStatus("New");
    setAddedQrOrderKeys((current) => new Set(current).add(qrOrderKey(order)));
    setModal(null);
    setActiveSection("registration");
    setOrderPanelOpen(true);
    notify(`${additions.length} item line${additions.length === 1 ? "" : "s"} from ${order.invoiceNo} added. Existing cart items were kept.`);
  };

  const sendKitchenTicket = () => {
    if (!cart.length) {
      notify("Add menu items before sending KOT / BOT.");
      return;
    }
    if (serviceType === "Dining" && !selectedTable) {
      setModal("tables");
      notify("Select a table before sending KOT / BOT.");
      return;
    }
    if ((serviceType === "Pick Up" || serviceType === "Delivery") && !customer.phone) {
      setCustomerDraft({ ...customer });
      setModal("customer");
      notify("Add customer details before sending KOT / BOT.");
      return;
    }
    setOrderStatus("Sent · KOT-218");
    notify("KOT / BOT marked as sent.");
  };

  const handleNumpad = (key: string) => {
    setQuantity((current) => {
      if (key === "Clear") return "0";
      if (key === "⌫") return current.length > 1 ? current.slice(0, -1) : "0";
      if (current.length >= 3) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  };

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
  const currentRegistrationLabel = editingOrderId ? "Add More to Order" : "Registration";

  const returnToMenuRoot = () => {
    setCategory("All");
    setSearch("");
    setSelectedLevels([]);
    setSelectedLevelNumber(1);
    notify("Returned to the menu root. The current order is unchanged.");
  };

  const addBack = () => {
    if (search) {
      setSearch("");
      return;
    }
    if (selectedLevels.length) {
      const lastSelectedLevel = selectedLevels[selectedLevels.length - 1];
      setSelectedLevels((current) => current.slice(0, -1));
      setSelectedLevelNumber(lastSelectedLevel.level);
      return;
    }
    if (activeLevelNumber > 1) {
      const previousLevels = availableLevelNumbers.filter((levelNumber) => levelNumber < activeLevelNumber);
      setSelectedLevelNumber(previousLevels[previousLevels.length - 1] ?? availableLevelNumbers[0] ?? 1);
      return;
    }
    if (activeCategory !== "All") {
      setCategory("All");
      setSelectedLevelNumber(1);
      return;
    }
    notify("You are already at the main menu.");
  };

  return (
    <div className="pos-page">
      <header className="pos-page-heading">
        <div>
          <div className="pos-eyebrow">MILA MIRISSA · COUNTER</div>
          <h1>Point of Sale</h1>
          <p>Register new orders or review orders entered from this POS screen.</p>
        </div>
        <div className="pos-heading-actions">
          <button className="pos-swap-button" type="button" onClick={() => setPanelsReversed((value) => !value)} aria-label="Swap menu and current order positions" title="Swap menu and current order positions">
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
        </div>
      </header>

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

      {activeSection === "registration" ? (
      <section className="pos-registration-view" id="pos-registration-panel" role="tabpanel" aria-labelledby="pos-registration-tab">
      <div className={`pos-workspace ${panelsReversed ? "is-reversed" : ""}`}>
        <section className="pos-menu-panel" aria-label="Menu items">
          <div className="pos-menu-top">
            <div className="pos-menu-title-row">
              <div>
                <div className="pos-menu-title">Menu Items</div>
                <div className="pos-menu-hint">Tap the item for Ask for Price or Set Menu setup; + opens a quick add that skips those editors.</div>
              </div>
              <span className="pos-menu-count">{pathItems.length} items</span>
            </div>
            <div className="pos-filter-split" aria-label="Menu filters">
              <section className="pos-filter-half pos-level-filter-half" aria-label="Levels">
                <div className="pos-filter-heading">
                  <span>LEVELS</span>
                </div>
                <div className="pos-level-tabs" role="tablist" aria-label="Levels with menu data in this view">
                  {availableLevelNumbers.length ? availableLevelNumbers.map((levelNumber) => (
                    <button
                      key={levelNumber}
                      className={`pos-level-tab ${activeLevelNumber === levelNumber ? "is-active" : ""}`}
                      type="button"
                      role="tab"
                      aria-selected={activeLevelNumber === levelNumber}
                      onClick={() => {
                        setSelectedLevels((current) => current.filter((level) => level.level < levelNumber));
                        setSelectedLevelNumber(levelNumber);
                        setSearch("");
                      }}
                    >
                      Level {levelNumber}
                    </button>
                  )) : (
                    <span className="pos-level-empty">No levels in this view</span>
                  )}
                </div>
              </section>
              <section className="pos-filter-half pos-category-filter-half" aria-label="Categories">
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
              </section>
            </div>
            <div className="pos-menu-tools">
              <label className="pos-search-wrap">
                <Icon name="search" size={17} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => { setSearch(event.target.value); setSelectedLevels([]); }}
                  placeholder="Search menu…"
                  aria-label="Search menu items"
                />
              </label>
            </div>
          </div>

          <div className="pos-subcategory-row" aria-label="Menu location">
            <strong>{activeCategoryLabel}</strong>
            {selectedLevels.map((level, index) => (
              <span className="pos-breadcrumb-part" key={`${level.level}-${level.id}`}>
                <span className="pos-subcategory-chevron" aria-hidden="true">›</span>
                <button type="button" className="pos-breadcrumb" onClick={() => { setSelectedLevels((current) => current.slice(0, index + 1)); setSelectedLevelNumber(level.level + 1); }}>{level.name}</button>
              </span>
            ))}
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
              visibleProducts.map((product, index) => (
                <div key={`${product.id}-${product.category}-${product.levels.map((level) => `${level.level}:${level.id}`).join("/")}-${index}`} className="pos-product-tile">
                  <button
                    type="button"
                    className="pos-product-main"
                    onClick={() => handleProductTap(product)}
                    aria-label={`${product.askForPrice ? "Open Ask for Price editor for" : product.setMenu ? "Open Set Menu editor for" : "Add one"} ${product.name}, ${product.askForPrice ? "ask for price" : money(product.price)}`}
                  >
                    {product.imageUrl ? <Image className="pos-menu-item-image" src={product.imageUrl} alt="" width={28} height={28} unoptimized /> : <span className="pos-food-icon"><Icon name="plate" size={17} /></span>}
                    <span className="pos-product-name">{product.name}</span>
                    <span className="pos-product-price">{product.askForPrice ? "Ask for price" : money(product.price)}</span>
                  </button>
                  <button
                    type="button"
                    className="pos-product-plus"
                    onClick={() => openQuantity(product)}
                    aria-label={`Quick-add ${product.name}; set quantity and remark, skipping item editors`}
                    title="Quick-add route: set quantity and item remark; skips Ask for Price and Set Menu editors"
                  ><Icon name="plus" size={15} /></button>
                </div>
              ))
            ) : (
              <div className="pos-empty-menu">
                {searchTerm ? "No items match your search." : "No items are available at this level."}
              </div>
            )}
          </div>

          <footer className="pos-menu-footer">
            <div className="pos-footer-main-actions">
              <button className="pos-footer-button pos-footer-back" type="button" onClick={addBack}>
                <Icon name="arrow" size={15} /> Back
              </button>
              <button className="pos-footer-button pos-footer-home" type="button" onClick={returnToMenuRoot} title="Return to the menu root without changing the current order">
                <Icon name="home" size={14} /> Home
              </button>
              <button className="pos-footer-button pos-footer-clear" type="button" onClick={clearAndReturnToStart}>
                <Icon name="trash" size={14} /> Clear
              </button>
            </div>
            <span className="pos-footer-spacer" aria-hidden="true" />
            <div className="pos-footer-quick-actions" role="group" aria-label="Additional menu buttons">
              <button className="pos-footer-button pos-footer-quick" type="button" disabled aria-disabled="true" title="Not available yet">Fast Moving Items</button>
              <button
                className="pos-footer-button pos-footer-quick pos-options-mobile-trigger"
                type="button"
                onClick={(event) => { optionsTriggerRef.current = event.currentTarget; setOptionsOpen(true); }}
                aria-controls="pos-options-drawer"
                aria-expanded={optionsOpen}
                aria-haspopup="dialog"
              >Options</button>
            </div>
            <button className="pos-footer-button pos-footer-pay" type="button" disabled aria-disabled="true" aria-label="Pay" title="Payment is not wired yet">
              Pay
            </button>
          </footer>
        </section>

        <aside className={`pos-order-panel ${orderPanelOpen ? "is-open" : ""}`} aria-label="Current order">
          <header className="pos-order-header">
            <div>
              <div className="pos-order-title">Current Order</div>
              <div className="pos-order-number">{currentRegistrationLabel}</div>
            </div>
            <div className="pos-order-header-right">
              <span className={`pos-order-status ${orderStatus !== "New" ? "is-sent" : ""}`}>{orderStatus}</span>
              <button className="pos-icon-button pos-order-close" type="button" onClick={() => setOrderPanelOpen(false)} aria-label="Close current order">
                <Icon name="close" size={16} />
              </button>
            </div>
          </header>

          <div className="pos-order-scroll">
            <div className="pos-meta-grid">
              <div className="pos-steward-field">
                <span className="pos-steward-field-label">Steward Name</span>
                <button className="pos-steward-trigger" type="button" onClick={openStewardPicker} aria-haspopup="dialog" aria-controls="pos-modal-title">
                  <StewardAvatar person={currentSteward} />
                  <span className="pos-steward-trigger-copy"><strong>{currentSteward.name}</strong><small>ID: {currentSteward.id} · Username: {currentSteward.username}</small></span>
                  <span className="pos-steward-chevron" aria-hidden="true">⌄</span>
                </button>
              </div>
            </div>

            <div className="pos-context-row">
              <span>{contextCaption}</span>
              <button type="button" onClick={openCurrentContext}>
                {currentContext}<span aria-hidden="true">›</span>
              </button>
            </div>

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
                <thead><tr><th>Item Name</th><th>Qty</th><th>Amount</th><th><span className="pos-sr-only">Remove</span></th></tr></thead>
                <tbody>
                  {cart.length === 0 ? (
                    <tr><td colSpan={4}><div className="pos-empty-cart">No items yet.<br />Tap a menu item to add it.</div></td></tr>
                  ) : cart.map((line) => (
                    <tr key={line.id} className={selectedLineId === line.id ? "is-selected" : ""}>
                      <td className="pos-cart-item"><button type="button" onClick={() => setSelectedLineId(line.id)}>
                        <strong>{cartLineName(line)}</strong>
                        <small>{line.isSetMenu ? `Set Menu · ${money(line.unitPrice)} per plate` : `${money(line.unitPrice)} each`}</small>
                        {line.openItm === "Y" && <small className="pos-cart-item-flag">Open Item</small>}
                        {line.remark && <em>{line.remark}</em>}
                        {line.comboSelections?.map((selection, index) => <small className="pos-cart-combo-detail" key={`${selection.plate}-${selection.comboTypeCode}-${selection.itemId}-${index}`}>Plate {selection.plate} · {selection.comboTypeName}: {selection.itemName} (+{money(selection.price)})</small>)}
                        {line.comboRmks?.map((entry) => <em className="pos-cart-combo-remark" key={`plate-note-${entry.plate}`}>Plate {entry.plate} note: {entry.remark}</em>)}
                      </button></td>
                      <td>
                        <div className="pos-qty-control">
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, -1); }} aria-label={`Remove one ${cartLineName(line)}`}>−</button>
                          <span>{line.qty}</span>
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, 1); }} aria-label={`Add one ${cartLineName(line)}`}>+</button>
                        </div>
                      </td>
                      <td className="pos-cart-amount">{money(cartLineAmount(line))}</td>
                      <td><button className="pos-remove-line" type="button" onClick={() => removeLine(line.id)} aria-label={`Remove ${cartLineName(line)}`}><Icon name="trash" size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pos-order-summary">
              <div className="pos-count-row"><span>Items</span><strong>{totalItems}</strong></div>
              <div className="pos-total-row"><span>Net Total</span><strong>{money(orderTotal)}</strong></div>
            </div>
          </div>

          <footer className="pos-order-actions">
            <button className="pos-order-register" type="button" onClick={registerOrder} disabled={!cart.length}>{editingOrderId ? "Update Order" : "Add to Orders"}</button>
            <button className="pos-order-kot" type="button" onClick={sendKitchenTicket} disabled={!cart.length}>KOT / BOT</button>
            <button className="pos-order-new" type="button" onClick={() => resetOrder()} disabled={!cart.length}>New Order</button>
          </footer>
        </aside>

        <div className="pos-options-edge-rail">
          <button
            className={`pos-options-edge-trigger ${optionsOpen ? "is-launching" : ""}`}
            type="button"
            onClick={(event) => { optionsTriggerRef.current = event.currentTarget; setOptionsOpen(true); }}
            aria-label="Open POS Options"
            aria-controls="pos-options-drawer"
            aria-expanded={optionsOpen}
            aria-haspopup="dialog"
            title="Options"
          >
            <span className="pos-options-edge-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h10M4 17h16" /><circle cx="17" cy="12" r="2" /></svg>
            </span>
            <span className="pos-options-edge-label" aria-hidden="true">OPTIONS</span>
          </button>
        </div>
      </div>

      <button className="pos-mobile-orderbar" type="button" onClick={() => setOrderPanelOpen((open) => !open)} aria-expanded={orderPanelOpen}>
        <span><Icon name="cart" size={17} /> View order · {totalItems} item{totalItems === 1 ? "" : "s"}</span>
        <strong>{money(orderTotal)}</strong>
      </button>
      </section>
      ) : (
      <section className="pos-orders-view" id="pos-orders-panel" role="tabpanel" aria-labelledby="pos-orders-tab">
        <header className="pos-orders-header">
          <div>
            <div className="pos-orders-eyebrow">ORDERS</div>
            <h2>Orders</h2>
            <p>Orders entered from Registration · choose a service below.</p>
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
              onClick={() => setOrderServiceFilter(service)}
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
          {visibleOrders.map((order) => (
            <article className="pos-order-card" key={order.id}>
              <div className="pos-order-card-top">
                <div className="pos-order-reference">
                  <span className="pos-order-reference-icon"><Icon name={order.serviceType === "Dining" ? "table" : "cart"} size={18} /></span>
                  <span className="pos-order-reference-text"><strong>{order.reference}</strong><small>{order.serviceType} · {order.time}</small></span>
                </div>
                <span className={`pos-order-card-status is-${order.status.toLocaleLowerCase()}`}>{order.status}</span>
              </div>
              <div className="pos-order-card-middle">
                <span className="pos-order-steward">
                  <StewardAvatar person={order.steward} />
                  <span><strong>{order.steward.name}</strong><small>{order.steward.username}</small></span>
                </span>
                <span className="pos-order-card-amount"><strong>{money(order.total)}</strong><small>{order.items} items</small></span>
              </div>
              <div className="pos-order-items-preview">
                {order.lines.slice(0, 2).map((line) => (
                  <span className="pos-order-item-chip" key={line.id}>{cartLineName(line)}{line.qty > 1 ? ` ×${line.qty}` : ""}</span>
                ))}
                {order.lines.length > 2 && <span className="pos-order-item-chip is-more">+{order.lines.length - 2} more</span>}
              </div>
              <div className="pos-order-card-bottom">
                <small>Entered today · {order.time}</small>
                <span className="pos-order-card-actions">
                  <button className="pos-order-action is-add-more" type="button" onClick={() => addMoreToOrder(order)}><Icon name="plus" size={13} /> Add More</button>
                  <button className="pos-order-action is-pay" type="button" disabled aria-disabled="true" title="Payment is not wired yet">Pay</button>
                </span>
              </div>
            </article>
          ))}
          {visibleOrders.length === 0 && (
            <div className="pos-orders-empty">
              <span className="pos-orders-empty-icon"><Icon name="cart" size={21} /></span>
              <strong>{ordersSearch.trim() ? "No matching orders" : "No orders in this service yet"}</strong>
              <span>{ordersSearch.trim() ? "Try a different reference, steward or item name." : "Add an order from Registration to see it here."}</span>
            </div>
          )}
        </div>
      </section>
      )}

      {modal === "stewards" && (
        <ModalFrame title="Choose Steward" description="Choose the staff member responsible for this order." className="pos-modal-steward" onClose={() => setModal(null)}>
          <label className="pos-steward-search">
            <Icon name="search" size={16} />
            <input type="search" value={stewardSearch} onChange={(event) => setStewardSearch(event.target.value)} placeholder="Search by name, ID or username…" aria-label="Search stewards" />
          </label>
          <p className="pos-steward-hint">Tap a staff card to select it. The picker closes automatically.</p>
          <div className="pos-steward-grid" role="listbox" aria-label="Available stewards">
            {filteredStewards.map((person) => (
              <button
                key={person.id}
                className={`pos-steward-card ${person.id === currentSteward.id ? "is-selected" : ""}`}
                type="button"
                role="option"
                aria-selected={person.id === currentSteward.id}
                onClick={() => selectSteward(person)}
              >
                <StewardAvatar person={person} />
                <span className="pos-steward-card-copy">
                  <strong>{person.name}</strong>
                  <span><b>ID</b> {person.id} <b>Username</b> {person.username}</span>
                  <small>{person.role}</small>
                </span>
                <span className="pos-steward-radio" aria-hidden="true" />
              </button>
            ))}
            {filteredStewards.length === 0 && <div className="pos-steward-empty">No staff members found.</div>}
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
                const itemCount = order.lines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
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
                        {isAdded ? <><Icon name="check" size={14} /> Added to current order</> : <><Icon name="plus" size={14} /> Add to current order</>}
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
          title="Open Item"
          description="Set the item description, starting price, portions, and remarks before adding it."
          className="pos-modal-open-item"
          onClose={() => setModal(null)}
        >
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
          <label className="pos-field pos-editor-remark">
            <span>Item remarks</span>
            <textarea rows={3} value={itemRemark} onChange={(event) => setItemRemark(event.target.value)} maxLength={500} placeholder="Add a preparation note or special request" />
          </label>
          <div className="pos-remark-suggestions">
            <div className="pos-remark-suggestions-heading"><strong>Remark suggestions</strong><span>Tap to add or remove</span></div>
            {remarkSuggestions.openItem.length ? (
              <div className="pos-remark-suggestion-list">
                {remarkSuggestions.openItem.map((suggestion) => (
                  <button key={suggestion} type="button" className={hasRemarkSuggestion(itemRemark, suggestion) ? "is-selected" : ""} aria-pressed={hasRemarkSuggestion(itemRemark, suggestion)} onClick={() => setItemRemark((current) => toggleRemarkSuggestion(current, suggestion))}>{suggestion}</button>
                ))}
              </div>
            ) : (
              <p className="pos-remark-empty">{remarkSuggestionsLoading ? "Loading suggestions…" : remarkSuggestionsError ? "Suggestions are unavailable; you can still enter a custom remark." : "No enabled Open Item suggestions. Enter a custom remark if needed."}</p>
            )}
          </div>
          <div className="pos-editor-total"><span>Line total</span><strong>{money(openItemDraftTotal)}</strong></div>
          <div className="pos-modal-actions">
            <button className="pos-button" type="button" onClick={() => setModal(null)}>Cancel</button>
            <button className="pos-button pos-button-primary" type="button" onClick={confirmOpenItem}>Add Open Item</button>
          </div>
        </ModalFrame>
      )}

      {modal === "set-menu" && selectedProduct && (
        <ModalFrame
          title="Set Menu"
          description="Choose optional combo items and add a note to each plate."
          className="pos-modal-set-menu"
          onClose={() => setModal(null)}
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
            <button className="pos-button" type="button" onClick={() => setModal(null)}>Cancel</button>
            <button className="pos-button pos-button-primary" type="button" onClick={confirmSetMenu}>Add Set Menu</button>
          </div>
        </ModalFrame>
      )}

      {modal === "quantity" && selectedProduct && (
        <ModalFrame title="Item Quantity" description="Quick add: set portions and remarks; this skips Ask for Price and Set Menu editors." className="pos-modal-narrow" onClose={() => setModal(null)}>
          <div className="pos-qty-product">
            <strong>{selectedProduct.name}</strong><span>Unit price</span><b>{money(selectedProduct.price)}</b>
          </div>
          <div className="pos-qty-display" aria-live="polite">{quantity}</div>
          <label className="pos-field pos-item-remark"><span>Item Remark</span><textarea rows={2} value={itemRemark} onChange={(event) => setItemRemark(event.target.value)} placeholder="e.g. No onions, sauce on the side" maxLength={160} /></label>
          <div className="pos-numpad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((key) => (
              <button key={key} className={key === "Clear" ? "is-clear" : ""} type="button" onClick={() => handleNumpad(key)}>{key}</button>
            ))}
          </div>
          <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={() => setModal(null)}>Cancel</button><button className="pos-button pos-button-primary" type="button" onClick={confirmQuantity}>Add to Order</button></div>
        </ModalFrame>
      )}

      {modal === "tables" && (
        <ModalFrame title="Table Selection" description="Choose an available table for this dining order." onClose={() => setModal(null)}>
          <div className="pos-area-tabs" role="tablist" aria-label="Dining areas">
            {TABLE_AREAS.map((area) => <button key={area.name} className={area.name === areaName ? "is-active" : ""} type="button" role="tab" aria-selected={area.name === areaName} onClick={() => setAreaName(area.name)}>{area.name}</button>)}
          </div>
          <div className="pos-table-grid">
            {Array.from({ length: currentArea.count }, (_, index) => index + 1).map((tableNumber) => {
              const occupied = (currentArea.occupied as readonly number[]).includes(tableNumber);
              const label = `T-${String(tableNumber).padStart(2, "0")}`;
              return <button key={`${areaName}-${tableNumber}`} className={`pos-table-choice ${occupied ? "is-occupied" : ""}`} type="button" disabled={occupied} onClick={() => { setSelectedTable(`${label} · ${areaName}`); setModal(null); notify(`${label} · ${areaName} selected.`); }}><strong>{label}</strong><small>{occupied ? "Occupied" : "Available"}</small></button>;
            })}
          </div>
          <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={() => setModal(null)}>Cancel</button></div>
        </ModalFrame>
      )}

      {modal === "customer" && (
        <ModalFrame title={serviceType === "Pick Up" ? "Pick Up Order" : "Delivery Order"} description="Enter contact details and review previous orders." className="pos-modal-wide" onClose={() => setModal(null)}>
          <form className="pos-customer-form" onSubmit={saveCustomer}>
            <div className="pos-customer-layout">
              <section className="pos-form-card">
                <div className="pos-form-two">
                  <label className="pos-field"><span>Contact Number *</span><input required inputMode="tel" value={customerDraft.phone} onChange={(event) => setCustomerDraft((value) => ({ ...value, phone: event.target.value }))} placeholder="077 123 4567" /></label>
                  <label className="pos-field"><span>Name</span><input value={customerDraft.name} onChange={(event) => setCustomerDraft((value) => ({ ...value, name: event.target.value }))} placeholder="Customer name" /></label>
                </div>
                {serviceType === "Delivery" && <label className="pos-field"><span>Delivery Address *</span><input required value={customerDraft.address} onChange={(event) => setCustomerDraft((value) => ({ ...value, address: event.target.value }))} placeholder="Street, area and landmark" /></label>}
                <label className="pos-field"><span>{serviceType} Remarks</span><textarea rows={2} value={customerDraft.remarks} onChange={(event) => setCustomerDraft((value) => ({ ...value, remarks: event.target.value }))} placeholder="Order notes" /></label>
                <div className="pos-form-two">
                  <label className="pos-field"><span>{serviceType} Time</span><input type="time" value={customerDraft.time} onChange={(event) => setCustomerDraft((value) => ({ ...value, time: event.target.value }))} /></label>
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
            <div className="pos-modal-actions"><button className="pos-button" type="button" onClick={() => setModal(null)}>Cancel</button><button className="pos-button" type="button" onClick={() => { setCustomerDraft(EMPTY_CUSTOMER); }}>Reset</button><button className="pos-button pos-button-primary" type="submit">Confirm</button></div>
          </form>
        </ModalFrame>
      )}

      <div
        className={`pos-options-backdrop ${optionsOpen ? "is-open" : ""}`}
        aria-hidden="true"
        onClick={() => setOptionsOpen(false)}
      />
      <aside
        id="pos-options-drawer"
        className={`pos-options-drawer ${optionsOpen ? "is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pos-options-title"
        aria-hidden={!optionsOpen}
      >
        <header className="pos-options-head">
          <div>
            <div className="pos-options-eyebrow">MILA MIRISSA · POS CONTROLS</div>
            <h2 id="pos-options-title">Options</h2>
            <p>Order tools and terminal controls</p>
          </div>
          <button
            ref={optionsCloseRef}
            className="pos-options-close"
            type="button"
            onClick={() => setOptionsOpen(false)}
            aria-label="Close options"
          ><Icon name="close" size={15} /></button>
        </header>
        <div className="pos-options-content">
          <div className="pos-options-content-title"><span>Controls</span><span>15 actions</span></div>
          <div className="pos-options-action-grid">
            {POS_OPTION_ACTIONS.map((action) => (
              <button
                className="pos-options-action"
                key={action.label}
                type="button"
                onClick={() => notify(`${action.label} is not connected yet.`)}
                title={`${action.label} is not connected yet`}
              >
                <span className="pos-options-action-icon" aria-hidden="true">{action.icon}</span>
                <span className="pos-options-action-label">{action.label}</span>
                <span className="pos-options-action-arrow" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        </div>
        <footer className="pos-options-footer">
          <span>Mila Mirissa · Point of Sale</span>
          <button type="button" onClick={() => setOptionsOpen(false)}><span aria-hidden="true">×</span> Cancel</button>
        </footer>
      </aside>

      {toast && <div className="pos-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

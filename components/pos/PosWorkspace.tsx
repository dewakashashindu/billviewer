"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import type { MenuLevelNode, PosMenuItem } from "@/lib/menuTypes";

type ServiceType = "Take Away" | "Dining" | "Pick Up" | "Delivery";
type ModalName = "quantity" | "tables" | "customer" | null;
type Product = PosMenuItem;

type CartLine = {
  id: string;
  product: Product;
  qty: number;
  remark: string;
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

const EMPTY_CUSTOMER: CustomerDetails = {
  phone: "",
  name: "",
  address: "",
  remarks: "",
  time: "",
  customerRemarks: "",
  behaviour: 0,
};

const MENU_CATEGORY_LABELS: Record<string, string> = {
  B: "Foods",
  F: "Beverage",
  O: "Other",
  S: "Siga",
};

const getCategoryLabel = (category: string) =>
  MENU_CATEGORY_LABELS[category.trim().toLocaleUpperCase()] ?? category;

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

function Icon({
  name,
  size = 18,
}: {
  name: "plate" | "search" | "plus" | "minus" | "trash" | "close" | "cart" | "arrow" | "table" | "refresh" | "check" | "clock";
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
  };

  return <svg {...common}>{paths[name]}</svg>;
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
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [selectedLevels, setSelectedLevels] = useState<MenuLevelNode[]>([]);
  const [menuItems, setMenuItems] = useState<Product[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState(false);
  const [menuReload, setMenuReload] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [itemRemark, setItemRemark] = useState("");
  const [showQrDetails, setShowQrDetails] = useState(false);
  const [panelsReversed, setPanelsReversed] = useState(false);
  const [serviceType, setServiceType] = useState<ServiceType>("Take Away");
  const [areaName, setAreaName] = useState<string>(TABLE_AREAS[0].name);
  const [selectedTable, setSelectedTable] = useState("");
  const [steward, setSteward] = useState("");
  const [customer, setCustomer] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [customerDraft, setCustomerDraft] = useState<CustomerDetails>(EMPTY_CUSTOMER);
  const [invoiceNumber, setInvoiceNumber] = useState(1048);
  const [orderStatus, setOrderStatus] = useState("New");
  const [modal, setModal] = useState<ModalName>(null);
  const [toast, setToast] = useState("");
  const [orderPanelOpen, setOrderPanelOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);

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

  const categories = useMemo(() => Array.from(new Set(menuItems.map((item) => item.category).filter(Boolean))), [menuItems]);
  const activeCategory = categories.includes(category) ? category : categories[0] ?? "";
  const categoryItems = useMemo(() => menuItems.filter((item) => item.category === activeCategory), [menuItems, activeCategory]);
  const searchTerm = search.trim().toLocaleLowerCase();
  const pathItems = useMemo(() => {
    const base = searchTerm ? categoryItems : categoryItems.filter((item) => selectedLevels.every((selected) => item.levels.some((level) => level.level === selected.level && level.id === selected.id)));
    if (!searchTerm) return base;
    return base.filter((item) => `${item.name} ${item.description}`.toLocaleLowerCase().includes(searchTerm));
  }, [categoryItems, searchTerm, selectedLevels]);
  const nextLevelNumber = useMemo(() => {
    if (searchTerm) return null;
    const currentDepth = selectedLevels[selectedLevels.length - 1]?.level ?? 0;
    const nextDepths = pathItems.flatMap((item) => item.levels.filter((level) => level.level > currentDepth).map((level) => level.level));
    return nextDepths.length ? Math.min(...nextDepths) : null;
  }, [pathItems, searchTerm, selectedLevels]);
  const subcategories = useMemo(() => {
    if (nextLevelNumber === null) return [];
    const groups = new Map<string, MenuLevelNode>();
    for (const item of pathItems) {
      const level = item.levels.find((entry) => entry.level === nextLevelNumber);
      if (level && !groups.has(level.id)) groups.set(level.id, level);
    }
    return Array.from(groups.values());
  }, [nextLevelNumber, pathItems]);
  const visibleProducts = useMemo(() => {
    if (searchTerm) return pathItems;
    const currentDepth = selectedLevels[selectedLevels.length - 1]?.level ?? 0;
    return pathItems.filter((item) => !item.levels.some((level) => level.level > currentDepth));
  }, [pathItems, searchTerm, selectedLevels]);
  const qrSampleItems = useMemo(() => {
    const unique = menuItems.filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index);
    return unique.slice(0, 2);
  }, [menuItems]);
  const qrSampleTotal = qrSampleItems.reduce((sum, item, index) => sum + item.price * (index === 0 ? 2 : 1), 0);

  const totalItems = useMemo(() => cart.reduce((sum, line) => sum + line.qty, 0), [cart]);
  const orderTotal = useMemo(() => cart.reduce((sum, line) => sum + line.product.price * line.qty, 0), [cart]);
  const historyDigits = customerDraft.phone.replace(/\D/g, "");
  const historyMatchesSample = historyDigits.length >= 9 && historyDigits.endsWith("1234567");
  const historyTotal = historyMatchesSample
    ? SAMPLE_HISTORY.reduce((sum, row) => sum + row.amount, 0)
    : 0;
  const currentArea = TABLE_AREAS.find((area) => area.name === areaName) ?? TABLE_AREAS[0];

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2500);
  };

  useEffect(() => {
    if (!modal) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [modal]);

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);

  const openQuantity = (product: Product) => {
    if (product.askForPrice) {
      notify(`${product.name} needs a price before it can be added.`);
      return;
    }
    setSelectedProduct(product);
    setQuantity("1");
    setItemRemark("");
    setModal("quantity");
  };

  const addProduct = (product: Product, qty: number, remark = "") => {
    const cleanRemark = remark.trim();
    const lineId = `${product.id}::${cleanRemark.toLocaleLowerCase() || "no-remark"}`;
    setCart((current) => {
      const existing = current.find((line) => line.id === lineId);
      if (existing) {
        return current.map((line) => line.id === lineId ? { ...line, qty: line.qty + qty } : line);
      }
      return [...current, { id: lineId, product, qty, remark: cleanRemark }];
    });
    setSelectedLineId(lineId);
    setOrderStatus("New");
  };

  const addOneFromMenu = (product: Product) => {
    if (product.askForPrice) {
      notify(`${product.name} needs a price before it can be added.`);
      return;
    }
    addProduct(product, 1);
    notify(`${product.name} added · Qty 1.`);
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
      .map((line) => line.id === lineId ? { ...line, qty: line.qty + delta } : line)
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
    setSelectedLineId(null);
    setServiceType("Take Away");
    setSelectedTable("");
    setCustomer(EMPTY_CUSTOMER);
    setCustomerDraft(EMPTY_CUSTOMER);
    setSteward("");
    setOrderStatus("New");
    setInvoiceNumber((current) => current + 1);
    setOrderPanelOpen(false);
    setItemRemark("");
    if (showMessage) notify("A new order is ready.");
  };

  const clearAndReturnToStart = () => {
    resetOrder(false);
    setCategory(categories[0] ?? "");
    setSearch("");
    setSelectedLevels([]);
    setSelectedProduct(null);
    setShowQrDetails(false);
    setModal(null);
    notify("Current order cleared. POS is back at the start.");
  };

  const retryMenu = () => {
    setMenuError(false);
    setMenuLoading(true);
    setMenuReload((current) => current + 1);
  };

  const addQrSample = () => {
    const [first, second] = qrSampleItems;
    if (!first || !second) {
      notify("Menu items are not available for this QR order.");
      return;
    }
    addProduct(first, 2);
    addProduct(second, 1);
    setSelectedLineId(`${first.id}::no-remark`);
    setShowQrDetails(false);
    notify("QR order added to the current order.");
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
    : serviceType === "Pick Up" || serviceType === "Delivery"
      ? "Customer"
      : "Service";

  const addBack = () => {
    if (search) {
      setSearch("");
      return;
    }
    if (selectedLevels.length) {
      setSelectedLevels((current) => current.slice(0, -1));
      return;
    }
    if (activeCategory && activeCategory !== categories[0]) {
      setCategory(categories[0] ?? "");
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
          <p>Tap an item to add one. Use + to set quantity and item remarks.</p>
        </div>
        <div className="pos-heading-actions">
          <button className="pos-swap-button" type="button" onClick={() => setPanelsReversed((value) => !value)} aria-label="Swap menu and current order positions" title="Swap menu and current order positions">
            <span aria-hidden="true">⇄</span><span>Swap sides</span>
          </button>
          <span className="pos-session-pill is-open">
            <span className="pos-live-dot" />
            <span><strong>Session open</strong><small>POS counter</small></span>
          </span>
        </div>
      </header>

      <div className={`pos-workspace ${panelsReversed ? "is-reversed" : ""}`}>
        <section className="pos-menu-panel" aria-label="Menu items">
          <div className="pos-menu-top">
            <div className="pos-menu-title-row">
              <div>
                <div className="pos-menu-title">Menu Items</div>
                <div className="pos-menu-hint">Tap an item to add one, or use + for quantity and remarks.</div>
              </div>
              <span className="pos-menu-count">{pathItems.length} items</span>
            </div>
            <div className="pos-menu-tools">
              <div className="pos-category-tabs" role="tablist" aria-label="Menu categories">
                {categories.map((item) => (
                  <button
                    key={item}
                    className={`pos-category-tab ${activeCategory === item ? "is-active" : ""}`}
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === item}
                    onClick={() => { setCategory(item); setSearch(""); setSelectedLevels([]); }}
                  >
                    {getCategoryLabel(item)}
                  </button>
                ))}
              </div>
              <div className="pos-menu-quick-actions" role="group" aria-label="Menu tools">
                <button className="pos-quick-action" type="button">Fast Moving Items</button>
                <button className="pos-quick-action" type="button">Options</button>
              </div>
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
            {activeCategory && <strong>{getCategoryLabel(activeCategory)}</strong>}
            {selectedLevels.map((level, index) => (
              <span className="pos-breadcrumb-part" key={`${level.level}-${level.id}`}>
                <span className="pos-subcategory-chevron" aria-hidden="true">›</span>
                <button type="button" className="pos-breadcrumb" onClick={() => setSelectedLevels((current) => current.slice(0, index + 1))}>{level.name}</button>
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
            ) : subcategories.length || visibleProducts.length ? (
              <>
                {subcategories.map((subcategory) => {
                  const childCount = pathItems.filter((item) => item.levels.some((level) => level.level === subcategory.level && level.id === subcategory.id)).length;
                  return (
                    <button
                      key={`${subcategory.level}-${subcategory.id}`}
                      className="pos-category-tile"
                      type="button"
                      onClick={() => { setSelectedLevels((current) => [...current, subcategory]); setSearch(""); }}
                      aria-label={`Open ${subcategory.name}, ${childCount} menu items`}
                    >
                      <span className="pos-food-icon"><Icon name="table" size={17} /></span>
                      <span className="pos-product-name">{subcategory.name}</span>
                      <span className="pos-category-count">{childCount} items</span>
                      <span className="pos-category-arrow" aria-hidden="true">›</span>
                    </button>
                  );
                })}
                {visibleProducts.map((product, index) => (
                  <div key={`${product.id}-${product.category}-${product.levels.map((level) => `${level.level}:${level.id}`).join("/")}-${index}`} className="pos-product-tile">
                    <button
                      type="button"
                      className="pos-product-main"
                      onClick={() => addOneFromMenu(product)}
                      aria-label={`Add one ${product.name}, ${product.askForPrice ? "ask for price" : money(product.price)}`}
                    >
                      {product.imageUrl ? <Image className="pos-menu-item-image" src={product.imageUrl} alt="" width={28} height={28} unoptimized /> : <span className="pos-food-icon"><Icon name="plate" size={17} /></span>}
                      <span className="pos-product-name">{product.name}</span>
                      <span className="pos-product-price">{product.askForPrice ? "Ask for price" : money(product.price)}</span>
                    </button>
                    <button
                      type="button"
                      className="pos-product-plus"
                      onClick={() => openQuantity(product)}
                      aria-label={`Set quantity and remark for ${product.name}`}
                      title="Set quantity and item remark"
                    ><Icon name="plus" size={15} /></button>
                  </div>
                ))}
              </>
            ) : (
              <div className="pos-empty-menu">No items match your search.</div>
            )}
          </div>

          <footer className="pos-menu-footer">
            <button className="pos-footer-button" type="button" onClick={addBack}>
              <Icon name="arrow" size={15} /> Back
            </button>
            <button className="pos-footer-button pos-footer-clear" type="button" onClick={clearAndReturnToStart}>
              <Icon name="trash" size={14} /> Clear
            </button>
            <button className="pos-footer-button pos-footer-pay" type="button" aria-label="Pay">
              Pay
            </button>
            <span className="pos-footer-hint">Menu · {activeCategory ? getCategoryLabel(activeCategory) : "POS"}</span>
          </footer>
        </section>

        <aside className={`pos-order-panel ${orderPanelOpen ? "is-open" : ""}`} aria-label="Current order">
          <header className="pos-order-header">
            <div>
              <div className="pos-order-title">Current Order</div>
              <div className="pos-order-number">Invoice #POS-{invoiceNumber}</div>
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
              <label className="pos-meta-field"><span>Steward Name</span>
                <select value={steward} onChange={(event) => setSteward(event.target.value)} aria-label="Steward name">
                  <option value="">Not set</option><option>Nimal</option><option>Kasun</option><option>Amaya</option>
                </select>
              </label>
            </div>

            <div className="pos-context-row">
              <span>{contextCaption}</span>
              <button type="button" onClick={openCurrentContext}>
                {currentContext}<span aria-hidden="true">›</span>
              </button>
            </div>

            <section className="pos-qr-card" aria-label="QR online orders">
              <button className="pos-qr-toggle" type="button" aria-expanded={showQrDetails} onClick={() => setShowQrDetails((open) => !open)}>
                <span><strong>QR Online Orders</strong><small>1 waiting</small></span>
                <span className={`pos-qr-chevron ${showQrDetails ? "is-open" : ""}`} aria-hidden="true">⌄</span>
              </button>
              {showQrDetails && (
                <div className="pos-qr-details">
                  <div className="pos-qr-order-row">
                    <span><strong>QR-3026</strong><span> · 2 items · {money(qrSampleTotal)}</span></span>
                    <button type="button" onClick={addQrSample} disabled={qrSampleItems.length < 2}>Add order</button>
                  </div>
                  <button className="pos-qr-refresh" type="button" onClick={() => notify("QR orders refreshed.")}><Icon name="refresh" size={13} /> Refresh</button>
                </div>
              )}
            </section>

            <div className="pos-service-modes" role="group" aria-label="Service type">
              {(["Take Away", "Dining", "Pick Up", "Delivery"] as const).map((mode) => (
                <button
                  key={mode}
                  className={serviceType === mode ? "is-active" : ""}
                  type="button"
                  aria-pressed={serviceType === mode}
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
                      <td className="pos-cart-item"><button type="button" onClick={() => setSelectedLineId(line.id)}><strong>{line.product.name}</strong><small>{money(line.product.price)} each</small>{line.remark && <em>{line.remark}</em>}</button></td>
                      <td>
                        <div className="pos-qty-control">
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, -1); }} aria-label={`Remove one ${line.product.name}`}>−</button>
                          <span>{line.qty}</span>
                          <button type="button" onClick={() => { setSelectedLineId(line.id); changeLineQty(line.id, 1); }} aria-label={`Add one ${line.product.name}`}>+</button>
                        </div>
                      </td>
                      <td className="pos-cart-amount">{money(line.product.price * line.qty)}</td>
                      <td><button className="pos-remove-line" type="button" onClick={() => removeLine(line.id)} aria-label={`Remove ${line.product.name}`}><Icon name="trash" size={14} /></button></td>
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
            <button className="pos-order-kot" type="button" onClick={sendKitchenTicket} disabled={!cart.length}>KOT / BOT</button>
            <button className="pos-order-new" type="button" onClick={() => resetOrder()} disabled={!cart.length}>New Order</button>
          </footer>
        </aside>
      </div>

      <button className="pos-mobile-orderbar" type="button" onClick={() => setOrderPanelOpen((open) => !open)} aria-expanded={orderPanelOpen}>
        <span><Icon name="cart" size={17} /> View order · {totalItems} item{totalItems === 1 ? "" : "s"}</span>
        <strong>{money(orderTotal)}</strong>
      </button>

      {modal === "quantity" && selectedProduct && (
        <ModalFrame title="Item Quantity" description="Enter the number of portions for this item." className="pos-modal-narrow" onClose={() => setModal(null)}>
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

      {toast && <div className="pos-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

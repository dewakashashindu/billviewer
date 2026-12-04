"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

type SkuAvailability = 0 | 1 | 2; // 0 = Unavailable, 1 = Available, 2 = Sold out for today

interface TimeSlot {
  day: string;
  open: string;
  close: string;
}

interface PickMeCategory {
  id: number;
  name: string;
  uses: number;
  order: number;
  note?: string;
}

interface PickMeMenuItem {
  skuId: number;
  refId: string;
  name: string;
  description: string;
  categoryId: number;
  categoryName: string;
  price: number;
  purchaseLimit: number;
  merchantStatus: SkuAvailability;
  portalStatus: "Active" | "Inactive";
  isDiscountActive: boolean;
  offerExpired?: boolean;
  isCustom: boolean;
  isTimelyAvailable: boolean;
  isAddon: boolean;
  tags: string[];
  campaigns: string[];
  allDay: boolean;
  availableTimes: TimeSlot[];
}

const CATEGORIES: PickMeCategory[] = [
  { id: 101, name: "Burgers & Sandwiches", uses: 2, order: 1, note: "Served 11:00 - 22:30" },
  { id: 102, name: "Rice & Curry", uses: 1, order: 2, note: "Main lunch & dinner" },
  { id: 103, name: "Beverages", uses: 1, order: 3 },
  { id: 104, name: "Desserts", uses: 1, order: 4, note: "Prepared fresh to order" },
];

const INITIAL_ITEMS: PickMeMenuItem[] = [
  {
    skuId: 304,
    refId: "SKU-101",
    name: "Crispy Chicken Burger",
    description: "Crispy buttermilk chicken fillet with house slaw and brioche bun.",
    categoryId: 101,
    categoryName: "Burgers & Sandwiches",
    price: 1850,
    purchaseLimit: 10,
    merchantStatus: 1,
    portalStatus: "Active",
    isDiscountActive: true,
    isCustom: false,
    isTimelyAvailable: true,
    isAddon: false,
    tags: ["Bestseller", "Halal"],
    campaigns: ["10% Lunch Promo"],
    allDay: true,
    availableTimes: [],
  },
  {
    skuId: 308,
    refId: "SKU-104",
    name: "Seafood Fried Rice (L)",
    description: "Wok-tossed basmati rice with prawns, cuttlefish, and chili paste.",
    categoryId: 102,
    categoryName: "Rice & Curry",
    price: 2400,
    purchaseLimit: 8,
    merchantStatus: 1,
    portalStatus: "Active",
    isDiscountActive: false,
    isCustom: true,
    isTimelyAvailable: true,
    isAddon: false,
    tags: ["Seafood", "Spicy"],
    campaigns: [],
    allDay: false,
    availableTimes: [
      { day: "Mon - Fri", open: "11:30", close: "22:30" },
      { day: "Sat - Sun", open: "11:00", close: "23:00" },
    ],
  },
  {
    skuId: 312,
    refId: "SKU-209",
    name: "Iced Caramel Latte",
    description: "Double espresso over chilled milk with salted caramel drizzle.",
    categoryId: 103,
    categoryName: "Beverages",
    price: 950,
    purchaseLimit: 12,
    merchantStatus: 2,
    portalStatus: "Active",
    isDiscountActive: false,
    offerExpired: true,
    isCustom: false,
    isTimelyAvailable: false,
    isAddon: false,
    tags: ["Cold Drink"],
    campaigns: ["Morning Coffee Deal (Expired)"],
    allDay: false,
    availableTimes: [{ day: "Daily", open: "08:00", close: "18:00" }],
  },
  {
    skuId: 319,
    refId: "SKU-305",
    name: "Chocolate Lava Cake",
    description: "Warm dark chocolate cake with molten center.",
    categoryId: 104,
    categoryName: "Desserts",
    price: 1250,
    purchaseLimit: 6,
    merchantStatus: 0,
    portalStatus: "Inactive",
    isDiscountActive: false,
    isCustom: false,
    isTimelyAvailable: true,
    isAddon: false,
    tags: ["Sweet"],
    campaigns: [],
    allDay: true,
    availableTimes: [],
  },
  {
    skuId: 325,
    refId: "SKU-112",
    name: "Extra Cheese Slice",
    description: "Add-on melted cheddar slice.",
    categoryId: 101,
    categoryName: "Burgers & Sandwiches",
    price: 250,
    purchaseLimit: 5,
    merchantStatus: 1,
    portalStatus: "Active",
    isDiscountActive: false,
    isCustom: false,
    isTimelyAvailable: true,
    isAddon: true,
    tags: ["Add-on"],
    campaigns: [],
    allDay: true,
    availableTimes: [],
  },
];

const inputStyle: CSSProperties = {
  height: 34,
  padding: "0 10px",
  border: "1px solid #E4D6BF",
  borderRadius: 8,
  background: "#FFFFFF",
  color: "#45301D",
  font: "inherit",
  fontSize: 12.5,
};

const btnStyle: CSSProperties = {
  height: 30,
  padding: "0 11px",
  borderRadius: 8,
  border: "1px solid #E4D6BF",
  background: "#FFFFFF",
  color: "#45301D",
  fontWeight: 700,
  fontSize: 11.5,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
};

const btnPrimary: CSSProperties = {
  ...btnStyle,
  background: "#684830",
  borderColor: "#684830",
  color: "#FFFFFF",
};

function formatLkr(amount: number) {
  return `LKR ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function merchantBadge(av: SkuAvailability) {
  if (av === 1) return { label: "Available", bg: "#EAF5EE", color: "#2A6A42" };
  if (av === 2) return { label: "Sold Out Today", bg: "#FBF1DF", color: "#8C5312" };
  return { label: "Unavailable", bg: "#FDECEB", color: "#A63434" };
}

export default function PickMeMenuWorkspace() {
  const [view, setView] = useState<"items" | "categories">("items");
  const [items, setItems] = useState<PickMeMenuItem[]>(INITIAL_ITEMS);
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 10;
  const [detailItem, setDetailItem] = useState<PickMeMenuItem | null>(null);
  const [editing, setEditing] = useState<PickMeMenuItem | null>(null);
  const [notice, setNotice] = useState("");

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? "" : prev)), 2500);
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (catFilter !== "ALL" && String(item.categoryId) !== catFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.refId.toLowerCase().includes(q)
      );
    });
  }, [items, catFilter, search]);

  function saveEdit() {
    if (!editing) return;
    const cat = CATEGORIES.find((c) => c.id === editing.categoryId);
    const updated: PickMeMenuItem = {
      ...editing,
      categoryName: cat ? cat.name : editing.categoryName,
      availableTimes: editing.allDay ? [] : editing.availableTimes,
    };
    setItems((prev) => prev.map((it) => (it.skuId === updated.skuId ? updated : it)));
    showNotice(`Updated ${updated.refId}`);
    setEditing(null);
  }

  function addTimeSlot() {
    if (!editing) return;
    setEditing({
      ...editing,
      allDay: false,
      availableTimes: [
        ...editing.availableTimes,
        { day: "Daily", open: "09:00", close: "22:00" },
      ],
    });
  }

  function updateSlot(index: number, field: keyof TimeSlot, value: string) {
    if (!editing) return;
    setEditing({
      ...editing,
      availableTimes: editing.availableTimes.map((slot, i) =>
        i === index ? { ...slot, [field]: value } : slot
      ),
    });
  }

  function removeSlot(index: number) {
    if (!editing) return;
    setEditing({
      ...editing,
      availableTimes: editing.availableTimes.filter((_, i) => i !== index),
    });
  }

  return (
    <div
      style={{
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        padding: "16px clamp(14px, 2vw, 24px) 60px",
        color: "#45301D",
        fontFamily: "Inter, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1650, margin: "0 auto" }}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 16,
            paddingBottom: 14,
            borderBottom: "1px solid #E4D6BF",
          }}
        >
          <div>
            <small style={{ color: "#9B856E", letterSpacing: 1.4, fontSize: 10, fontWeight: 800 }}>
              RESTAURANT · PICKME
            </small>
            <h1 style={{ margin: "4px 0 3px", fontSize: 22, fontWeight: 800 }}>
              Menu &amp; Categories
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: "#806B56" }}>
              Browse PickMe items, inspect SKU details, and edit item settings or selling hours.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div
              style={{
                display: "inline-flex",
                gap: 4,
                border: "1px solid #E4D6BF",
                padding: 4,
                background: "#F4EAD9",
                borderRadius: 9,
              }}
            >
              <button
                type="button"
                onClick={() => setView("items")}
                style={{
                  border: 0,
                  borderRadius: 6,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: view === "items" ? "#684830" : "transparent",
                  color: view === "items" ? "#FFFFFF" : "#806B56",
                }}
              >
                Items ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setView("categories")}
                style={{
                  border: 0,
                  borderRadius: 6,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: view === "categories" ? "#684830" : "transparent",
                  color: view === "categories" ? "#FFFFFF" : "#806B56",
                }}
              >
                Categories ({CATEGORIES.length})
              </button>
            </div>

            <button
              type="button"
              style={{ ...btnPrimary, height: 34 }}
              onClick={() => showNotice("Synced menu from PickMe")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
              Sync Menu
            </button>
          </div>
        </div>

        {view === "items" ? (
          <>
            {/* Search & Category Filter */}
            <div
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                marginBottom: 14,
                alignItems: "center",
              }}
            >
              <input
                aria-label="Search items by name"
                placeholder="Search by item name or Ref ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ ...inputStyle, width: 250 }}
              />
              <select
                aria-label="Filter by category"
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                style={inputStyle}
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} ({c.uses})
                  </option>
                ))}
              </select>
            </div>

            {/* Items Table Panel */}
            <section
              style={{
                background: "#F8F1E7",
                border: "1px solid #E4D6BF",
                borderRadius: 12,
                overflow: "hidden",
              }}
            >
              <header
                style={{
                  padding: "14px 18px",
                  background: "linear-gradient(105deg, #45301D, #684830)",
                  color: "#FFFFFF",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>Menu Items</h2>
                <span style={{ fontSize: 12, color: "#E4D6BF" }}>{visible.length} items</span>
              </header>

              <div style={{ padding: 16 }}>
                <div
                  style={{
                    border: "1px solid #EFE5D8",
                    borderRadius: 9,
                    overflowX: "auto",
                    background: "#FFFFFF",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr
                        style={{
                          background: "#F8F1E7",
                          color: "#806B56",
                          fontSize: 10.5,
                          textTransform: "uppercase",
                          letterSpacing: 0.5,
                        }}
                      >
                        <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Item</th>
                        <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Ref ID</th>
                        <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Category</th>
                        <th style={{ textAlign: "right", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Price</th>
                        <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Merchant Status</th>
                        <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Portal Status</th>
                        <th style={{ textAlign: "right", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((item) => {
                        const mb = merchantBadge(item.merchantStatus);
                        return (
                          <tr key={item.skuId} style={{ borderBottom: "1px solid #EFE5D8" }}>
                            <td style={{ padding: "11px 13px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <div
                                  style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 8,
                                    background: "#F4EADB",
                                    border: "1px solid #E4D6BF",
                                    color: "#684830",
                                    fontWeight: 800,
                                    fontSize: 11,
                                    display: "grid",
                                    placeItems: "center",
                                    flexShrink: 0,
                                  }}
                                >
                                  {item.name.slice(0, 2).toUpperCase()}
                                </div>
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setDetailItem(item)}
                                    style={{
                                      border: 0,
                                      background: "transparent",
                                      padding: 0,
                                      color: "#45301D",
                                      fontWeight: 700,
                                      fontSize: 13,
                                      cursor: "pointer",
                                      textAlign: "left",
                                    }}
                                  >
                                    {item.name}
                                  </button>
                                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                                    {item.isDiscountActive && (
                                      <span style={{ padding: "2px 6px", borderRadius: 5, fontSize: 10, fontWeight: 700, background: "#EAF5EE", color: "#2A6A42" }}>
                                        Discount Active
                                      </span>
                                    )}
                                    {item.offerExpired && (
                                      <span style={{ padding: "2px 6px", borderRadius: 5, fontSize: 10, fontWeight: 700, background: "#FDECEB", color: "#A63434" }}>
                                        Offer Expired
                                      </span>
                                    )}
                                    {item.isCustom && (
                                      <span style={{ padding: "2px 6px", borderRadius: 5, fontSize: 10, fontWeight: 700, background: "#FBF1DF", color: "#8C5312" }}>
                                        Custom Item
                                      </span>
                                    )}
                                    {!item.isTimelyAvailable && (
                                      <span style={{ padding: "2px 6px", borderRadius: 5, fontSize: 10, fontWeight: 700, background: "#F4EADB", color: "#806B56" }}>
                                        Not Available Now
                                      </span>
                                    )}
                                    {item.isAddon && (
                                      <span style={{ padding: "2px 6px", borderRadius: 5, fontSize: 10, fontWeight: 700, background: "#EFE2CF", color: "#684830" }}>
                                        Add-on
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td style={{ padding: "11px 13px", fontWeight: 700, color: "#684830" }}>
                              {item.refId}
                            </td>
                            <td style={{ padding: "11px 13px", color: "#806B56" }}>{item.categoryName}</td>
                            <td style={{ padding: "11px 13px", textAlign: "right", fontWeight: 700 }}>
                              {formatLkr(item.price)}
                            </td>
                            <td style={{ padding: "11px 13px" }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  background: mb.bg,
                                  color: mb.color,
                                }}
                              >
                                {mb.label}
                              </span>
                            </td>
                            <td style={{ padding: "11px 13px" }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  background: item.portalStatus === "Active" ? "#EAF5EE" : "#F4EADB",
                                  color: item.portalStatus === "Active" ? "#2A6A42" : "#806B56",
                                }}
                              >
                                {item.portalStatus}
                              </span>
                            </td>
                            <td style={{ padding: "11px 13px", textAlign: "right", whiteSpace: "nowrap" }}>
                              <button
                                type="button"
                                style={{ ...btnStyle, marginRight: 6 }}
                                onClick={() => setDetailItem(item)}
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                style={btnPrimary}
                                onClick={() => setEditing({ ...item, availableTimes: [...item.availableTimes] })}
                              >
                                Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Offset / Limit Pagination */}
              <footer
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  background: "#F2E6D7",
                  borderTop: "1px solid #E4D6BF",
                  fontSize: 12,
                }}
              >
                <span style={{ color: "#806B56" }}>
                  Offset {offset} · Limit {limit} · Showing {visible.length} items
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    style={btnStyle}
                    disabled={offset === 0}
                    onClick={() => setOffset((o) => Math.max(0, o - limit))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    style={btnStyle}
                    onClick={() => setOffset((o) => o + limit)}
                  >
                    Next
                  </button>
                </div>
              </footer>
            </section>
          </>
        ) : (
          /* Read-Only Categories List */
          <section
            style={{
              background: "#F8F1E7",
              border: "1px solid #E4D6BF",
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            <header
              style={{
                padding: "14px 18px",
                background: "linear-gradient(105deg, #45301D, #684830)",
                color: "#FFFFFF",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>Categories (Read-Only)</h2>
              <span style={{ fontSize: 12, color: "#E4D6BF" }}>{CATEGORIES.length} categories</span>
            </header>
            <div style={{ padding: 16 }}>
              <div
                style={{
                  fontSize: 12,
                  color: "#684830",
                  background: "#FAF3EA",
                  borderLeft: "3px solid #B37E4C",
                  padding: "8px 12px",
                  borderRadius: "0 6px 6px 0",
                  marginBottom: 14,
                }}
              >
                Categories are read-only via the PickMe POS API. To create, edit, or delete categories, use the PickMe Merchant Portal.
              </div>
              <div
                style={{
                  border: "1px solid #EFE5D8",
                  borderRadius: 9,
                  overflowX: "auto",
                  background: "#FFFFFF",
                }}
              >
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr
                      style={{
                        background: "#F8F1E7",
                        color: "#806B56",
                        fontSize: 10.5,
                        textTransform: "uppercase",
                      }}
                    >
                      <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Order</th>
                      <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Category Name</th>
                      <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Items (uses)</th>
                      <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CATEGORIES.map((c) => (
                      <tr key={c.id} style={{ borderBottom: "1px solid #EFE5D8" }}>
                        <td style={{ padding: "11px 13px", fontWeight: 700, color: "#684830" }}>#{c.order}</td>
                        <td style={{ padding: "11px 13px", fontWeight: 700 }}>{c.name}</td>
                        <td style={{ padding: "11px 13px" }}>{c.uses}</td>
                        <td style={{ padding: "11px 13px", color: "#806B56" }}>{c.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Item Detail Modal */}
      {detailItem && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(44,30,18,0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 80,
            padding: 16,
          }}
        >
          <div
            style={{
              background: "#FCF7F3",
              border: "1px solid #E4D6BF",
              borderRadius: 12,
              width: "100%",
              maxWidth: 500,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "13px 16px",
                background: "linear-gradient(105deg, #45301D, #684830)",
                color: "#FFFFFF",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontWeight: 800, fontSize: 14 }}>
                {detailItem.name} ({detailItem.refId})
              </span>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                style={{ border: "none", background: "transparent", color: "#FFFFFF", cursor: "pointer", fontWeight: 800 }}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, fontSize: 12.5 }}>
              <p style={{ margin: 0, color: "#806B56" }}>{detailItem.description}</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, background: "#FFFFFF", padding: 12, borderRadius: 8, border: "1px solid #EFE5D8" }}>
                <div><small style={{ color: "#806B56", fontWeight: 700 }}>CATEGORY</small><div>{detailItem.categoryName}</div></div>
                <div><small style={{ color: "#806B56", fontWeight: 700 }}>PRICE</small><div><strong>{formatLkr(detailItem.price)}</strong></div></div>
                <div><small style={{ color: "#806B56", fontWeight: 700 }}>PURCHASE LIMIT</small><div>{detailItem.purchaseLimit} per order</div></div>
                <div><small style={{ color: "#806B56", fontWeight: 700 }}>TYPE</small><div>{detailItem.isAddon ? "Add-on Item" : "Main Menu Item"}</div></div>
              </div>
              <div style={{ background: "#FFFFFF", padding: 12, borderRadius: 8, border: "1px solid #EFE5D8" }}>
                <small style={{ color: "#806B56", fontWeight: 700 }}>SELLING HOURS</small>
                <div style={{ marginTop: 4 }}>
                  {detailItem.allDay
                    ? "All Day (availableTimes: [])"
                    : detailItem.availableTimes.map((t, i) => (
                        <div key={i}>{t.day}: {t.open} – {t.close}</div>
                      ))}
                </div>
              </div>
              {detailItem.campaigns.length > 0 && (
                <div>
                  <small style={{ color: "#806B56", fontWeight: 700 }}>CAMPAIGNS / OFFERS: </small>
                  {detailItem.campaigns.join(", ")}
                </div>
              )}
              {detailItem.tags.length > 0 && (
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {detailItem.tags.map((t) => (
                    <span key={t} style={{ padding: "2px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700, background: "#F4EADB", color: "#684830" }}>
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" style={btnStyle} onClick={() => setDetailItem(null)}>Close</button>
                <button
                  type="button"
                  style={btnPrimary}
                  onClick={() => {
                    const target = detailItem;
                    setDetailItem(null);
                    setEditing({ ...target, availableTimes: [...target.availableTimes] });
                  }}
                >
                  Edit SKU
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit SKU Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(44,30,18,0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 80,
            padding: 16,
          }}
        >
          <div
            style={{
              background: "#FCF7F3",
              border: "1px solid #E4D6BF",
              borderRadius: 12,
              width: "100%",
              maxWidth: 520,
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                padding: "13px 16px",
                background: "linear-gradient(105deg, #45301D, #684830)",
                color: "#FFFFFF",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontWeight: 800, fontSize: 14 }}>Edit SKU — {editing.refId}</span>
              <button
                type="button"
                onClick={() => setEditing(null)}
                style={{ border: "none", background: "transparent", color: "#FFFFFF", cursor: "pointer", fontWeight: 800 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                ITEM NAME
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  style={{ ...inputStyle, width: "100%", marginTop: 5 }}
                />
              </label>
              <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                DESCRIPTION
                <textarea
                  rows={2}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  style={{
                    width: "100%",
                    marginTop: 5,
                    padding: "8px 10px",
                    border: "1px solid #E4D6BF",
                    borderRadius: 8,
                    background: "#FFFFFF",
                    color: "#45301D",
                    font: "inherit",
                    fontSize: 12.5,
                  }}
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                  CATEGORY
                  <select
                    value={editing.categoryId}
                    onChange={(e) => setEditing({ ...editing, categoryId: Number(e.target.value) })}
                    style={{ ...inputStyle, width: "100%", marginTop: 5 }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                  AVAILABILITY
                  <select
                    value={editing.merchantStatus}
                    onChange={(e) =>
                      setEditing({ ...editing, merchantStatus: Number(e.target.value) as SkuAvailability })
                    }
                    style={{ ...inputStyle, width: "100%", marginTop: 5 }}
                  >
                    <option value={1}>Available (1)</option>
                    <option value={2}>Sold Out Today (2)</option>
                    <option value={0}>Unavailable (0)</option>
                  </select>
                </label>
                <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                  PRICE (LKR)
                  <input
                    type="number"
                    value={editing.price}
                    onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                    style={{ ...inputStyle, width: "100%", marginTop: 5 }}
                  />
                </label>
                <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                  PURCHASE LIMIT
                  <input
                    type="number"
                    value={editing.purchaseLimit}
                    onChange={(e) => setEditing({ ...editing, purchaseLimit: Number(e.target.value) })}
                    style={{ ...inputStyle, width: "100%", marginTop: 5 }}
                  />
                </label>
              </div>

              {/* Selling Hours Editor */}
              <div style={{ background: "#FFFFFF", border: "1px solid #EFE5D8", borderRadius: 8, padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#806B56", marginBottom: 8 }}>
                  SELLING HOURS
                </div>
                <div style={{ display: "flex", gap: 14, marginBottom: 10, fontSize: 12.5 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="radio"
                      checked={editing.allDay}
                      onChange={() => setEditing({ ...editing, allDay: true })}
                    />
                    All Day
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="radio"
                      checked={!editing.allDay}
                      onChange={() =>
                        setEditing({
                          ...editing,
                          allDay: false,
                          availableTimes:
                            editing.availableTimes.length > 0
                              ? editing.availableTimes
                              : [{ day: "Daily", open: "09:00", close: "22:00" }],
                        })
                      }
                    />
                    Custom Time Slots
                  </label>
                </div>

                {!editing.allDay && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {editing.availableTimes.map((slot, i) => (
                      <div key={i} style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr auto", gap: 6 }}>
                        <input
                          value={slot.day}
                          onChange={(e) => updateSlot(i, "day", e.target.value)}
                          placeholder="Day"
                          style={inputStyle}
                        />
                        <input
                          type="time"
                          value={slot.open}
                          onChange={(e) => updateSlot(i, "open", e.target.value)}
                          style={inputStyle}
                        />
                        <input
                          type="time"
                          value={slot.close}
                          onChange={(e) => updateSlot(i, "close", e.target.value)}
                          style={inputStyle}
                        />
                        <button type="button" style={btnStyle} onClick={() => removeSlot(i)}>
                          ✕
                        </button>
                      </div>
                    ))}
                    <button type="button" style={{ ...btnStyle, alignSelf: "flex-start" }} onClick={addTimeSlot}>
                      + Add Slot
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button type="button" style={btnStyle} onClick={() => setEditing(null)}>
                  Cancel
                </button>
                <button type="button" style={btnPrimary} onClick={saveEdit}>
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          style={{
            position: "fixed",
            right: 24,
            bottom: 24,
            background: "#45301D",
            color: "#FFFFFF",
            padding: "11px 16px",
            borderRadius: 9,
            fontSize: 12.5,
            fontWeight: 600,
            zIndex: 90,
          }}
        >
          {notice}
        </div>
      )}
    </div>
  );
}

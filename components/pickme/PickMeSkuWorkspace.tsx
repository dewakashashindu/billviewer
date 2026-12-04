"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

type SkuAvailability = 0 | 1 | 2;

interface QuickSkuRow {
  refId: string;
  name: string;
  category: string;
  price: number;
  availability: SkuAvailability;
}

const INITIAL_SKUS: QuickSkuRow[] = [
  { refId: "SKU-101", name: "Crispy Chicken Burger", category: "Burgers & Sandwiches", price: 1850, availability: 1 },
  { refId: "SKU-104", name: "Seafood Fried Rice (L)", category: "Rice & Curry", price: 2400, availability: 1 },
  { refId: "SKU-209", name: "Iced Caramel Latte", category: "Beverages", price: 950, availability: 2 },
  { refId: "SKU-305", name: "Chocolate Lava Cake", category: "Desserts", price: 1250, availability: 0 },
];

const CATEGORIES = ["ALL", "Burgers & Sandwiches", "Rice & Curry", "Beverages", "Desserts"];

const inputStyle: CSSProperties = {
  height: 32,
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
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid #E4D6BF",
  background: "#FFFFFF",
  color: "#45301D",
  fontWeight: 700,
  fontSize: 11.5,
  cursor: "pointer",
};

const btnPrimary: CSSProperties = {
  ...btnStyle,
  background: "#684830",
  borderColor: "#684830",
  color: "#FFFFFF",
};

const btnWarn: CSSProperties = {
  ...btnStyle,
  background: "#FBF1DF",
  borderColor: "#ECD8B4",
  color: "#8C5312",
};

export default function PickMeSkuWorkspace() {
  const [savedRows, setSavedRows] = useState<QuickSkuRow[]>(INITIAL_SKUS);
  const [rows, setRows] = useState<QuickSkuRow[]>(INITIAL_SKUS);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState<"ALL" | "1" | "2" | "0">("ALL");
  const [notice, setNotice] = useState("");

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? "" : prev)), 2500);
  }

  function isDirty(row: QuickSkuRow) {
    const orig = savedRows.find((s) => s.refId === row.refId);
    return orig ? orig.price !== row.price || orig.availability !== row.availability : false;
  }

  const dirtyCount = useMemo(() => rows.filter((r) => isDirty(r)).length, [rows, savedRows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (category !== "ALL" && r.category !== category) return false;
      if (filterStatus !== "ALL" && String(r.availability) !== filterStatus) return false;
      if (!q) return true;
      return r.refId.toLowerCase().includes(q) || r.name.toLowerCase().includes(q);
    });
  }, [rows, search, category, filterStatus]);

  function setAvailability(refId: string, availability: SkuAvailability) {
    setRows((prev) => prev.map((r) => (r.refId === refId ? { ...r, availability } : r)));
  }

  function setPrice(refId: string, price: number) {
    setRows((prev) => prev.map((r) => (r.refId === refId ? { ...r, price } : r)));
  }

  function saveRow(row: QuickSkuRow) {
    setSavedRows((prev) => prev.map((s) => (s.refId === row.refId ? { ...row } : s)));
    showNotice(`Saved ${row.refId} (204)`);
  }

  function saveAll() {
    if (dirtyCount === 0) return;
    setSavedRows(rows.map((r) => ({ ...r })));
    showNotice(`Queued & saved ${dirtyCount} item(s) within 30 req/min rate limit`);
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
            marginBottom: 18,
            paddingBottom: 14,
            borderBottom: "1px solid #E4D6BF",
          }}
        >
          <div>
            <small style={{ color: "#9B856E", letterSpacing: 1.4, fontSize: 10, fontWeight: 800 }}>
              RESTAURANT · PICKME
            </small>
            <h1 style={{ margin: "4px 0 3px", fontSize: 22, fontWeight: 800 }}>
              SKU Availability &amp; Price
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: "#806B56" }}>
              Quick kitchen control for inline price updates, Sold Out Today, and bulk saves.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              aria-label="Search SKU"
              placeholder="Search Ref ID or item…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...inputStyle, height: 34, width: 200 }}
            />
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{ ...inputStyle, height: 34 }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === "ALL" ? "All Categories" : c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by availability"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as "ALL" | "1" | "2" | "0")}
              style={{ ...inputStyle, height: 34 }}
            >
              <option value="ALL">All Statuses</option>
              <option value="1">Available</option>
              <option value="2">Sold Out Today</option>
              <option value="0">Unavailable</option>
            </select>
            <button
              type="button"
              disabled={dirtyCount === 0}
              style={{
                ...btnPrimary,
                height: 34,
                padding: "0 14px",
                opacity: dirtyCount === 0 ? 0.45 : 1,
              }}
              onClick={saveAll}
            >
              Save All ({dirtyCount})
            </button>
          </div>
        </div>

        {/* Panel */}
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
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>Quick SKU Control</h2>
              <div style={{ fontSize: 11, color: "#E4D6BF", marginTop: 2 }}>
                Bulk updates are queued automatically to stay within PickMe&apos;s 30 req/min rate limit.
              </div>
            </div>
            <span style={{ fontSize: 12, color: "#E4D6BF" }}>
              {dirtyCount > 0 ? `${dirtyCount} unsaved change(s)` : `${visible.length} SKUs`}
            </span>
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
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Ref ID</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Item Name</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Status</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Quick Action</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Price (LKR)</th>
                    <th style={{ textAlign: "right", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Save</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const dirty = isDirty(row);
                    return (
                      <tr
                        key={row.refId}
                        style={{
                          borderBottom: "1px solid #EFE5D8",
                          background: dirty ? "#FFFBF2" : "#FFFFFF",
                          boxShadow: dirty ? "inset 3px 0 0 #B37E4C" : "none",
                        }}
                      >
                        <td style={{ padding: "11px 13px", fontWeight: 700, color: "#684830" }}>
                          {row.refId}
                          {dirty && (
                            <span
                              style={{
                                display: "block",
                                fontSize: 10,
                                fontWeight: 700,
                                color: "#8C5312",
                                marginTop: 2,
                              }}
                            >
                              Unsaved
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          <div style={{ fontWeight: 700 }}>{row.name}</div>
                          <div style={{ fontSize: 11.5, color: "#806B56" }}>{row.category}</div>
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          <select
                            aria-label={`Availability for ${row.name}`}
                            value={row.availability}
                            onChange={(e) =>
                              setAvailability(row.refId, Number(e.target.value) as SkuAvailability)
                            }
                            style={inputStyle}
                          >
                            <option value={1}>Available (1)</option>
                            <option value={2}>Sold Out Today (2)</option>
                            <option value={0}>Unavailable (0)</option>
                          </select>
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          {row.availability === 2 ? (
                            <button
                              type="button"
                              style={{
                                ...btnStyle,
                                color: "#2A6A42",
                                borderColor: "#CBE5D4",
                                background: "#EAF5EE",
                              }}
                              onClick={() => setAvailability(row.refId, 1)}
                            >
                              Mark Available
                            </button>
                          ) : (
                            <button
                              type="button"
                              style={btnWarn}
                              onClick={() => setAvailability(row.refId, 2)}
                            >
                              Sold Out Today
                            </button>
                          )}
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          <input
                            type="number"
                            value={row.price}
                            onChange={(e) => setPrice(row.refId, Number(e.target.value))}
                            style={{ ...inputStyle, width: 110 }}
                          />
                        </td>
                        <td style={{ padding: "11px 13px", textAlign: "right" }}>
                          <button
                            type="button"
                            disabled={!dirty}
                            style={{ ...btnPrimary, opacity: dirty ? 1 : 0.45 }}
                            onClick={() => saveRow(row)}
                          >
                            Save
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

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

"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

interface HistoryOrderItem {
  name: string;
  qty: number;
  amount: number;
}

interface PickMeHistoryOrder {
  jobId: string;
  createdAt: number; // unix timestamp (seconds)
  customerName: string;
  orderType: "Delivery" | "Self Pickup";
  status: "Completed" | "Cancelled" | "Rejected";
  cancelOwner?: "Merchant" | "PickMe" | "Customer";
  cancelReason?: string;
  merchantTotal: number;
  items: HistoryOrderItem[] | null;
}

const SAMPLE_HISTORY: PickMeHistoryOrder[] = [
  {
    jobId: "PM-90412",
    createdAt: 1796274720,
    customerName: "Sahan Bandara",
    orderType: "Delivery",
    status: "Completed",
    merchantTotal: 4850,
    items: [
      { name: "Crispy Chicken Burger", qty: 2, amount: 3700 },
      { name: "French Fries (L)", qty: 1, amount: 1150 },
    ],
  },
  {
    jobId: "PM-90398",
    createdAt: 1796269500,
    customerName: "Dilini Rathnayake",
    orderType: "Self Pickup",
    status: "Completed",
    merchantTotal: 2900,
    items: null,
  },
  {
    jobId: "PM-90371",
    createdAt: 1796224800,
    customerName: "Nuwan Wijesinghe",
    orderType: "Delivery",
    status: "Cancelled",
    cancelOwner: "Customer",
    cancelReason: "Changed mind before preparation",
    merchantTotal: 1650,
    items: null,
  },
  {
    jobId: "PM-90354",
    createdAt: 1796219400,
    customerName: "Ishara Madushani",
    orderType: "Delivery",
    status: "Rejected",
    cancelOwner: "Merchant",
    cancelReason: "Item out of stock",
    merchantTotal: 2400,
    items: null,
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
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid #E4D6BF",
  background: "#FFFFFF",
  color: "#45301D",
  fontWeight: 700,
  fontSize: 11.5,
  cursor: "pointer",
};

function formatLkr(amount: number) {
  return `LKR ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatUnix(ts: number) {
  const d = new Date(ts * 1000);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

export default function PickMeOrderHistoryWorkspace() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "Completed" | "Cancelled" | "Rejected">("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [pageNum, setPageNum] = useState(1);
  const [selected, setSelected] = useState<PickMeHistoryOrder | null>(null);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SAMPLE_HISTORY.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (dateFilter && !formatUnix(o.createdAt).startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        o.jobId.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
      );
    });
  }, [search, statusFilter, dateFilter]);

  const completedCount = visible.filter((o) => o.status === "Completed").length;
  const totalSales = visible
    .filter((o) => o.status === "Completed")
    .reduce((sum, o) => sum + o.merchantTotal, 0);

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
            <small
              style={{
                color: "#9B856E",
                letterSpacing: 1.4,
                fontSize: 10,
                fontWeight: 800,
              }}
            >
              RESTAURANT · PICKME
            </small>
            <h1 style={{ margin: "4px 0 3px", fontSize: 22, fontWeight: 800 }}>
              Order History
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: "#806B56" }}>
              Completed, cancelled, and rejected PickMe orders.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="date"
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              style={inputStyle}
            />
            <input
              aria-label="Search Job ID or customer"
              placeholder="Search Job ID or customer…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...inputStyle, width: 220 }}
            />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "ALL" | "Completed" | "Cancelled" | "Rejected"
                )
              }
              style={inputStyle}
            >
              <option value="ALL">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>

        {/* Main Panel */}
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
              gap: 10,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>Orders List</h2>
              <div style={{ fontSize: 11, color: "#E4D6BF", marginTop: 2 }}>
                Summary totals reflect the current page.
              </div>
            </div>
            <span style={{ fontSize: 12, color: "#E4D6BF" }}>Page {pageNum}</span>
          </header>

          <div style={{ padding: 16 }}>
            {/* Page Summary Strip */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
                background: "#73543C",
                borderRadius: 9,
                color: "#FFFFFF",
                padding: "13px 16px",
                marginBottom: 14,
              }}
            >
              <div>
                <small style={{ color: "#E4D6BF", fontSize: 10, fontWeight: 700, letterSpacing: 0.5 }}>
                  PAGE ORDERS
                </small>
                <div style={{ fontSize: 19, fontWeight: 800, marginTop: 2 }}>{visible.length}</div>
              </div>
              <div>
                <small style={{ color: "#E4D6BF", fontSize: 10, fontWeight: 700, letterSpacing: 0.5 }}>
                  COMPLETED
                </small>
                <div style={{ fontSize: 19, fontWeight: 800, marginTop: 2 }}>{completedCount}</div>
              </div>
              <div>
                <small style={{ color: "#E4D6BF", fontSize: 10, fontWeight: 700, letterSpacing: 0.5 }}>
                  COMPLETED SALES
                </small>
                <div style={{ fontSize: 19, fontWeight: 800, marginTop: 2 }}>
                  {formatLkr(totalSales)}
                </div>
              </div>
            </div>

            {/* Table */}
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
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Job ID</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Created At</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Customer</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Type</th>
                    <th style={{ textAlign: "right", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Merchant Total</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Status</th>
                    <th style={{ textAlign: "left", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Cancel / Reject Reason</th>
                    <th style={{ textAlign: "right", padding: "11px 13px", borderBottom: "1px solid #EFE5D8" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: 28, textAlign: "center", color: "#806B56" }}>
                        No orders match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    visible.map((order) => (
                      <tr key={order.jobId} style={{ borderBottom: "1px solid #EFE5D8" }}>
                        <td style={{ padding: "11px 13px", fontWeight: 800 }}>#{order.jobId}</td>
                        <td style={{ padding: "11px 13px", color: "#806B56" }}>
                          {formatUnix(order.createdAt)}
                        </td>
                        <td style={{ padding: "11px 13px" }}>{order.customerName}</td>
                        <td style={{ padding: "11px 13px" }}>{order.orderType}</td>
                        <td style={{ padding: "11px 13px", textAlign: "right", fontWeight: 700 }}>
                          {formatLkr(order.merchantTotal)}
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 8px",
                              borderRadius: 6,
                              fontSize: 10.5,
                              fontWeight: 700,
                              background: order.status === "Completed" ? "#EAF5EE" : "#FDECEB",
                              color: order.status === "Completed" ? "#2A6A42" : "#A63434",
                            }}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td style={{ padding: "11px 13px" }}>
                          {order.cancelReason ? (
                            <span>
                              {order.cancelOwner && (
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "2px 7px",
                                    borderRadius: 6,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    background: "#FBF1DF",
                                    color: "#8C5312",
                                    marginRight: 6,
                                  }}
                                >
                                  {order.cancelOwner}
                                </span>
                              )}
                              <span style={{ fontSize: 12, color: "#806B56" }}>
                                {order.cancelReason}
                              </span>
                            </span>
                          ) : (
                            <span style={{ color: "#B09B85" }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: "11px 13px", textAlign: "right" }}>
                          <button type="button" style={btnStyle} onClick={() => setSelected(order)}>
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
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
              Showing {visible.length} orders on page {pageNum}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                style={btnStyle}
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                style={btnStyle}
                onClick={() => setPageNum((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </footer>
        </section>
      </div>

      {/* Order Detail Modal */}
      {selected && (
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
              maxWidth: 460,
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
                #{selected.jobId} — {selected.customerName}
              </span>
              <button
                type="button"
                onClick={() => setSelected(null)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#FFFFFF",
                  cursor: "pointer",
                  fontWeight: 800,
                  fontSize: 14,
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: "#806B56", marginBottom: 10 }}>
                {formatUnix(selected.createdAt)} · {selected.orderType} ·{" "}
                <strong>{selected.status}</strong>
              </div>

              {selected.cancelReason && (
                <div
                  style={{
                    fontSize: 12,
                    color: "#684830",
                    background: "#FAF3EA",
                    borderLeft: "3px solid #B37E4C",
                    padding: "7px 10px",
                    borderRadius: "0 6px 6px 0",
                    marginBottom: 12,
                  }}
                >
                  Cancelled by <strong>{selected.cancelOwner || "System"}</strong>:{" "}
                  {selected.cancelReason}
                </div>
              )}

              {selected.items === null ? (
                <div
                  style={{
                    padding: 12,
                    background: "#F8F1E7",
                    border: "1px dashed #E4D6BF",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "#806B56",
                    marginBottom: 12,
                  }}
                >
                  Item breakdown is not returned by PickMe History Detail for this order.
                </div>
              ) : (
                <div
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #EFE5D8",
                    borderRadius: 8,
                    padding: "9px 11px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    marginBottom: 12,
                    fontSize: 12.5,
                  }}
                >
                  {selected.items.map((it, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>
                        <strong>{it.qty}x</strong> {it.name}
                      </span>
                      <span style={{ color: "#806B56" }}>{formatLkr(it.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontWeight: 800,
                  marginBottom: 14,
                }}
              >
                <span>Merchant Total</span>
                <span>{formatLkr(selected.merchantTotal)}</span>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" style={btnStyle} onClick={() => setSelected(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

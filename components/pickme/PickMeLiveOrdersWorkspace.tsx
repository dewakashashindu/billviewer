"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

type OrderStage = "incoming" | "preparing" | "ready";
type RiderStage = "assigned" | "arrived" | "picked_up";

interface PickMeOrderItem {
  name: string;
  qty: number;
  amount: number;
}

interface PickMeLiveOrder {
  jobId: string;
  customerName: string;
  customerPhone: string;
  orderType: "Delivery" | "Self Pickup";
  stage: OrderStage;
  secondsLeft: number;
  prepTimeMins: number;
  extendedInIncoming: boolean;
  extendedCount: number;
  autoAccepted: boolean;
  isCustom: boolean;
  vehicleType?: "Bike Pooling" | "Dedicated Bike" | "Tuk";
  rider?: { name: string; phone: string };
  riderStage?: RiderStage;
  deliveryNote?: string;
  total: number;
  items: PickMeOrderItem[];
}

const INITIAL_ORDERS: PickMeLiveOrder[] = [
  {
    jobId: "PM-90455",
    customerName: "Kasun Perera",
    customerPhone: "+94 77 412 8890",
    orderType: "Delivery",
    stage: "incoming",
    secondsLeft: 162,
    prepTimeMins: 15,
    extendedInIncoming: false,
    extendedCount: 0,
    autoAccepted: false,
    isCustom: false,
    deliveryNote: "Ring the bell at the green gate, less spicy please.",
    total: 4650,
    items: [
      { name: "Crispy Chicken Burger", qty: 2, amount: 3700 },
      { name: "Iced Caramel Latte", qty: 1, amount: 950 },
    ],
  },
  {
    jobId: "PM-90456",
    customerName: "Nimali Silva",
    customerPhone: "+94 71 908 3312",
    orderType: "Self Pickup",
    stage: "incoming",
    secondsLeft: 54,
    prepTimeMins: 20,
    extendedInIncoming: false,
    extendedCount: 0,
    autoAccepted: false,
    isCustom: false,
    total: 3650,
    items: [
      { name: "Seafood Fried Rice (L)", qty: 1, amount: 2400 },
      { name: "Chocolate Lava Cake", qty: 1, amount: 1250 },
    ],
  },
  {
    jobId: "PM-90451",
    customerName: "Dilshan Fernando",
    customerPhone: "+94 76 551 0041",
    orderType: "Delivery",
    stage: "preparing",
    secondsLeft: 0,
    prepTimeMins: 15,
    extendedInIncoming: false,
    extendedCount: 1,
    autoAccepted: true,
    isCustom: false,
    vehicleType: "Dedicated Bike",
    rider: { name: "Chamara K.", phone: "+94 77 889 1122" },
    total: 10900,
    items: [
      { name: "Seafood Fried Rice (L)", qty: 3, amount: 7200 },
      { name: "Crispy Chicken Burger", qty: 2, amount: 3700 },
    ],
  },
  {
    jobId: "PM-90452",
    customerName: "Anushka Dias",
    customerPhone: "+94 77 334 9901",
    orderType: "Delivery",
    stage: "preparing",
    secondsLeft: 0,
    prepTimeMins: 25,
    extendedInIncoming: true,
    extendedCount: 1,
    autoAccepted: false,
    isCustom: true,
    vehicleType: "Bike Pooling",
    deliveryNote: "Custom seafood platter — confirm final weight price before ready.",
    total: 5200,
    items: [{ name: "Custom Seafood Platter", qty: 1, amount: 5200 }],
  },
  {
    jobId: "PM-90449",
    customerName: "Tharindu Jayasinghe",
    customerPhone: "+94 77 204 7711",
    orderType: "Delivery",
    stage: "ready",
    secondsLeft: 0,
    prepTimeMins: 0,
    extendedInIncoming: false,
    extendedCount: 0,
    autoAccepted: false,
    isCustom: false,
    rider: { name: "Ruwan S.", phone: "+94 71 445 6600" },
    riderStage: "arrived",
    total: 1850,
    items: [{ name: "Crispy Chicken Burger", qty: 1, amount: 1850 }],
  },
  {
    jobId: "PM-90448",
    customerName: "Kavindi Perera",
    customerPhone: "+94 76 119 4520",
    orderType: "Self Pickup",
    stage: "ready",
    secondsLeft: 0,
    prepTimeMins: 0,
    extendedInIncoming: false,
    extendedCount: 0,
    autoAccepted: false,
    isCustom: false,
    total: 2400,
    items: [{ name: "Seafood Fried Rice (L)", qty: 1, amount: 2400 }],
  },
];

const REJECT_REASONS = [
  { id: 1, label: "Item out of stock" },
  { id: 2, label: "Kitchen too busy" },
  { id: 3, label: "Outlet closing soon" },
  { id: 4, label: "Unable to fulfill special instructions" },
];

const CANCEL_REASONS = [
  { id: 1, label: "Item ran out during preparation" },
  { id: 2, label: "Kitchen equipment issue" },
  { id: 3, label: "Customer requested cancellation" },
];

const btnBase: CSSProperties = {
  height: 30,
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid #E4D6BF",
  background: "#FFFFFF",
  color: "#45301D",
  fontWeight: 700,
  fontSize: 11.5,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 5,
};

const btnPrimary: CSSProperties = {
  ...btnBase,
  background: "#684830",
  borderColor: "#684830",
  color: "#FFFFFF",
};

const btnOk: CSSProperties = {
  ...btnBase,
  background: "#2A6A42",
  borderColor: "#2A6A42",
  color: "#FFFFFF",
};

const btnDanger: CSSProperties = {
  ...btnBase,
  color: "#A63434",
  borderColor: "#EBC8C5",
  background: "#FFF8F7",
};

const selectSm: CSSProperties = {
  height: 30,
  padding: "0 8px",
  border: "1px solid #E4D6BF",
  borderRadius: 8,
  background: "#FFFFFF",
  color: "#45301D",
  fontSize: 11.5,
  fontWeight: 600,
  fontFamily: "inherit",
};

function formatLkr(amount: number) {
  return `LKR ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function IconClock() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function IconPhone() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function IconRider() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="18.5" cy="17.5" r="3.5" />
      <circle cx="5.5" cy="17.5" r="3.5" />
      <path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h3" />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function IconBolt() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

export default function PickMeLiveOrdersWorkspace() {
  const [orders, setOrders] = useState<PickMeLiveOrder[]>(INITIAL_ORDERS);
  const [outletOnline, setOutletOnline] = useState(true);
  const [search, setSearch] = useState("");
  const [mobileTab, setMobileTab] = useState<OrderStage>("incoming");
  const [reasonModal, setReasonModal] = useState<{ jobId: string; kind: "reject" | "cancel" } | null>(null);
  const [reasonId, setReasonId] = useState<number>(1);
  const [customReadyTarget, setCustomReadyTarget] = useState<PickMeLiveOrder | null>(null);
  const [customSubtotal, setCustomSubtotal] = useState<string>("");
  const [notice, setNotice] = useState("");

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? "" : prev)), 2500);
  }

  useEffect(() => {
    const timer = window.setInterval(() => {
      setOrders((prev) =>
        prev.map((o) =>
          o.stage === "incoming" && o.secondsLeft > 0
            ? { ...o, secondsLeft: o.secondsLeft - 1 }
            : o
        )
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.jobId.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.items.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [orders, search]);

  const incoming = filtered.filter((o) => o.stage === "incoming");
  const preparing = filtered.filter((o) => o.stage === "preparing");
  const ready = filtered.filter((o) => o.stage === "ready");

  function acceptOrder(jobId: string) {
    setOrders((prev) =>
      prev.map((o) => (o.jobId === jobId ? { ...o, stage: "preparing" } : o))
    );
    showNotice(`Order #${jobId} accepted`);
  }

  function adjustPrep(jobId: string, delta: number) {
    const target = orders.find((o) => o.jobId === jobId);
    if (!target) return;
    if (delta < 0 && target.prepTimeMins + delta < 10) {
      showNotice("Minimum prep time is 10 mins");
      return;
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.jobId === jobId
          ? {
              ...o,
              prepTimeMins: o.prepTimeMins + delta,
              extendedInIncoming: o.stage === "incoming" ? true : o.extendedInIncoming,
              extendedCount: o.stage === "preparing" ? o.extendedCount + 1 : o.extendedCount,
            }
          : o
      )
    );
    showNotice(`Prep time updated to ${target.prepTimeMins + delta} min`);
  }

  function handleMarkReady(order: PickMeLiveOrder) {
    if (order.isCustom) {
      setCustomReadyTarget(order);
      setCustomSubtotal(String(order.total));
      return;
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.jobId === order.jobId
          ? {
              ...o,
              stage: "ready",
              riderStage: o.orderType === "Delivery" ? "assigned" : undefined,
            }
          : o
      )
    );
    showNotice(`Order #${order.jobId} marked Ready`);
  }

  function confirmCustomReady() {
    if (!customReadyTarget) return;
    const val = Number(customSubtotal);
    if (!Number.isFinite(val) || val <= 0) {
      showNotice("Enter a valid subtotal amount");
      return;
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.jobId === customReadyTarget.jobId
          ? {
              ...o,
              total: val,
              stage: "ready",
              riderStage: o.orderType === "Delivery" ? "assigned" : undefined,
            }
          : o
      )
    );
    showNotice(`Updated subtotal & marked #${customReadyTarget.jobId} Ready`);
    setCustomReadyTarget(null);
  }

  function handoverSelfPickup(jobId: string) {
    setOrders((prev) => prev.filter((o) => o.jobId !== jobId));
    showNotice(`Self Pickup #${jobId} handed to customer`);
  }

  function openReasonModal(jobId: string, kind: "reject" | "cancel") {
    setReasonModal({ jobId, kind });
    setReasonId(1);
  }

  function confirmReason() {
    if (!reasonModal) return;
    setOrders((prev) => prev.filter((o) => o.jobId !== reasonModal.jobId));
    showNotice(
      `${reasonModal.kind === "reject" ? "Rejected" : "Cancelled"} #${reasonModal.jobId}`
    );
    setReasonModal(null);
  }

  function updateVehicle(jobId: string, vehicleType: "Bike Pooling" | "Dedicated Bike" | "Tuk") {
    setOrders((prev) =>
      prev.map((o) => (o.jobId === jobId ? { ...o, vehicleType } : o))
    );
    showNotice(`Vehicle updated to ${vehicleType} for #${jobId}`);
  }

  const columns: {
    key: OrderStage;
    title: string;
    headerBg: string;
    list: PickMeLiveOrder[];
  }[] = [
    {
      key: "incoming",
      title: "INCOMING",
      headerBg: "linear-gradient(105deg, #7E2A2A, #A63434)",
      list: incoming,
    },
    {
      key: "preparing",
      title: "PREPARING",
      headerBg: "linear-gradient(105deg, #45301D, #684830)",
      list: preparing,
    },
    {
      key: "ready",
      title: "READY FOR PICKUP",
      headerBg: "linear-gradient(105deg, #215535, #2A6A42)",
      list: ready,
    },
  ];

  const activeReasons = reasonModal?.kind === "cancel" ? CANCEL_REASONS : REJECT_REASONS;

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
              Live Orders
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 12.5,
                color: "#806B56",
                display: "flex",
                alignItems: "center",
                gap: 7,
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: outletOnline ? "#2A6A42" : "#A63434",
                  display: "inline-block",
                }}
              />
              {outletOnline
                ? "Real-time webhook sync active"
                : "Outlet is offline — new PickMe orders paused"}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input
              aria-label="Search live orders"
              placeholder="Search Job ID or customer…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                height: 34,
                width: 210,
                padding: "0 10px",
                border: "1px solid #E4D6BF",
                borderRadius: 8,
                background: "#FFFFFF",
                color: "#45301D",
                font: "inherit",
                fontSize: 12.5,
              }}
            />

            {/* Outlet Online/Offline Toggle */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "5px 12px",
                borderRadius: 9,
                border: "1px solid #E4D6BF",
                background: "#FFFFFF",
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 800 }}>
                  {outletOnline ? "Outlet Online" : "Outlet Offline"}
                </div>
                <div style={{ fontSize: 10.5, color: "#806B56" }}>
                  {outletOnline ? "Accepting PickMe orders" : "Paused"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={outletOnline}
                aria-label="Toggle PickMe outlet online status"
                onClick={() => {
                  const next = !outletOnline;
                  setOutletOnline(next);
                  showNotice(next ? "Outlet set to Online" : "Outlet set to Offline");
                }}
                style={{
                  width: 36,
                  height: 20,
                  borderRadius: 99,
                  border: "none",
                  background: outletOnline ? "#2A6A42" : "#D6C7B2",
                  position: "relative",
                  cursor: "pointer",
                  padding: 0,
                  transition: "background 0.2s",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 3,
                    left: outletOnline ? 19 : 3,
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    background: "#FFFFFF",
                    transition: "left 0.2s",
                  }}
                />
              </button>
            </div>

            <button
              type="button"
              style={{ ...btnPrimary, height: 34, padding: "0 13px", fontSize: 12 }}
              onClick={() => showNotice("Orders refreshed")}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
              Refresh
            </button>
          </div>
        </div>

        {/* Mobile / Narrow Screen Stage Tabs */}
        <div className="pm-mobile-tabs" role="tablist" aria-label="Order stages">
          {columns.map((col) => {
            const isActive = mobileTab === col.key;
            const shortLabel =
              col.key === "incoming"
                ? "Incoming"
                : col.key === "preparing"
                  ? "Preparing"
                  : "Ready";
            return (
              <button
                key={col.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setMobileTab(col.key)}
                style={{
                  flex: 1,
                  border: 0,
                  borderRadius: 8,
                  padding: "9px 8px",
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  background: isActive ? "#684830" : "transparent",
                  color: isActive ? "#FFFFFF" : "#806B56",
                  transition: "background 0.15s, color 0.15s",
                }}
              >
                <span>{shortLabel}</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    padding: "1px 6px",
                    borderRadius: 99,
                    background: isActive
                      ? "rgba(255,255,255,0.22)"
                      : col.key === "incoming"
                        ? "#FDECEB"
                        : "#EFE2CF",
                    color: isActive
                      ? "#FFFFFF"
                      : col.key === "incoming"
                        ? "#A63434"
                        : "#684830",
                  }}
                >
                  {col.list.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3-Column Live Board (Desktop: 3 columns, Mobile: Active tab only) */}
        <div className="pm-board">
          {columns.map((col) => (
            <section
              key={col.key}
              className={mobileTab !== col.key ? "pm-col-hidden-mobile" : undefined}
              style={{
                background: "#F4EADB",
                border: "1px solid #E4D6BF",
                borderRadius: 12,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                minHeight: 460,
              }}
            >
              <header
                style={{
                  padding: "12px 15px",
                  background: col.headerBg,
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontWeight: 800,
                  fontSize: 11.5,
                  letterSpacing: 0.7,
                }}
              >
                <span>{col.title}</span>
                <span
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    padding: "2px 9px",
                    borderRadius: 99,
                    fontSize: 11,
                  }}
                >
                  {col.list.length}
                </span>
              </header>

              <div
                style={{
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  flex: 1,
                }}
              >
                {col.list.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "36px 12px",
                      color: "#9B856E",
                      fontSize: 12,
                    }}
                  >
                    No orders in this stage
                  </div>
                ) : (
                  col.list.map((order) => {
                    const canExtend =
                      order.stage === "incoming"
                        ? !order.extendedInIncoming
                        : !order.extendedInIncoming && order.extendedCount < 2;

                    return (
                      <article
                        key={order.jobId}
                        style={{
                          background: "#FFFFFF",
                          border: "1px solid #E4D6BF",
                          borderRadius: 10,
                          padding: 14,
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          boxShadow: "0 1px 3px rgba(69, 48, 29, 0.05)",
                        }}
                      >
                        {/* Top Row */}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: 8,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                              #{order.jobId}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: "#806B56",
                                marginTop: 3,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                flexWrap: "wrap",
                              }}
                            >
                              <span>{order.customerName}</span>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                }}
                              >
                                <IconPhone /> {order.customerPhone}
                              </span>
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              flexWrap: "wrap",
                              justifyContent: "flex-end",
                            }}
                          >
                            <span
                              style={{
                                padding: "3px 8px",
                                borderRadius: 6,
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: "#F8F1E7",
                                color: "#684830",
                                border: "1px solid #E4D6BF",
                              }}
                            >
                              {order.orderType}
                            </span>
                            {order.autoAccepted && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  background: "#EAF5EE",
                                  color: "#2A6A42",
                                }}
                              >
                                <IconBolt /> Auto Accepted
                              </span>
                            )}
                            {order.isCustom && (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  background: "#FBF1DF",
                                  color: "#8C5312",
                                }}
                              >
                                Custom Total
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 3-Min Countdown Timer */}
                        {order.stage === "incoming" && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "7px 10px",
                              borderRadius: 7,
                              fontSize: 11.5,
                              fontWeight: 700,
                              fontVariantNumeric: "tabular-nums",
                              background: order.secondsLeft <= 60 ? "#FDECEB" : "#FBF1DF",
                              color: order.secondsLeft <= 60 ? "#A63434" : "#8C5312",
                              border: `1px solid ${order.secondsLeft <= 60 ? "#EBC8C5" : "#ECD8B4"}`,
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <IconClock /> Accept within
                            </span>
                            <span>{formatCountdown(order.secondsLeft)}</span>
                          </div>
                        )}

                        {/* Items */}
                        <div
                          style={{
                            background: "#FCF7F3",
                            border: "1px solid #EFE5D8",
                            borderRadius: 8,
                            padding: "9px 11px",
                            display: "flex",
                            flexDirection: "column",
                            gap: 5,
                            fontSize: 12.5,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {order.items.map((item, idx) => (
                            <div
                              key={idx}
                              style={{ display: "flex", justifyContent: "space-between", gap: 10 }}
                            >
                              <span>
                                <strong>{item.qty}x</strong> {item.name}
                              </span>
                              <span style={{ color: "#806B56", whiteSpace: "nowrap" }}>
                                {formatLkr(item.amount)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Delivery Note */}
                        {order.deliveryNote && (
                          <div
                            style={{
                              fontSize: 11.5,
                              color: "#684830",
                              background: "#FAF3EA",
                              borderLeft: "3px solid #B37E4C",
                              padding: "6px 9px",
                              borderRadius: "0 6px 6px 0",
                            }}
                          >
                            <strong>Note:</strong> {order.deliveryNote}
                          </div>
                        )}

                        {/* Rider Info */}
                        {order.rider && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              fontSize: 11.5,
                              color: "#806B56",
                              padding: "6px 9px",
                              background: "#F8F1E7",
                              borderRadius: 7,
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                              <IconRider /> <strong>{order.rider.name}</strong>
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <IconPhone /> {order.rider.phone}
                            </span>
                          </div>
                        )}

                        {/* Read-only Rider Stepper (Delivery Ready) */}
                        {order.stage === "ready" && order.orderType === "Delivery" && (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(3, 1fr)",
                              gap: 6,
                            }}
                          >
                            {(["assigned", "arrived", "picked_up"] as RiderStage[]).map(
                              (st, i) => {
                                const orderIdx =
                                  order.riderStage === "picked_up"
                                    ? 2
                                    : order.riderStage === "arrived"
                                      ? 1
                                      : 0;
                                const isDone = i < orderIdx;
                                const isCurrent = i === orderIdx;
                                return (
                                  <div
                                    key={st}
                                    style={{
                                      padding: "5px 6px",
                                      borderRadius: 6,
                                      textAlign: "center",
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      background: isCurrent
                                        ? "#684830"
                                        : isDone
                                          ? "#EAF5EE"
                                          : "#F8F1E7",
                                      color: isCurrent
                                        ? "#FFFFFF"
                                        : isDone
                                          ? "#2A6A42"
                                          : "#9B856E",
                                      border: `1px solid ${
                                        isCurrent
                                          ? "#684830"
                                          : isDone
                                            ? "#CBE5D4"
                                            : "#EFE5D8"
                                      }`,
                                    }}
                                  >
                                    {st === "assigned"
                                      ? "Assigned"
                                      : st === "arrived"
                                        ? "Arrived"
                                        : "Picked Up"}
                                  </div>
                                );
                              }
                            )}
                          </div>
                        )}

                        {/* Footer Total */}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            paddingTop: 8,
                            borderTop: "1px dashed #E4D6BF",
                            fontSize: 12.5,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <span style={{ color: "#806B56", fontWeight: 600 }}>
                            {order.stage === "ready"
                              ? "Ready"
                              : `Prep: ${order.prepTimeMins} min`}
                          </span>
                          <strong>{formatLkr(order.total)}</strong>
                        </div>

                        {/* Actions */}
                        {order.stage === "incoming" && (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              style={{ ...btnOk, flex: 1 }}
                              onClick={() => acceptOrder(order.jobId)}
                            >
                              <IconCheck /> Accept
                            </button>
                            <select
                              aria-label="Adjust prep time"
                              disabled={!canExtend}
                              defaultValue=""
                              style={{ ...selectSm, opacity: canExtend ? 1 : 0.48 }}
                              onChange={(e) => {
                                if (e.target.value) {
                                  adjustPrep(order.jobId, Number(e.target.value));
                                  e.target.value = "";
                                }
                              }}
                            >
                              <option value="">{canExtend ? "Prep ±" : "Extended"}</option>
                              <option value="5">+5 min</option>
                              <option value="10">+10 min</option>
                              <option value="15">+15 min</option>
                              <option value="-5">-5 min</option>
                            </select>
                            <button
                              type="button"
                              style={btnDanger}
                              onClick={() => openReasonModal(order.jobId, "reject")}
                            >
                              Reject
                            </button>
                          </div>
                        )}

                        {order.stage === "preparing" && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                style={{ ...btnPrimary, flex: 1 }}
                                onClick={() => handleMarkReady(order)}
                              >
                                <IconCheck /> Mark Ready
                              </button>
                              <button
                                type="button"
                                style={btnDanger}
                                onClick={() => openReasonModal(order.jobId, "cancel")}
                              >
                                Cancel
                              </button>
                            </div>
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr",
                                gap: 6,
                              }}
                            >
                              <select
                                aria-label="Extend prep time"
                                disabled={!canExtend}
                                defaultValue=""
                                style={{ ...selectSm, opacity: canExtend ? 1 : 0.48 }}
                                onChange={(e) => {
                                  if (e.target.value) {
                                    adjustPrep(order.jobId, Number(e.target.value));
                                    e.target.value = "";
                                  }
                                }}
                              >
                                <option value="">
                                  {canExtend
                                    ? `Extend Prep (${order.extendedCount}/2)`
                                    : "Extend Locked"}
                                </option>
                                <option value="5">+5 min</option>
                                <option value="10">+10 min</option>
                                <option value="15">+15 min</option>
                                <option value="-5">-5 min</option>
                              </select>
                              {order.orderType === "Delivery" ? (
                                <select
                                  aria-label="Vehicle type for large order"
                                  value={order.vehicleType || "Bike Pooling"}
                                  style={selectSm}
                                  onChange={(e) =>
                                    updateVehicle(
                                      order.jobId,
                                      e.target.value as
                                        | "Bike Pooling"
                                        | "Dedicated Bike"
                                        | "Tuk"
                                    )
                                  }
                                >
                                  <option value="Bike Pooling">Bike Pooling</option>
                                  <option value="Dedicated Bike">Dedicated Bike</option>
                                  <option value="Tuk">Tuk (Large)</option>
                                </select>
                              ) : (
                                <div />
                              )}
                            </div>
                          </div>
                        )}

                        {order.stage === "ready" &&
                          (order.orderType === "Self Pickup" ? (
                            <button
                              type="button"
                              style={{ ...btnOk, width: "100%" }}
                              onClick={() => handoverSelfPickup(order.jobId)}
                            >
                              <IconCheck /> Handed to Customer
                            </button>
                          ) : (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: "#806B56",
                                textAlign: "center",
                                padding: "4px 0",
                              }}
                            >
                              Waiting for rider pickup confirmation
                            </div>
                          ))}
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* Reject / Cancel Reason Modal */}
      {reasonModal && (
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
              maxWidth: 420,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "13px 16px",
                background: "linear-gradient(105deg, #45301D, #684830)",
                color: "#FFFFFF",
                fontWeight: 800,
                fontSize: 14,
              }}
            >
              {reasonModal.kind === "reject"
                ? `Reject Order #${reasonModal.jobId}`
                : `Cancel Order #${reasonModal.jobId}`}
            </div>
            <div style={{ padding: 16 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#806B56",
                  marginBottom: 6,
                }}
              >
                {reasonModal.kind === "reject" ? "REJECTION REASON" : "CANCELLATION REASON"}
              </label>
              <select
                value={reasonId}
                onChange={(e) => setReasonId(Number(e.target.value))}
                style={{
                  width: "100%",
                  height: 36,
                  padding: "0 10px",
                  border: "1px solid #E4D6BF",
                  borderRadius: 8,
                  background: "#FFFFFF",
                  color: "#45301D",
                  font: "inherit",
                  marginBottom: 16,
                }}
              >
                {activeReasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" style={btnBase} onClick={() => setReasonModal(null)}>
                  Cancel
                </button>
                <button type="button" style={btnDanger} onClick={confirmReason}>
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Order Subtotal Modal */}
      {customReadyTarget && (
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
              maxWidth: 420,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "13px 16px",
                background: "linear-gradient(105deg, #45301D, #684830)",
                color: "#FFFFFF",
                fontWeight: 800,
                fontSize: 14,
              }}
            >
              Custom Order #{customReadyTarget.jobId} — Subtotal
            </div>
            <div style={{ padding: 16 }}>
              <p style={{ fontSize: 12, color: "#806B56", margin: "0 0 12px" }}>
                Enter the final subtotal for this custom order before marking it Ready.
              </p>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#806B56",
                  marginBottom: 6,
                }}
              >
                SUBTOTAL (LKR)
              </label>
              <input
                type="number"
                value={customSubtotal}
                onChange={(e) => setCustomSubtotal(e.target.value)}
                style={{
                  width: "100%",
                  height: 36,
                  padding: "0 10px",
                  border: "1px solid #E4D6BF",
                  borderRadius: 8,
                  background: "#FFFFFF",
                  color: "#45301D",
                  font: "inherit",
                  marginBottom: 16,
                }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  style={btnBase}
                  onClick={() => setCustomReadyTarget(null)}
                >
                  Cancel
                </button>
                <button type="button" style={btnPrimary} onClick={confirmCustomReady}>
                  Save &amp; Mark Ready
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

      <style>{`
        .pm-mobile-tabs {
          display: none;
          gap: 5px;
          border: 1px solid #E4D6BF;
          padding: 5px;
          background: #F4EAD9;
          border-radius: 11px;
          margin-bottom: 14px;
        }
        .pm-board {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 1120px) {
          .pm-mobile-tabs {
            display: flex;
          }
          .pm-board {
            grid-template-columns: 1fr;
          }
          .pm-col-hidden-mobile {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}

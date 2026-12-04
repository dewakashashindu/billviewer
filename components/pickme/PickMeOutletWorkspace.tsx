"use client";

import { useState } from "react";

const REJECT_REASONS = [
  "Item out of stock",
  "Kitchen too busy",
  "Outlet closing soon",
  "Unable to fulfill special instructions",
];

const CANCEL_REASONS = [
  "Item ran out during preparation",
  "Kitchen equipment issue",
  "Customer requested cancellation",
];

export default function PickMeOutletWorkspace() {
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState("");

  // Read-only from GET restaurant/profile
  const autoAcceptEnabled = false;

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? "" : prev)), 2400);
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
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        {/* Header */}
        <div
          style={{
            marginBottom: 18,
            paddingBottom: 14,
            borderBottom: "1px solid #E4D6BF",
          }}
        >
          <small style={{ color: "#9B856E", letterSpacing: 1.4, fontSize: 10, fontWeight: 800 }}>
            RESTAURANT · PICKME
          </small>
          <h1 style={{ margin: "4px 0 3px", fontSize: 22, fontWeight: 800 }}>
            Outlet Status &amp; Profile
          </h1>
          <p style={{ margin: 0, fontSize: 12.5, color: "#806B56" }}>
            Toggle PickMe outlet availability and view synced outlet profile, vehicle capacities, and reason lists.
          </p>
        </div>

        {/* Offline Warning Banner */}
        {!online && (
          <div
            role="alert"
            style={{
              padding: "11px 14px",
              borderRadius: 9,
              background: "#FDECEB",
              border: "1px solid #EBC8C5",
              color: "#A63434",
              fontSize: 12.5,
              fontWeight: 600,
              marginBottom: 16,
            }}
          >
            Outlet is currently OFFLINE — PickMe customers cannot place new orders until you switch back Online.
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, marginBottom: 16 }}>
          {/* Online / Offline Control */}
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
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Outlet Availability</h2>
              <span
                style={{
                  padding: "3px 9px",
                  borderRadius: 6,
                  fontSize: 10.5,
                  fontWeight: 700,
                  background: online ? "#EAF5EE" : "#FDECEB",
                  color: online ? "#2A6A42" : "#A63434",
                }}
              >
                {online ? "Online" : "Offline"}
              </span>
            </header>

            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE5D8",
                  borderRadius: 9,
                  padding: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>
                    {online ? "Accepting PickMe Orders" : "Outlet Paused"}
                  </div>
                  <div style={{ fontSize: 12, color: "#806B56", marginTop: 3 }}>
                    {online
                      ? "Customers can browse your menu and place orders."
                      : "New PickMe orders are paused while offline."}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={online}
                  aria-label="Toggle outlet online status"
                  onClick={() => {
                    const next = !online;
                    setOnline(next);
                    showNotice(next ? "Outlet set to Online" : "Outlet set to Offline");
                  }}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 99,
                    border: "none",
                    background: online ? "#2A6A42" : "#D6C7B2",
                    position: "relative",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      position: "absolute",
                      top: 3,
                      left: online ? 23 : 3,
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      background: "#FFFFFF",
                      transition: "left 0.2s",
                    }}
                  />
                </button>
              </div>

              {/* Auto-Accept (Read-Only) */}
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE5D8",
                  borderRadius: 9,
                  padding: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>Auto-Accept Status (Read-Only)</div>
                  <div style={{ fontSize: 11.5, color: "#806B56", marginTop: 2 }}>
                    Managed via PickMe Merchant Portal.
                  </div>
                </div>
                <span
                  style={{
                    padding: "3px 9px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    background: autoAcceptEnabled ? "#EAF5EE" : "#F4EADB",
                    color: autoAcceptEnabled ? "#2A6A42" : "#806B56",
                  }}
                >
                  {autoAcceptEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>

              {/* Delivery Vehicle Capacities */}
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE5D8",
                  borderRadius: 9,
                  padding: 14,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: "#806B56", marginBottom: 8 }}>
                  ASSIGNED DELIVERY VEHICLES (CAPACITY TYPES)
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {["Bike Pooling", "Dedicated Bike", "Tuk (Large Order)"].map((cap) => (
                    <span
                      key={cap}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: "#F8F1E7",
                        color: "#684830",
                        border: "1px solid #E4D6BF",
                      }}
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Outlet Profile (Read-Only) */}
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
              }}
            >
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Outlet Profile (Read-Only)</h2>
            </header>

            <div style={{ padding: 18 }}>
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE5D8",
                  borderRadius: 9,
                  padding: 14,
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 12,
                  fontSize: 12.5,
                }}
              >
                <div>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>OUTLET NAME</small>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>Mila Mirissa</div>
                </div>
                <div>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>MERCHANT ID</small>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>PM-MRC-4092</div>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>ADDRESS</small>
                  <div style={{ marginTop: 2 }}>Beachside Road, Mirissa, Sri Lanka</div>
                </div>
                <div>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>PHONE</small>
                  <div style={{ marginTop: 2 }}>+94 41 225 4890</div>
                </div>
                <div>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>CURRENCY &amp; RATING</small>
                  <div style={{ marginTop: 2 }}>LKR · 4.8 / 5.0</div>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>OPENING HOURS</small>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>Daily · 08:00 AM – 10:30 PM</div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Reject & Cancel Reasons Reference (Read-Only) */}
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
              padding: "13px 18px",
              background: "linear-gradient(105deg, #45301D, #684830)",
              color: "#FFFFFF",
            }}
          >
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
              Reject &amp; Cancel Reasons (Reference)
            </h2>
          </header>
          <div
            style={{
              padding: 16,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 14,
            }}
          >
            <div style={{ background: "#FFFFFF", border: "1px solid #EFE5D8", borderRadius: 9, padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#806B56", marginBottom: 8 }}>
                REJECT REASONS (INCOMING ORDERS)
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: "flex", flexDirection: "column", gap: 5 }}>
                {REJECT_REASONS.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
            <div style={{ background: "#FFFFFF", border: "1px solid #EFE5D8", borderRadius: 9, padding: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#806B56", marginBottom: 8 }}>
                CANCEL REASONS (PREPARING ORDERS)
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: "flex", flexDirection: "column", gap: 5 }}>
                {CANCEL_REASONS.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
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

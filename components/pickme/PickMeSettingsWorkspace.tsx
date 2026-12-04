"use client";

import { useState } from "react";
import type { CSSProperties } from "react";

interface WebhookEventDef {
  key: string;
  mandatory?: boolean;
}

const WEBHOOK_EVENTS: WebhookEventDef[] = [
  { key: "NOTIFICATION_EVENT", mandatory: true },
  { key: "CANCELLATION_EVENT", mandatory: true },
  { key: "TIMEOUT_EVENT", mandatory: true },
  { key: "PREPARE_TIME_EXPIRY_EVENT" },
  { key: "ASSIGNED_EVENT" },
  { key: "ARRIVAL_EVENT" },
  { key: "PICKUP_EVENT" },
  { key: "COMPLETION_EVENT" },
  { key: "AUTO_ACCEPTANCE_EVENT" },
];

const SAMPLE_LOGS = [
  { time: "11:08 AM", event: "NOTIFICATION_EVENT", jobId: "#PM-90455", status: "200 OK" },
  { time: "11:02 AM", event: "ASSIGNED_EVENT", jobId: "#PM-90451", status: "200 OK" },
  { time: "10:55 AM", event: "PICKUP_EVENT", jobId: "#PM-90449", status: "200 OK" },
];

const inputStyle: CSSProperties = {
  width: "100%",
  height: 36,
  padding: "0 10px",
  border: "1px solid #E4D6BF",
  borderRadius: 8,
  background: "#FFFFFF",
  color: "#45301D",
  font: "inherit",
  fontSize: 12.5,
  marginTop: 5,
};

const btnPrimary: CSSProperties = {
  height: 34,
  padding: "0 14px",
  borderRadius: 8,
  border: "1px solid #684830",
  background: "#684830",
  color: "#FFFFFF",
  fontWeight: 700,
  fontSize: 12,
  cursor: "pointer",
};

const btnSecondary: CSSProperties = {
  height: 34,
  padding: "0 14px",
  borderRadius: 8,
  border: "1px solid #E4D6BF",
  background: "#FFFFFF",
  color: "#45301D",
  fontWeight: 700,
  fontSize: 12,
  cursor: "pointer",
};

export default function PickMeSettingsWorkspace() {
  const [webhookUrl, setWebhookUrl] = useState("https://your-domain.com/api/pickme/webhook");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(
    WEBHOOK_EVENTS.map((e) => e.key)
  );
  const [notice, setNotice] = useState("");

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? "" : prev)), 2500);
  }

  function toggleEvent(ev: WebhookEventDef) {
    if (ev.mandatory) return;
    setSelectedEvents((prev) =>
      prev.includes(ev.key) ? prev.filter((x) => x !== ev.key) : [...prev, ev.key]
    );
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
            Webhook &amp; API Settings
          </h1>
          <p style={{ margin: 0, fontSize: 12.5, color: "#806B56" }}>
            Manage PickMe webhook registration, event subscriptions, and connection status.
          </p>
        </div>

        {/* Connection & API Status (Server-Side Key — Masked Only) */}
        <section
          style={{
            background: "#F8F1E7",
            border: "1px solid #E4D6BF",
            borderRadius: 12,
            overflow: "hidden",
            marginBottom: 16,
          }}
        >
          <header
            style={{
              padding: "14px 18px",
              background: "linear-gradient(105deg, #45301D, #684830)",
              color: "#FFFFFF",
            }}
          >
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Connection Status</h2>
          </header>

          <div style={{ padding: 16 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
                background: "#FFFFFF",
                border: "1px solid #EFE5D8",
                borderRadius: 9,
                padding: 15,
                fontSize: 12.5,
              }}
            >
              <div>
                <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>ENVIRONMENT</small>
                <div style={{ marginTop: 4, fontWeight: 700 }}>
                  Live (api.pickme.lk)
                </div>
              </div>
              <div>
                <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>OUTLET API KEY</small>
                <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      padding: "2px 7px",
                      borderRadius: 5,
                      fontSize: 10.5,
                      fontWeight: 700,
                      background: "#EAF5EE",
                      color: "#2A6A42",
                    }}
                  >
                    Configured
                  </span>
                  <code style={{ color: "#684830" }}>••••1234</code>
                </div>
              </div>
              <div>
                <small style={{ color: "#806B56", fontWeight: 700, fontSize: 10 }}>API RATE LIMITS</small>
                <div style={{ marginTop: 4, fontWeight: 600 }}>30 req/min · 20 req/sec</div>
              </div>
            </div>
            <div style={{ fontSize: 11.5, color: "#806B56", marginTop: 10 }}>
              The full X-API-KEY is stored securely on the server and never exposed to the browser. Each key maps to a single outlet.
            </div>
          </div>
        </section>

        {/* Webhook Registration & Event Subscriptions */}
        <section
          style={{
            background: "#F8F1E7",
            border: "1px solid #E4D6BF",
            borderRadius: 12,
            overflow: "hidden",
            marginBottom: 16,
          }}
        >
          <header
            style={{
              padding: "14px 18px",
              background: "linear-gradient(105deg, #45301D, #684830)",
              color: "#FFFFFF",
            }}
          >
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
              Webhook Registration &amp; Events
            </h2>
          </header>

          <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #EFE5D8",
                borderRadius: 9,
                padding: 15,
              }}
            >
              <label style={{ fontSize: 11, fontWeight: 800, color: "#806B56" }}>
                WEBHOOK CALLBACK URL
                <input
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  style={inputStyle}
                />
              </label>

              <div style={{ fontSize: 11, fontWeight: 800, color: "#806B56", marginTop: 16, marginBottom: 10 }}>
                SUBSCRIBED EVENTS ({selectedEvents.length} / {WEBHOOK_EVENTS.length})
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: 8,
                }}
              >
                {WEBHOOK_EVENTS.map((ev) => (
                  <label
                    key={ev.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      color: ev.mandatory ? "#684830" : "#45301D",
                      cursor: ev.mandatory ? "default" : "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedEvents.includes(ev.key)}
                      disabled={ev.mandatory}
                      onChange={() => toggleEvent(ev)}
                    />
                    <span>{ev.key}</span>
                    {ev.mandatory && (
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: "#F4EADB",
                          color: "#806B56",
                        }}
                      >
                        Mandatory
                      </span>
                    )}
                  </label>
                ))}
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
                <button
                  type="button"
                  style={btnPrimary}
                  onClick={() => showNotice("Webhook registration submitted (secret emailed to merchant)")}
                >
                  Register Webhook
                </button>
                <button
                  type="button"
                  style={btnSecondary}
                  onClick={() => showNotice("Updated webhook event subscriptions")}
                >
                  Update Events
                </button>
              </div>
            </div>

            <div
              style={{
                fontSize: 12,
                color: "#684830",
                background: "#FAF3EA",
                borderLeft: "3px solid #B37E4C",
                padding: "8px 12px",
                borderRadius: "0 6px 6px 0",
              }}
            >
              Upon first registration, PickMe emails the generated webhook secret key to the merchant&apos;s registered email (it is not shown on screen). Registered URL and events are saved in our database since PickMe does not provide a read endpoint.
            </div>
          </div>
        </section>

        {/* Recent Webhook Activity Log */}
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
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Webhook Activity Log</h2>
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
                    }}
                  >
                    <th style={{ textAlign: "left", padding: "10px 13px", borderBottom: "1px solid #EFE5D8" }}>Time</th>
                    <th style={{ textAlign: "left", padding: "10px 13px", borderBottom: "1px solid #EFE5D8" }}>Event Type</th>
                    <th style={{ textAlign: "left", padding: "10px 13px", borderBottom: "1px solid #EFE5D8" }}>Order ID</th>
                    <th style={{ textAlign: "left", padding: "10px 13px", borderBottom: "1px solid #EFE5D8" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_LOGS.map((log, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid #EFE5D8" }}>
                      <td style={{ padding: "10px 13px", color: "#806B56" }}>{log.time}</td>
                      <td style={{ padding: "10px 13px", fontWeight: 600 }}>{log.event}</td>
                      <td style={{ padding: "10px 13px", fontWeight: 700 }}>{log.jobId}</td>
                      <td style={{ padding: "10px 13px" }}>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: 6,
                            fontSize: 10.5,
                            fontWeight: 700,
                            background: "#EAF5EE",
                            color: "#2A6A42",
                          }}
                        >
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))}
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

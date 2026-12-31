"use client";

import { useMemo, useState } from "react";
import type { DiningSetupDraft } from "./types";

// Full-screen Dining setup (no popup):
//  Pax at top (+/- kept, number tap opens bottom numpad)
//  Tables below (locked at pax=0, occupied red, available green,
//                exact-fit ripple + direct proceed, >pax direct, <pax OK/Cancel)
//  Steward below (Tbl_UserDetails GroupID='002' — already filtered by API)
// Once Pax + Table + Steward are chosen -> parent goes directly to Notepad.
// Local draft state: Back discards changes, Start/Complete applies them.

export type DiningAreaOption = {
  groupId?: string;
  name: string;
  count: number;
  occupied?: readonly number[];
  layout: readonly { tableNo?: string; number?: number; chairs: number; vacant?: boolean; reserved?: boolean }[];
};

export type StewardOption = {
  id: string;
  name: string;
  picture: string | null;
};

type DiningSetupScreenProps = {
  isEditMode: boolean;
  showPaxAndTable: boolean;
  initialLocalPax: number;
  initialForeignPax: number;
  initialAreaName: string;
  initialTableContext: string;
  initialCapacityOverride: { tableContext: string; paxCount: number; capacity: number } | null;
  initialStewardId: string;
  areas: readonly DiningAreaOption[];
  capacityForTable: (areaName: string, tableNo: string | number, fallbackChairs: number) => number;
  stewards: StewardOption[];
  stewardsLoading: boolean;
  stewardsError: string;
  onRetryStewards: () => void;
  onComplete: (draft: DiningSetupDraft) => void;
  onBack: () => void;
};

const tableLabel = (tableNo: string) => tableNo.trim();

export default function DiningSetupScreen({
  isEditMode,
  showPaxAndTable,
  initialLocalPax,
  initialForeignPax,
  initialAreaName,
  initialTableContext,
  initialCapacityOverride,
  initialStewardId,
  areas,
  capacityForTable,
  stewards,
  stewardsLoading,
  stewardsError,
  onRetryStewards,
  onComplete,
  onBack,
}: DiningSetupScreenProps) {
  const [localPax, setLocalPax] = useState(initialLocalPax);
  const [foreignPax, setForeignPax] = useState(initialForeignPax);
  const [areaName, setAreaName] = useState(initialAreaName || areas[0]?.name || "");
  const [tableContext, setTableContext] = useState(initialTableContext);
  const [capacityOverride, setCapacityOverride] = useState(initialCapacityOverride);
  const [stewardId, setStewardId] = useState(initialStewardId);
  const [stewardSearch, setStewardSearch] = useState("");
  const [paxNumpadTarget, setPaxNumpadTarget] = useState<"local" | "foreign" | null>(null);
  const [paxNumpadValue, setPaxNumpadValue] = useState("");
  const [pendingUndersized, setPendingUndersized] = useState<{
    tableNumber: string;
    capacity: number;
    paxCount: number;
    context: string;
  } | null>(null);

  const paxTotal = localPax + foreignPax;
  const currentArea = areas.find((area) => area.name === areaName) ?? areas[0];
  const tableNoFor = (table: DiningAreaOption["layout"][number]) => table.tableNo ?? tableLabel(String(table.number ?? ""));
  const tableIsVacant = (area: DiningAreaOption, table: DiningAreaOption["layout"][number]) =>
    table.vacant ?? !area.occupied?.includes(table.number ?? -1);

  const filteredStewards = useMemo(() => {
    const term = stewardSearch.trim().toLocaleLowerCase();
    if (!term) return stewards;
    return stewards.filter((person) => `${person.name} ${person.id}`.toLocaleLowerCase().includes(term));
  }, [stewards, stewardSearch]);

  const adjustPax = (key: "local" | "foreign", delta: number) => {
    setCapacityOverride(null);
    setPendingUndersized(null);
    if (key === "local") setLocalPax((current) => Math.max(0, Math.min(99, current + delta)));
    else setForeignPax((current) => Math.max(0, Math.min(99, current + delta)));
  };

  const openPaxNumpad = (key: "local" | "foreign") => {
    setPaxNumpadValue("");
    setPaxNumpadTarget(key);
  };

  const pressPaxNumpad = (key: string) => {
    setPaxNumpadValue((current) => {
      if (key === "Clear") return "";
      if (key === "⌫") return current.slice(0, -1);
      if (current.length >= 2) return current;
      return `${current}${key}`;
    });
  };

  const applyPaxNumpad = () => {
    if (!paxNumpadTarget || !/^\d{1,2}$/.test(paxNumpadValue)) return;
    const value = Math.min(99, Number(paxNumpadValue));
    setCapacityOverride(null);
    setPendingUndersized(null);
    if (paxNumpadTarget === "local") setLocalPax(value);
    else setForeignPax(value);
    setPaxNumpadTarget(null);
    setPaxNumpadValue("");
  };

  const selectTable = (tableNo: string, fallbackChairs: number) => {
    if (!currentArea) return;
    if (paxTotal < 1) return;
    const selected = currentArea.layout.find((table) => tableNoFor(table) === tableNo);
    if (!selected || !tableIsVacant(currentArea, selected) || selected.reserved) return;
    const capacity = capacityForTable(areaName, tableNo, fallbackChairs);
    const context = `${tableLabel(tableNo)} · ${areaName}`;
    if (capacity < paxTotal) {
      const alreadyApproved =
        capacityOverride &&
        capacityOverride.tableContext === context &&
        capacityOverride.paxCount === paxTotal &&
        capacityOverride.capacity === capacity;
      if (alreadyApproved) {
        setTableContext(context);
        setPendingUndersized(null);
        return;
      }
      setPendingUndersized({ tableNumber: tableNo, capacity, paxCount: paxTotal, context });
      return;
    }
    setTableContext(context);
    setCapacityOverride(null);
    setPendingUndersized(null);
  };

  const confirmUndersized = () => {
    if (!pendingUndersized) return;
    const pendingTable = currentArea?.layout.find((table) => tableNoFor(table) === pendingUndersized.tableNumber);
    if (!currentArea || !pendingTable || !tableIsVacant(currentArea, pendingTable) || pendingTable.reserved) {
      setPendingUndersized(null);
      return;
    }
    if (pendingUndersized.paxCount !== paxTotal) {
      setPendingUndersized(null);
      return;
    }
    setTableContext(pendingUndersized.context);
    setCapacityOverride({
      tableContext: pendingUndersized.context,
      paxCount: pendingUndersized.paxCount,
      capacity: pendingUndersized.capacity,
    });
    setPendingUndersized(null);
  };

  const selectSteward = (id: string) => {
    setStewardId(id);
    // Spec: once Pax + Table + Steward are chosen -> go directly to Notepad.
    if (!showPaxAndTable) {
      onComplete({ localPax, foreignPax, areaName, tableContext, capacityOverride, stewardId: id });
      return;
    }
    if (paxTotal >= 1 && tableContext) {
      onComplete({ localPax, foreignPax, areaName, tableContext, capacityOverride, stewardId: id });
    }
  };

  const canComplete = showPaxAndTable
    ? paxTotal >= 1 && Boolean(tableContext) && Boolean(stewardId)
    : Boolean(stewardId);

  const handleComplete = () => {
    if (!canComplete) return;
    onComplete({ localPax, foreignPax, areaName, tableContext, capacityOverride, stewardId });
  };

  return (
    <div className="dining-setup-root">
      <header className="dining-setup-header">
        <button className="notepad-back" type="button" onClick={onBack} aria-label="Back">
          ← Back
        </button>
        <div className="notepad-title">
          <strong>{isEditMode ? "Edit Dining Setup" : "Dining Setup"}</strong>
          <span>Pax · Table · Steward</span>
        </div>
        <span className="dining-setup-step">
          {showPaxAndTable
            ? `${paxTotal >= 1 ? "✓" : "○"} Pax · ${tableContext ? "✓" : "○"} Table · ${stewardId ? "✓" : "○"} Steward`
            : `${stewardId ? "✓" : "○"} Steward`}
        </span>
      </header>

      <div className="dining-setup-scroll">
        {/* ── Pax at top ── */}
        {showPaxAndTable && (
          <section className="dining-setup-section" aria-label="Pax count">
            <div className="dining-setup-section-head">
              <strong>Pax Count</strong>
              <span>Tap the number for numpad entry</span>
            </div>
            <div className="dining-pax-row">
              <div className="dining-pax-control">
                <span>Local Pax</span>
                <button type="button" aria-label="Decrease Local Pax" disabled={localPax <= 0} onClick={() => adjustPax("local", -1)}>−</button>
                <button className="dining-pax-value" type="button" aria-label={`Enter Local Pax directly, currently ${localPax}`} onClick={() => openPaxNumpad("local")}>{localPax}</button>
                <button type="button" aria-label="Increase Local Pax" disabled={localPax >= 99} onClick={() => adjustPax("local", 1)}>+</button>
              </div>
              <div className="dining-pax-control">
                <span>Foreign Pax</span>
                <button type="button" aria-label="Decrease Foreign Pax" disabled={foreignPax <= 0} onClick={() => adjustPax("foreign", -1)}>−</button>
                <button className="dining-pax-value" type="button" aria-label={`Enter Foreign Pax directly, currently ${foreignPax}`} onClick={() => openPaxNumpad("foreign")}>{foreignPax}</button>
                <button type="button" aria-label="Increase Foreign Pax" disabled={foreignPax >= 99} onClick={() => adjustPax("foreign", 1)}>+</button>
              </div>
              <div className="dining-pax-total"><strong>{paxTotal}</strong><span>Total Pax</span></div>
            </div>
            <p className="dining-setup-hint" role="status">
              {paxTotal < 1
                ? "Add at least one Local or Foreign Pax. Table selection is locked until pax is entered."
                : "Now choose a matching table below, then a steward."}
            </p>
          </section>
        )}

        {/* ── Tables below ── */}
        {showPaxAndTable && currentArea && (
          <section className="dining-setup-section" aria-label="Tables">
            <div className="dining-setup-section-head">
              <strong>Tables</strong>
              <span>Green = available · Red = occupied · Amber = reserved · Ripple = exact fit</span>
            </div>
            <div className="dining-area-tabs" role="tablist" aria-label="Dining areas">
              {areas.map((area) => (
                <button
                  key={area.name}
                  className={area.name === areaName ? "is-active" : ""}
                  type="button"
                  role="tab"
                  aria-selected={area.name === areaName}
                  onClick={() => setAreaName(area.name)}
                >
                  {area.name}<small>{area.count}</small>
                </button>
              ))}
            </div>
            <div className="dining-table-grid">
              {currentArea.layout.map((table) => {
                const tableNo = tableNoFor(table);
                const vacant = tableIsVacant(currentArea, table);
                const reserved = Boolean(table.reserved);
                const occupied = !vacant && !reserved;
                const unavailable = occupied || reserved;
                const capacity = capacityForTable(areaName, table.tableNo ?? table.number ?? tableNo, table.chairs);
                const isExactFit = !unavailable && paxTotal > 0 && capacity === paxTotal;
                const isUnder = !unavailable && paxTotal > 0 && capacity < paxTotal;
                const isSelected = tableContext === `${tableLabel(tableNo)} · ${areaName}`;
                const locked = unavailable || paxTotal < 1;
                return (
                  <button
                    key={`${areaName}-${tableNo}`}
                    className={`dining-table ${occupied ? "is-occupied" : ""} ${reserved ? "is-reserved" : ""} ${isExactFit ? "is-exact-fit" : ""} ${isUnder ? "is-under" : ""} ${isSelected ? "is-selected" : ""}`}
                    type="button"
                    disabled={locked}
                    aria-disabled={locked}
                    aria-label={`${tableLabel(tableNo)}, ${capacity} seats, ${reserved ? "reserved" : occupied ? "occupied" : paxTotal < 1 ? "add pax first" : isExactFit ? "exact fit" : isUnder ? "smaller than pax, confirmation required" : "available"}`}
                    onClick={() => selectTable(tableNo, table.chairs)}
                  >
                    <strong>{tableLabel(tableNo)}</strong>
                    <small>{capacity} seats</small>
                    <span>{reserved ? "Reserved" : occupied ? "Occupied" : paxTotal < 1 ? "Add pax" : isExactFit ? "Exact fit" : isUnder ? "Small" : "Available"}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── Steward below ── */}
        <section className="dining-setup-section" aria-label="Steward">
          <div className="dining-setup-section-head">
            <strong>Steward</strong>
            <span>GroupID 002 only</span>
          </div>
          <label className="dining-steward-search">
            <span className="pos-sr-only">Search stewards</span>
            <input
              type="search"
              value={stewardSearch}
              onChange={(event) => setStewardSearch(event.target.value)}
              placeholder="Search by User ID or User Name…"
              aria-label="Search stewards by User ID or User Name"
            />
          </label>
          {stewardsLoading && <p className="dining-setup-hint">Loading stewards…</p>}
          {!stewardsLoading && stewardsError && (
            <div className="dining-steward-error" role="alert">
              <span>{stewardsError}</span>
              <button type="button" onClick={onRetryStewards}>Try again</button>
            </div>
          )}
          {!stewardsLoading && !stewardsError && (
            <div className="dining-steward-grid" role="listbox" aria-label="Available stewards">
              {filteredStewards.map((person) => (
                <button
                  key={person.id}
                  className={`dining-steward-card ${person.id === stewardId ? "is-selected" : ""}`}
                  type="button"
                  role="option"
                  aria-selected={person.id === stewardId}
                  onClick={() => selectSteward(person.id)}
                >
                  <span className="dining-steward-avatar" aria-hidden="true">
                    {person.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={person.picture} alt="" />
                    ) : (
                      <span>{person.name.trim().charAt(0).toLocaleUpperCase() || "?"}</span>
                    )}
                  </span>
                  <span className="dining-steward-copy">
                    <strong>{person.name}</strong>
                    <small>User ID: {person.id}</small>
                  </span>
                  <span className="dining-steward-radio" aria-hidden="true" />
                </button>
              ))}
              {filteredStewards.length === 0 && <p className="dining-setup-hint">No stewards match that search.</p>}
            </div>
          )}
        </section>
      </div>

      {/* ── Pax bottom numpad ── */}
      {paxNumpadTarget && (
        <div className="notepad-numpad-backdrop" role="presentation">
          <section className="notepad-numpad" role="dialog" aria-modal="true" aria-labelledby="dining-pax-numpad-title">
            <header>
              <div>
                <h3 id="dining-pax-numpad-title">Enter {paxNumpadTarget === "local" ? "Local" : "Foreign"} Pax</h3>
                <p>Enter 0–99.</p>
              </div>
              <button className="notepad-numpad-close" type="button" onClick={() => { setPaxNumpadTarget(null); setPaxNumpadValue(""); }} aria-label="Close numpad">×</button>
            </header>
            <output className="notepad-numpad-display" aria-live="polite">{paxNumpadValue || "—"}</output>
            <div className="notepad-numpad-grid">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((key) => (
                <button key={key} className={key === "Clear" ? "is-clear" : ""} type="button" onClick={() => pressPaxNumpad(key)}>{key}</button>
              ))}
            </div>
            <footer>
              <button className="notepad-numpad-cancel" type="button" onClick={() => { setPaxNumpadTarget(null); setPaxNumpadValue(""); }}>Cancel</button>
              <button className="notepad-numpad-done" type="button" disabled={!/^\d{1,2}$/.test(paxNumpadValue)} onClick={applyPaxNumpad}>Done</button>
            </footer>
          </section>
        </div>
      )}

      {/* ── Undersized table OK / Cancel (only popup in this flow) ── */}
      {pendingUndersized && (
        <div className="dining-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setPendingUndersized(null); }}>
          <section className="dining-confirm" role="alertdialog" aria-modal="true" aria-labelledby="dining-confirm-title" aria-describedby="dining-confirm-message">
            <span className="dining-confirm-icon" aria-hidden="true">!</span>
            <h3 id="dining-confirm-title">Confirm smaller-capacity table</h3>
            <p id="dining-confirm-message">
              <strong>{tableLabel(pendingUndersized.tableNumber)}</strong> seats {pendingUndersized.capacity},
              but the pax count is {pendingUndersized.paxCount}. Continue with this table?
            </p>
            <div className="dining-confirm-actions">
              <button type="button" onClick={() => setPendingUndersized(null)}>Cancel</button>
              <button className="is-ok" type="button" onClick={confirmUndersized}>OK</button>
            </div>
          </section>
        </div>
      )}

      <footer className="dining-setup-footer">
        <button className="notepad-cancel" type="button" onClick={onBack}>{isEditMode ? "Back to Notepad" : "Back to POS"}</button>
        <button className="notepad-done" type="button" onClick={handleComplete} disabled={!canComplete}>
          {isEditMode ? "Back to Notepad" : "Start Notepad"}
        </button>
      </footer>
    </div>
  );
}

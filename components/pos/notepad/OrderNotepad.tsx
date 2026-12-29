"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PosMenuItem } from "@/lib/menuTypes";
import {
  createEmptyNotepadRow,
  isCompleteNotepadRow,
  type NotepadFocus,
  type NotepadRow,
} from "./types";

type StewardInfo = { id: string; name: string; picture: string | null } | null;

type OrderNotepadProps = {
  serviceType: string;
  isDining: boolean;
  steward: StewardInfo;
  selectedTable: string;
  paxTotal: number;
  localPax: number;
  foreignPax: number;
  menuItems: PosMenuItem[];
  remarkSuggestions: string[];
  diningPeople: string[];
  rows: NotepadRow[];
  onRowsChange: (rows: NotepadRow[]) => void;
  focus: NotepadFocus;
  onFocusChange: (focus: NotepadFocus) => void;
  onEditSetup: () => void;
  onDone: () => void;
  onClose: () => void;
};

const paxToneClass = (person: string) => {
  const number = Number(person.match(/^P(\d+)$/i)?.[1] ?? 1);
  return `pos-pax-tone-${((Math.max(1, number) - 1) % 8) + 1}`;
};

const money = (value: number) =>
  `Rs. ${Number(value || 0).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function OrderNotepad({
  serviceType,
  isDining,
  steward,
  selectedTable,
  paxTotal,
  localPax,
  foreignPax,
  menuItems,
  remarkSuggestions,
  diningPeople,
  rows,
  onRowsChange,
  focus,
  onFocusChange,
  onEditSetup,
  onDone,
  onClose,
}: OrderNotepadProps) {
  const [qtyNumpadRowId, setQtyNumpadRowId] = useState<string | null>(null);
  const [qtyDraft, setQtyDraft] = useState("1");
  const [activeItemSuggestion, setActiveItemSuggestion] = useState<{ rowId: string; index: number }>({ rowId: "", index: 0 });
  const itemRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const remarkRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const productById = useMemo(() => {
    const map = new Map<string, PosMenuItem>();
    for (const item of menuItems) map.set(item.id.trim().toLocaleUpperCase(), item);
    return map;
  }, [menuItems]);

  const completeRows = rows.filter(isCompleteNotepadRow);
  const completeQty = completeRows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0);

  // Auto-focus the input for the current focus target (auto-advancing flow).
  useEffect(() => {
    if (!focus) return;
    const frame = window.requestAnimationFrame(() => {
      if (focus.field === "item") itemRefs.current[focus.rowId]?.focus({ preventScroll: true });
      if (focus.field === "remark") remarkRefs.current[focus.rowId]?.focus({ preventScroll: true });
      document.getElementById(`notepad-row-${focus.rowId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focus]);

  const updateRow = (rowId: string, patch: Partial<NotepadRow>) => {
    onRowsChange(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  const ensureNextRow = (currentRows: NotepadRow[], completedRowId: string) => {
    const last = currentRows[currentRows.length - 1];
    if (last && last.id === completedRowId) {
      return [...currentRows, createEmptyNotepadRow()];
    }
    return currentRows;
  };

  const openQtyNumpad = (row: NotepadRow) => {
    setQtyDraft(row.qty && /^\d+$/.test(row.qty) ? row.qty : "1");
    setQtyNumpadRowId(row.id);
    onFocusChange({ rowId: row.id, field: "qty" });
  };

  const pressQtyKey = (key: string) => {
    setQtyDraft((current) => {
      if (key === "Clear") return "";
      if (key === "⌫") return current.slice(0, -1);
      if (current.length >= 3) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  };

  const commitQtyAndAdvance = () => {
    if (!qtyNumpadRowId) return;
    const parsed = Math.floor(Number(qtyDraft));
    const qty = Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, parsed) : 1;
    updateRow(qtyNumpadRowId, { qty: String(qty) });
    const rowId = qtyNumpadRowId;
    setQtyNumpadRowId(null);
    setQtyDraft("1");
    // Spec step 1: Done on qty numpad -> immediately focus Item Name.
    onFocusChange({ rowId, field: "item" });
  };

  const selectItem = (row: NotepadRow, product: PosMenuItem) => {
    const nextRows = ensureNextRow(
      rows.map((candidate) =>
        candidate.id === row.id
          ? { ...candidate, productId: product.id, itemText: product.name }
          : candidate,
      ),
      row.id,
    );
    onRowsChange(nextRows);
    // Spec step 2: selecting an item -> immediately focus Remark.
    onFocusChange({ rowId: row.id, field: "remark" });
  };

  const togglePerson = (row: NotepadRow, person: string) => {
    const people = row.people.includes(person)
      ? row.people.filter((candidate) => candidate !== person)
      : [...row.people, person];
    updateRow(row.id, { people });
    onFocusChange({ rowId: row.id, field: "p1p2" });
  };

  const toggleRemarkPreset = (row: NotepadRow, preset: string) => {
    const notes = row.remark.split(";").map((note) => note.trim()).filter(Boolean);
    const match = notes.findIndex((note) => note.toLocaleLowerCase() === preset.toLocaleLowerCase());
    if (match >= 0) notes.splice(match, 1);
    else notes.push(preset);
    updateRow(row.id, { remark: notes.join("; ") });
    onFocusChange({ rowId: row.id, field: "remark" });
  };

  const deleteRow = (rowId: string) => {
    if (rows.length <= 1) {
      updateRow(rowId, { qty: "1", productId: null, itemText: "", remark: "", people: [] });
      onFocusChange({ rowId, field: "qty" });
      return;
    }
    const index = rows.findIndex((row) => row.id === rowId);
    const nextRows = rows.filter((row) => row.id !== rowId);
    onRowsChange(nextRows);
    if (focus?.rowId === rowId) {
      const fallback = nextRows[Math.min(index, nextRows.length - 1)];
      if (fallback) onFocusChange({ rowId: fallback.id, field: "qty" });
    }
    if (qtyNumpadRowId === rowId) setQtyNumpadRowId(null);
  };

  const itemMatchesFor = (row: NotepadRow): PosMenuItem[] => {
    const term = row.itemText.trim().toLocaleLowerCase();
    if (!term || row.productId) return [];
    return menuItems
      .filter((item) => item.name.trim().toLocaleLowerCase().startsWith(term))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id, undefined, { numeric: true }))
      .slice(0, 10);
  };

  const remarkPresetsFor = (row: NotepadRow): string[] => {
    // The remark is a "; "-joined list of notes. Only free text typed after the
    // last note acts as a search term — a finished preset selection must NOT
    // filter the list, otherwise only one predefined note could ever be added.
    const segments = row.remark.split(";").map((note) => note.trim()).filter(Boolean);
    const last = segments.length ? segments[segments.length - 1] : "";
    const lastIsPreset = remarkSuggestions.some(
      (preset) => preset.toLocaleLowerCase() === last.toLocaleLowerCase(),
    );
    const term = lastIsPreset ? "" : last.toLocaleLowerCase();
    const matching = term
      ? remarkSuggestions.filter((preset) => preset.toLocaleLowerCase().includes(term))
      : remarkSuggestions;
    // Custom text that matches nothing → fall back to the full list so every
    // preset stays addable (and earlier notes stay toggleable).
    const source = term && matching.length === 0 ? remarkSuggestions : matching;
    return source.slice(0, 30);
  };

  const isRemarkSelected = (row: NotepadRow, preset: string) =>
    row.remark.split(";").some((note) => note.trim().toLocaleLowerCase() === preset.toLocaleLowerCase());

  const tableLabel = selectedTable ? selectedTable.split(" · ")[0] : "—";
  const tableArea = selectedTable.includes(" · ") ? selectedTable.split(" · ")[1] : "";

  return (
    <div className="notepad-root">
      {/* ── Header ── */}
      <header className="notepad-header">
        <div className="notepad-header-left">
          <button className="notepad-back" type="button" onClick={onClose} aria-label="Back to POS">
            ← POS
          </button>
          <div className="notepad-title">
            <strong>Order Notepad</strong>
            <span>{serviceType}</span>
          </div>
        </div>
        <div className="notepad-header-info">
          <button className="notepad-info-chip" type="button" onClick={onEditSetup} aria-label="Change steward">
            <span>Steward</span>
            <strong>{steward?.name ?? "Select steward"}</strong>
            <em aria-hidden="true">⌄</em>
          </button>
          {isDining && (
            <>
              <button className="notepad-info-chip" type="button" onClick={onEditSetup} aria-label="Change table">
                <span>Table</span>
                <strong>{tableLabel}{tableArea ? ` · ${tableArea}` : ""}</strong>
                <em aria-hidden="true">⌄</em>
              </button>
              <button className="notepad-info-chip" type="button" onClick={onEditSetup} aria-label="Change pax">
                <span>Pax</span>
                <strong>{paxTotal} ({localPax}L · {foreignPax}F)</strong>
                <em aria-hidden="true">⌄</em>
              </button>
            </>
          )}
        </div>
      </header>

      {/* ── Paper sheet ── */}
      <div className="notepad-sheet" ref={sheetRef}>
        <div className={`notepad-grid-head ${isDining ? "is-dining" : ""}`} aria-hidden="true">
          <span>Qty</span>
          <span>Item Name</span>
          <span>Remark</span>
          {isDining && <span>P1 / P2</span>}
          <span />
        </div>

        <div className="notepad-rows">
          {rows.map((row, rowIndex) => {
            const product = row.productId ? productById.get(row.productId.trim().toLocaleUpperCase()) : undefined;
            const itemMatches = itemMatchesFor(row);
            const activeItemIndex = activeItemSuggestion.rowId === row.id
              ? Math.min(activeItemSuggestion.index, Math.max(0, itemMatches.length - 1))
              : 0;
            const showItemDropdown = focus?.rowId === row.id && focus.field === "item" && itemMatches.length > 0;
            const remarkPresets = remarkPresetsFor(row);
            const showRemarkDropdown = focus?.rowId === row.id && focus.field === "remark" && remarkPresets.length > 0;
            const isQtyOpen = qtyNumpadRowId === row.id;
            const isFocusedRow = focus?.rowId === row.id;

            return (
              <div
                key={row.id}
                id={`notepad-row-${row.id}`}
                className={`notepad-row ${isDining ? "is-dining" : ""} ${isFocusedRow ? "is-focused" : ""} ${product ? "is-complete" : ""}`}
              >
                {/* Qty — tap opens bottom numpad, no per-row +/- buttons */}
                <div className="notepad-cell notepad-cell-qty">
                  <button
                    className={`notepad-qty-btn ${isQtyOpen ? "is-open" : ""}`}
                    type="button"
                    onClick={() => openQtyNumpad(row)}
                    aria-label={`Quantity for row ${rowIndex + 1}, currently ${row.qty}. Tap to enter quantity.`}
                  >
                    {row.qty || "1"}
                  </button>
                </div>

                {/* Item Name — live dropdown */}
                <div className="notepad-cell notepad-cell-item">
                  <input
                    ref={(element) => { itemRefs.current[row.id] = element; }}
                    className="notepad-input"
                    type="text"
                    value={row.itemText}
                    placeholder="Type item name…"
                    aria-label={`Item name row ${rowIndex + 1}`}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={showItemDropdown}
                    aria-controls={`notepad-item-suggestions-${row.id}`}
                    onFocus={() => { onFocusChange({ rowId: row.id, field: "item" }); setActiveItemSuggestion({ rowId: row.id, index: 0 }); }}
                    onChange={(event) => { updateRow(row.id, { itemText: event.target.value, productId: null }); setActiveItemSuggestion({ rowId: row.id, index: 0 }); }}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowDown" && itemMatches.length) {
                        event.preventDefault();
                        setActiveItemSuggestion({ rowId: row.id, index: Math.min(activeItemIndex + 1, itemMatches.length - 1) });
                      } else if (event.key === "ArrowUp" && itemMatches.length) {
                        event.preventDefault();
                        setActiveItemSuggestion({ rowId: row.id, index: Math.max(activeItemIndex - 1, 0) });
                      } else if (event.key === "Enter") {
                        event.preventDefault();
                        if (row.productId) onFocusChange({ rowId: row.id, field: "remark" });
                        else if (itemMatches.length) selectItem(row, itemMatches[activeItemIndex]);
                      }
                    }}
                  />
                  {product && (
                    <small className="notepad-item-price">
                      {product.askForPrice ? "Ask for price" : product.setMenu ? `Set menu · ${money(product.price)}` : `${money(product.price)} each`}
                    </small>
                  )}
                  {showItemDropdown && (
                    <div id={`notepad-item-suggestions-${row.id}`} className="notepad-dropdown" role="listbox" aria-label="Matching menu items">
                      {itemMatches.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={itemMatches.indexOf(item) === activeItemIndex}
                          className={`notepad-dropdown-item ${itemMatches.indexOf(item) === activeItemIndex ? "is-active" : ""}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => setActiveItemSuggestion({ rowId: row.id, index: itemMatches.indexOf(item) })}
                          onClick={() => selectItem(row, item)}
                        >
                          <span className="notepad-dropdown-name">{item.name}</span>
                          <span className="notepad-dropdown-meta">
                            {item.id} · {item.askForPrice ? "Ask for price" : item.setMenu ? "Set menu" : money(item.price)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Remark — loaded presets or custom typing */}
                <div className="notepad-cell notepad-cell-remark">
                  <input
                    ref={(element) => { remarkRefs.current[row.id] = element; }}
                    className="notepad-input"
                    type="text"
                    value={row.remark}
                    placeholder="Remark…"
                    aria-label={`Remark row ${rowIndex + 1}`}
                    onFocus={() => onFocusChange({ rowId: row.id, field: "remark" })}
                    onChange={(event) => updateRow(row.id, { remark: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        if (isDining) onFocusChange({ rowId: row.id, field: "p1p2" });
                        else {
                          const next = rows[rowIndex + 1];
                          if (next) onFocusChange({ rowId: next.id, field: "qty" });
                        }
                      }
                    }}
                  />
                  {showRemarkDropdown && (
                    <div className="notepad-dropdown notepad-remark-dropdown" aria-label="Loaded remarks">
                      {remarkPresets.map((preset) => {
                        const selected = isRemarkSelected(row, preset);
                        return (
                          <button
                            key={preset}
                            className={`notepad-dropdown-item notepad-remark-item ${selected ? "is-selected" : ""}`}
                            type="button"
                            aria-pressed={selected}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => toggleRemarkPreset(row, preset)}
                          >
                            <span aria-hidden="true">{selected ? "✓" : "+"}</span>
                            <span className="notepad-dropdown-name">{preset}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* P1/P2 — Dining only, distinct colors, no rename */}
                {isDining && (
                  <div className="notepad-cell notepad-cell-people">
                    {diningPeople.length ? (
                      diningPeople.map((person) => {
                        const selected = row.people.includes(person);
                        return (
                          <button
                            key={person}
                            className={`notepad-person ${paxToneClass(person)} ${selected ? "is-selected" : ""}`}
                            type="button"
                            aria-pressed={selected}
                            aria-label={`Assign row ${rowIndex + 1} to ${person}`}
                            onClick={() => togglePerson(row, person)}
                          >
                            {person}
                          </button>
                        );
                      })
                    ) : (
                      <span className="notepad-people-empty">—</span>
                    )}
                  </div>
                )}

                {/* Delete row */}
                <div className="notepad-cell notepad-cell-delete">
                  <button
                    className="notepad-delete"
                    type="button"
                    onClick={() => deleteRow(row.id)}
                    aria-label={`Delete row ${rowIndex + 1}`}
                    title="Delete this row"
                  >
                    🗑
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Bottom numpad for Qty (spec: Done -> Item Name) ── */}
      {qtyNumpadRowId && (
        <div className="notepad-numpad-backdrop" role="presentation">
          <section className="notepad-numpad" role="dialog" aria-modal="true" aria-labelledby="notepad-qty-title">
            <header>
              <div>
                <h3 id="notepad-qty-title">Enter Qty</h3>
                <p>Done moves to Item Name.</p>
              </div>
              <button className="notepad-numpad-close" type="button" onClick={() => setQtyNumpadRowId(null)} aria-label="Close numpad">×</button>
            </header>
            <output className="notepad-numpad-display" aria-live="polite">{qtyDraft || "—"}</output>
            <div className="notepad-numpad-grid">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "⌫"].map((key) => (
                <button
                  key={key}
                  className={key === "Clear" ? "is-clear" : ""}
                  type="button"
                  onClick={() => pressQtyKey(key)}
                >
                  {key}
                </button>
              ))}
            </div>
            <footer>
              <button className="notepad-numpad-cancel" type="button" onClick={() => setQtyNumpadRowId(null)}>Cancel</button>
              <button className="notepad-numpad-done" type="button" onClick={commitQtyAndAdvance}>Done</button>
            </footer>
          </section>
        </div>
      )}

      {/* ── Footer: Done -> New Order ── */}
      <footer className="notepad-footer">
        <span className="notepad-footer-count">
          {completeRows.length} item row{completeRows.length === 1 ? "" : "s"} · Qty {completeQty}
        </span>
        <div className="notepad-footer-actions">
          <button className="notepad-cancel" type="button" onClick={onClose}>Back to POS</button>
          <button
            className="notepad-done"
            type="button"
            onClick={onDone}
            disabled={!completeRows.length}
          >
            Done
          </button>
        </div>
      </footer>
    </div>
  );
}

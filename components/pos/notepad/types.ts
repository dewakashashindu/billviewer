// Order Notepad — shared types
// Brand-new full-screen paper/sheet-style notepad for POS.
// Kept separate from PosWorkspace so the main POS file does not grow further.

export type NotepadRow = {
  id: string;
  qty: string;
  productId: string | null;
  itemText: string;
  remark: string;
  people: string[];
};

export type NotepadFocusField = "qty" | "item" | "remark" | "p1p2";

export type NotepadFocus = {
  rowId: string;
  field: NotepadFocusField;
} | null;

export type NotepadView = "pos" | "dining-setup" | "notepad";

export type DiningSetupDraft = {
  localPax: number;
  foreignPax: number;
  areaName: string;
  tableContext: string;
  capacityOverride: { tableContext: string; paxCount: number; capacity: number } | null;
  stewardId: string;
};

let notepadRowSeq = 0;

export function createEmptyNotepadRow(): NotepadRow {
  notepadRowSeq += 1;
  return {
    id: `np-${Date.now().toString(36)}-${notepadRowSeq}`,
    qty: "1",
    productId: null,
    itemText: "",
    remark: "",
    people: [],
  };
}

export function isEmptyNotepadRow(row: NotepadRow): boolean {
  return !row.productId && !row.itemText.trim() && !row.remark.trim() && row.people.length === 0;
}

export function isCompleteNotepadRow(row: NotepadRow): boolean {
  return Boolean(row.productId);
}

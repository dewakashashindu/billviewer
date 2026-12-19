export interface MenuLevelNode {
  level: number;
  id: string;
  name: string;
  order: number;
}

/** POS-facing mapping of the existing mobile menu assignment data. */
export interface PosMenuItem {
  id: string;
  name: string;
  price: number;
  /** Item cost (Tbl_MenuItems.CostPrice) — used for KOT/BOT HoldUps rows. */
  cost?: number;
  /** Kitchen/bar flag from Tbl_MenuItems.KOTBOT: "K" or "B". */
  kotBot?: string;
  category: string;
  levels: MenuLevelNode[];
  description: string;
  available: boolean;
  fastMoving: boolean;
  imageUrl: string | null;
  listOrder: number;
  askForPrice: boolean;
  setMenu: boolean;
  comboItem: boolean;
  comboTypeCode: string;
}

export interface PosComboType {
  code: string;
  name: string;
  color: string;
}

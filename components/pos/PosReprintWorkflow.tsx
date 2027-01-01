"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getPosReprintBillAction, type PosReprintBillData } from "@/app/actions/posReprint";

type Props = { onClose: () => void };
const money = (value: number | null | undefined) => value === null || value === undefined || !Number.isFinite(value)
  ? "—"
  : new Intl.NumberFormat("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export default function PosReprintWorkflow({ onClose }: Props) {
  const [billNo, setBillNo] = useState("");
  const [result, setResult] = useState<PosReprintBillData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    const value = billNo.trim();
    if (!value) {
      setError("Enter a bill number to search.");
      setResult(null);
      inputRef.current?.focus();
      return;
    }
    const sequence = ++requestSeq.current;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await getPosReprintBillAction(value);
      if (sequence !== requestSeq.current) return;
      if (!response.success || !response.data) {
        setError(response.error || "Unable to retrieve this bill.");
        return;
      }
      setResult(response.data);
    } catch {
      if (sequence === requestSeq.current) setError("Unable to retrieve this bill. Try again or contact your administrator.");
    } finally {
      if (sequence === requestSeq.current) setLoading(false);
    }
  };

  const clear = () => {
    requestSeq.current += 1;
    setBillNo("");
    setResult(null);
    setError("");
    setLoading(false);
    inputRef.current?.focus();
  };

  const header = result?.rows[0];
  return (
    <div className="pos-transfer-backdrop pos-reprint-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="pos-transfer-modal pos-reprint-modal" role="dialog" aria-modal="true" aria-labelledby="pos-reprint-title">
        <header className="pos-transfer-header">
          <div><span className="pos-orders-eyebrow">ORDER TOOLS · REPRINT</span><h2 id="pos-reprint-title">Find a bill</h2><p>Enter the bill number to load its details from the authorized POS location.</p></div>
          <button type="button" onClick={onClose} aria-label="Close bill lookup">×</button>
        </header>
        <main className="pos-reprint-scroll">
          <div className="pos-reprint-inner">
            <form className="pos-reprint-search" onSubmit={(event) => void search(event)}>
              <label htmlFor="pos-reprint-bill-number">Bill number</label>
              <input ref={inputRef} id="pos-reprint-bill-number" value={billNo} maxLength={100} autoComplete="off" onChange={(event) => { requestSeq.current += 1; setBillNo(event.target.value); setResult(null); setError(""); setLoading(false); }} placeholder="Enter bill number" />
              <button type="submit" className="is-search" disabled={loading || !billNo.trim()}>{loading ? "Searching…" : "Search bill"}</button>
            </form>
            <p className="pos-reprint-location-note">Search is limited to the location assigned to your POS login.</p>
            {error && <div className="pos-reprint-error" role="alert">{error}</div>}
            {loading ? <div className="pos-reprint-state" role="status">Retrieving bill details…</div>
              : result && result.rows.length === 0 ? <div className="pos-reprint-state" role="status">No bill was found for <strong>{result.billNo}</strong> at location <strong>{result.locationCode}</strong>.</div>
                : !result ? <div className="pos-reprint-state">Bill details will appear here after you search.</div>
                  : <>
                    {header && <section className="pos-reprint-summary" aria-label="Bill summary">
                      <div className="pos-reprint-summary-head"><div><span>Bill</span><strong>{header.billNo}</strong></div><span className="pos-reprint-location">Location · {header.locationCode}</span></div>
                      <div className="pos-reprint-summary-grid">
                        <div><span>Table</span><strong>{header.tableNo || "—"}</strong></div>
                        <div><span>Date</span><strong>{header.txnDate || "—"}</strong></div>
                        <div><span>Cashier</span><strong>{header.userName || "—"}</strong></div>
                        <div><span>Bill type</span><strong>{header.billType || "—"}</strong></div>
                        <div><span>Gross</span><strong>{money(header.gross)}</strong></div>
                        <div><span>Discount</span><strong>{money(header.discountValue)}</strong></div>
                        <div><span>Service / packing</span><strong>{money((header.serviceCharge ?? 0) + (header.otherServiceCharge ?? 0) + (header.packCharge ?? 0))}</strong></div>
                        <div><span>Net total</span><strong>{money(header.netTotal)}</strong></div>
                      </div>
                    </section>}
                    <section className="pos-transfer-panel pos-reprint-lines">
                      <header><div><strong>Bill details</strong><small>{result.rows.length} item {result.rows.length === 1 ? "line" : "lines"}</small></div><span>{result.locationCode}</span></header>
                      <div className="pos-transfer-items pos-reprint-table-wrap"><table><thead><tr><th>Item code</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>
                        {result.rows.map((row, index) => <tr key={`${row.birthNo}-${row.refNo}-${row.itemCode}-${index}`}><td>{row.itemCode || "—"}</td><td><strong>{row.itemDescription || "—"}</strong>{row.birthNo && <small>Ref {row.birthNo}</small>}</td><td>{row.quantity ?? "—"}</td><td>{money(row.unitPrice)}</td><td>{money(row.amount)}</td></tr>)}
                      </tbody></table></div>
                      <footer>Read-only bill lookup. No bill or payment data is changed.</footer>
                    </section>
                  </>}
          </div>
        </main>
        <footer className="pos-transfer-footer pos-reprint-footer"><span>Bill data is retrieved from the configured slip detail view.</span><div><button type="button" onClick={clear} disabled={loading}>Clear</button><button type="button" onClick={onClose}>Cancel</button></div></footer>
      </section>
    </div>
  );
}

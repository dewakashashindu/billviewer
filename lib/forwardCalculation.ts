/** Client-safe forward calculation helpers shared by POS preview, KOT and settlement. */

export type ForwardCalculationConfig = {
  mode: string;
  serviceChargeEnabled: boolean;
  tdlEnabled: boolean;
  otherVatEnabled: boolean;
  vatEnabled: boolean;
  serviceChargeRate: number;
  tdlRate: number;
  otherVatRate: number;
  vatRate: number;
  otherVatName: string;
  itemWiseVatCalculation: boolean;
};

export type ForwardCalculationLineInput = {
  gross: number;
  discount?: number;
  otherVatCalItem?: boolean;
  exclSerChg?: boolean;
};

export type ForwardCalculationInput = {
  gross: number;
  discount?: number;
  deliveryCharge?: number;
  /** When supplied, item flags are honored and taxes/charges are computed per line. */
  lines?: ForwardCalculationLineInput[];
};

export type ForwardCalculationLineResult = {
  gross: number;
  discount: number;
  grossAfterDiscount: number;
  serviceCharge: number;
  tdl: number;
  otherVat: number;
  vat: number;
  netTotal: number;
};

export type ForwardCalculationResult = {
  gross: number;
  discount: number;
  grossAfterDiscount: number;
  serviceCharge: number;
  tdl: number;
  otherVat: number;
  otherVatName: string;
  vat: number;
  deliveryCharge: number;
  netTotal: number;
  lines?: ForwardCalculationLineResult[];
};

const roundMoney = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;

/**
 * Rates are percentages (10 means 10%). With item lines, Other VAT is only
 * calculated for OtherVATCalItem lines and service charge excludes ExclSerChg
 * lines. TDL is line-calculated and bill VAT remains based on the combined
 * post-discount amount, matching the previous bill-level VAT sequence.
 */
export function calculateForwardTotal(
  input: ForwardCalculationInput,
  config: ForwardCalculationConfig,
): ForwardCalculationResult {
  const inputGross = Number(input.gross);
  const discountInput = Number(input.discount ?? 0);
  const deliveryInput = Number(input.deliveryCharge ?? 0);
  if (!Number.isFinite(inputGross) || inputGross < 0) throw new Error("Invalid gross amount.");
  if (!Number.isFinite(discountInput) || discountInput < 0 || discountInput > inputGross) {
    throw new Error("Discount must be between zero and gross.");
  }
  if (!Number.isFinite(deliveryInput) || deliveryInput < 0) throw new Error("Invalid delivery charge.");
  for (const rate of [config.serviceChargeRate, config.tdlRate, config.otherVatRate, config.vatRate]) {
    if (!Number.isFinite(rate) || rate < 0) throw new Error("Invalid tax or service-charge rate.");
  }

  const gross = roundMoney(inputGross);
  const discount = roundMoney(discountInput);
  const grossAfterDiscount = roundMoney(gross - discount);
  const deliveryCharge = roundMoney(deliveryInput);
  const otherVatName = config.otherVatName.trim() || "Other VAT";

  if (input.lines?.length) {
    const lines = input.lines.map((line) => {
      const lineGross = Number(line.gross);
      const lineDiscount = Number(line.discount ?? 0);
      if (!Number.isFinite(lineGross) || lineGross < 0 || !Number.isFinite(lineDiscount) || lineDiscount < 0 || lineDiscount > lineGross) {
        throw new Error("Invalid line gross or discount.");
      }
      const roundedGross = roundMoney(lineGross);
      const roundedDiscount = roundMoney(lineDiscount);
      const afterDiscount = roundMoney(roundedGross - roundedDiscount);
      const serviceCharge = config.serviceChargeEnabled && !line.exclSerChg
        ? roundMoney(afterDiscount * config.serviceChargeRate / 100)
        : 0;
      const tdl = config.tdlEnabled ? roundMoney(afterDiscount * config.tdlRate / 100) : 0;
      const otherVat = config.otherVatEnabled && line.otherVatCalItem
        ? roundMoney((afterDiscount + tdl) * config.otherVatRate / 100)
        : 0;
      return { gross: roundedGross, discount: roundedDiscount, grossAfterDiscount: afterDiscount, serviceCharge, tdl, otherVat, vat: 0, netTotal: 0 };
    });

    const lineGrossTotal = roundMoney(lines.reduce((sum, line) => sum + line.gross, 0));
    const lineDiscountTotal = roundMoney(lines.reduce((sum, line) => sum + line.discount, 0));
    if (lineDiscountTotal > lineGrossTotal) throw new Error("Line discounts exceed gross.");
    const lineAfterDiscountTotal = roundMoney(lines.reduce((sum, line) => sum + line.grossAfterDiscount, 0));
    const serviceCharge = roundMoney(lines.reduce((sum, line) => sum + line.serviceCharge, 0));
    const tdl = roundMoney(lines.reduce((sum, line) => sum + line.tdl, 0));
    const otherVat = roundMoney(lines.reduce((sum, line) => sum + line.otherVat, 0));
    const vatBase = roundMoney(lineAfterDiscountTotal + tdl + otherVat);
    const vat = config.vatEnabled ? roundMoney(vatBase * config.vatRate / 100) : 0;

    // VAT is a bill-wide tax in the current settings; allocate the rounded
    // result proportionally to lines for KOT storage, with the last line taking
    // the rounding remainder so stored line nets reconcile exactly.
    let vatAllocated = 0;
    lines.forEach((line, index) => {
      const lineVatBase = line.grossAfterDiscount + line.tdl + line.otherVat;
      const lineVat = index === lines.length - 1
        ? roundMoney(vat - vatAllocated)
        : vatBase > 0 ? roundMoney(vat * lineVatBase / vatBase) : 0;
      vatAllocated = roundMoney(vatAllocated + lineVat);
      line.vat = lineVat;
      line.netTotal = roundMoney(line.grossAfterDiscount + line.serviceCharge + line.tdl + line.otherVat + line.vat);
    });

    return {
      gross: lineGrossTotal,
      discount: lineDiscountTotal,
      grossAfterDiscount: lineAfterDiscountTotal,
      serviceCharge,
      tdl,
      otherVat,
      otherVatName,
      vat,
      deliveryCharge,
      netTotal: roundMoney(lineAfterDiscountTotal + serviceCharge + tdl + otherVat + vat + deliveryCharge),
      lines,
    };
  }

  const serviceCharge = config.serviceChargeEnabled
    ? roundMoney((grossAfterDiscount * config.serviceChargeRate) / 100)
    : 0;
  const tdl = config.tdlEnabled
    ? roundMoney((grossAfterDiscount * config.tdlRate) / 100)
    : 0;
  const otherVat = config.otherVatEnabled
    ? roundMoney(((grossAfterDiscount + tdl) * config.otherVatRate) / 100)
    : 0;
  const vat = config.vatEnabled
    ? roundMoney(((grossAfterDiscount + tdl + otherVat) * config.vatRate) / 100)
    : 0;
  const netTotal = roundMoney(grossAfterDiscount + serviceCharge + tdl + otherVat + vat + deliveryCharge);

  return { gross, discount, grossAfterDiscount, serviceCharge, tdl, otherVat, otherVatName, vat, deliveryCharge, netTotal };
}

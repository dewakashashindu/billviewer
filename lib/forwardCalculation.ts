/** Client-safe forward calculation helpers shared by the POS preview and settlement. */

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

export type ForwardCalculationInput = {
  gross: number;
  discount?: number;
  deliveryCharge?: number;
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
};

const roundMoney = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;

/**
 * Forward calculation as documented in Forward_Calculation_Note.txt.
 * Rates are percentages (10 means 10%). Callers must use current DB config.
 */
export function calculateForwardTotal(
  input: ForwardCalculationInput,
  config: ForwardCalculationConfig,
): ForwardCalculationResult {
  const grossInput = Number(input.gross);
  const discountInput = Number(input.discount ?? 0);
  const deliveryInput = Number(input.deliveryCharge ?? 0);
  if (!Number.isFinite(grossInput) || grossInput < 0) throw new Error("Invalid gross amount.");
  if (!Number.isFinite(discountInput) || discountInput < 0 || discountInput > grossInput) {
    throw new Error("Discount must be between zero and gross.");
  }
  if (!Number.isFinite(deliveryInput) || deliveryInput < 0) throw new Error("Invalid delivery charge.");
  for (const rate of [config.serviceChargeRate, config.tdlRate, config.otherVatRate, config.vatRate]) {
    if (!Number.isFinite(rate) || rate < 0) throw new Error("Invalid tax or service-charge rate.");
  }

  const gross = roundMoney(grossInput);
  const discount = roundMoney(discountInput);
  const grossAfterDiscount = roundMoney(gross - discount);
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
  const deliveryCharge = roundMoney(deliveryInput);
  const netTotal = roundMoney(
    grossAfterDiscount + serviceCharge + tdl + otherVat + vat + deliveryCharge,
  );

  return {
    gross,
    discount,
    grossAfterDiscount,
    serviceCharge,
    tdl,
    otherVat,
    otherVatName: config.otherVatName.trim() || "Other VAT",
    vat,
    deliveryCharge,
    netTotal,
  };
}

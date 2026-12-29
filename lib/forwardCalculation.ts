/** Client-safe forward calculation helpers shared by POS preview, KOT and settlement. */

import { evaluateBillFormula } from "./billCalculationRules";

export type DynamicForwardRule = {
  code: string;
  name: string;
  kind: "TAX" | "CHARGE";
  rateType: "PERCENT" | "FIXED" | "INPUT";
  amount: number;
  formula: string;
  enabled: boolean;
  modes: string[];
  order: number;
  itemWiseCalculation: boolean;
};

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
  /** Present when Tax & Charges Setup has saved definitions. */
  dynamicRules?: DynamicForwardRule[];
  dynamicNetTotalFormula?: string;
  /** Enabled tax/charge codes selected for each menu ItemCode at the active location. */
  itemTaxCodesByItem?: Record<string, string[]>;
};

export type ForwardCalculationLineInput = {
  itemCode?: string;
  gross: number;
  discount?: number;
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
  dynamicValues?: Record<string, number>;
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
  dynamicBreakdown?: Array<{ code: string; name: string; amount: number }>;
};

const roundMoney = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;
const normalized = (value: string) => value.trim().toLocaleLowerCase();

function calculateDynamicTotal(
  input: ForwardCalculationInput,
  config: ForwardCalculationConfig,
  totals: { gross: number; discount: number; grossAfterDiscount: number; deliveryCharge: number },
): ForwardCalculationResult {
  const sourceLines = input.lines?.length ? input.lines : [{ gross: totals.gross, discount: totals.discount }];
  const lines = sourceLines.map((line) => {
    const gross = roundMoney(Number(line.gross));
    const discount = roundMoney(Number(line.discount ?? 0));
    if (!Number.isFinite(gross) || gross < 0 || !Number.isFinite(discount) || discount < 0 || discount > gross) throw new Error("Invalid line gross or discount.");
    return {
      itemCode: String(line.itemCode ?? "").trim().toUpperCase(),
      gross,
      discount,
      after: roundMoney(gross - discount),
      exclSerChg: line.exclSerChg ?? false,
    };
  });
  const baseValues = (gross: number, after: number, delivery: number) => ({ SALES_VALUE: gross, GROSS_AFTER_DISCOUNT: after, DELIVERY_AMOUNT: delivery, RATE: 0, AMOUNT: 0 });
  const aggregateValues: Record<string, number> = baseValues(totals.gross, totals.grossAfterDiscount, totals.deliveryCharge);
  const lineValues = lines.map((line) => ({ ...baseValues(line.gross, line.after, 0) } as Record<string, number>));
  const lineAmounts = new Map<string, number[]>();
  const sortedRules = [...(config.dynamicRules ?? [])].sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
  const itemTaxes = config.itemTaxCodesByItem ?? {};
  const selectedForItem = (itemCode: string, taxCode: string) =>
    (itemTaxes[itemCode] ?? []).some((selectedCode) => selectedCode.trim().toUpperCase() === taxCode);

  const distribute = (amount: number, indexes: number[], target: number[]) => {
    if (!indexes.length) return;
    const weightTotal = indexes.reduce((sum, index) => sum + lines[index].after, 0);
    let allocated = 0;
    indexes.forEach((index, position) => {
      const share = position === indexes.length - 1
        ? roundMoney(amount - allocated)
        : weightTotal > 0
          ? roundMoney(amount * lines[index].after / weightTotal)
          : roundMoney(amount / indexes.length);
      target[index] = share;
      allocated = roundMoney(allocated + share);
    });
  };

  for (const rule of sortedRules) {
    const code = rule.code.trim().toUpperCase();
    const isServiceCharge = code === "SC" || normalized(rule.name) === "service charge";
    const applies = rule.enabled && rule.modes.includes(config.mode);
    const isBillInput = rule.rateType === "INPUT";
    const eligibleIndexes = applies
      ? lines.map((_, index) => index).filter((index) => {
          const line = lines[index];
          if (isServiceCharge && line.exclSerChg) return false;
          // Entered-per-bill inputs (for example Delivery) are not menu-item selections.
          return isBillInput || (line.itemCode && selectedForItem(line.itemCode, code));
        })
      : [];
    const amounts = Array(lines.length).fill(0) as number[];

    if (eligibleIndexes.length && rule.formula.trim()) {
      const rate = Number(rule.amount);
      if (!Number.isFinite(rate) || rate < 0) throw new Error(`Invalid rate for ${rule.name || rule.code}.`);
      if (rule.itemWiseCalculation && !isBillInput) {
        for (const index of eligibleIndexes) {
          const values = { ...lineValues[index], RATE: rate, AMOUNT: rate };
          amounts[index] = roundMoney(evaluateBillFormula(rule.formula, values));
        }
      } else {
        const gross = roundMoney(eligibleIndexes.reduce((sum, index) => sum + lines[index].gross, 0));
        const after = roundMoney(eligibleIndexes.reduce((sum, index) => sum + lines[index].after, 0));
        const values: Record<string, number> = baseValues(gross, after, totals.deliveryCharge);
        for (const previousRule of sortedRules) {
          if (previousRule.order >= rule.order) break;
          const previousCode = previousRule.code.trim().toUpperCase();
          values[previousCode] = roundMoney(eligibleIndexes.reduce((sum, index) => sum + (lineAmounts.get(previousCode)?.[index] ?? 0), 0));
        }
        values.RATE = rate;
        values.AMOUNT = rate;
        const amount = roundMoney(evaluateBillFormula(rule.formula, values));
        distribute(amount, eligibleIndexes, amounts);
      }
    }

    const amount = roundMoney(amounts.reduce((sum, value) => sum + value, 0));
    aggregateValues[code] = amount;
    lineValues.forEach((values, index) => { values[code] = amounts[index]; });
    lineAmounts.set(code, amounts);
  }

  const formula = config.dynamicNetTotalFormula?.trim() ?? "";
  if (!formula) throw new Error("The Net Total formula is not configured in the database.");
  const netTotal = roundMoney(evaluateBillFormula(formula, aggregateValues));
  if (!Number.isFinite(netTotal) || netTotal < 0) throw new Error("Net Total formula returned an invalid amount.");

  const ruleAmount = (rule: DynamicForwardRule | undefined) => rule ? aggregateValues[rule.code.toUpperCase()] ?? 0 : 0;
  const findRule = (codes: string[], names: string[]) => sortedRules.find((rule) => codes.includes(rule.code.toUpperCase()) || names.includes(normalized(rule.name)));
  const serviceChargeRule = findRule(["SC"], ["service charge"]);
  const tdlRule = findRule(["TDL"], ["tdl"]);
  const otherVatRule = findRule(["OVAT"], ["other vat"]);
  const vatRule = findRule(["VAT"], ["vat"]);
  const dynamicBreakdown = sortedRules
    .filter((rule) => rule.enabled && rule.modes.includes(config.mode))
    .map((rule) => ({ code: rule.code, name: rule.name, amount: ruleAmount(rule) }));
  const lineAfterTotal = roundMoney(lines.reduce((sum, line) => sum + line.after, 0));
  let allocatedNet = 0;
  const lineResults = lines.map((line, index) => {
    const net = index === lines.length - 1
      ? roundMoney(netTotal - allocatedNet)
      : lineAfterTotal > 0 ? roundMoney(netTotal * line.after / lineAfterTotal) : roundMoney(netTotal / lines.length);
    allocatedNet = roundMoney(allocatedNet + net);
    const dynamicValues = Object.fromEntries(sortedRules.map((rule) => [rule.code, lineAmounts.get(rule.code.toUpperCase())?.[index] ?? 0]));
    const valueFor = (rule: DynamicForwardRule | undefined) => rule ? dynamicValues[rule.code] ?? 0 : 0;
    return {
      gross: line.gross, discount: line.discount, grossAfterDiscount: line.after,
      serviceCharge: valueFor(serviceChargeRule), tdl: valueFor(tdlRule), otherVat: valueFor(otherVatRule), vat: valueFor(vatRule),
      netTotal: net, dynamicValues,
    };
  });
  return {
    gross: totals.gross, discount: totals.discount, grossAfterDiscount: totals.grossAfterDiscount,
    serviceCharge: ruleAmount(serviceChargeRule), tdl: ruleAmount(tdlRule), otherVat: ruleAmount(otherVatRule),
    otherVatName: otherVatRule?.name || config.otherVatName, vat: ruleAmount(vatRule), deliveryCharge: totals.deliveryCharge,
    netTotal, dynamicBreakdown,
    ...(input.lines?.length ? { lines: lineResults } : {}),
  };
}

/**
 * Rates are percentages (10 means 10%). Other VAT follows the configured
 * rule and item tax selection; service charge still excludes ExclSerChg lines.
 * TDL is line-calculated and bill VAT remains based on the combined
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

  if (config.dynamicRules !== undefined) {
    return calculateDynamicTotal(input, config, { gross, discount, grossAfterDiscount, deliveryCharge });
  }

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
      const otherVat = config.otherVatEnabled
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

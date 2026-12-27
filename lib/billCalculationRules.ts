export type BillRuleGroup = "BASE" | "DISCOUNT" | "RULE" | "TOTAL";
export type BillRuleType = "BASE" | "DISCOUNT" | "TAX" | "CHARGE" | "TOTAL";
export type BillRateType = "SOURCE" | "PERCENT" | "FIXED" | "INPUT" | "NONE";
export type BillCalculationScope = "LINE" | "BILL";
export type BillCalculationRule = {
  ruleCode: string;
  displayName: string;
  groupCode: BillRuleGroup;
  ruleType: BillRuleType;
  rateType: BillRateType;
  amount: number;
  formula: string;
  calculationScope: BillCalculationScope;
  applyDI: boolean;
  applyTA: boolean;
  applyDL: boolean;
  applyPU: boolean;
  itemWiseCalculation: boolean;
  calcOrder: number;
  displayOrder: number;
  isEnabled: boolean;
};

const LABEL_TO_CODE: Record<string, string> = {
  "sales amount": "SALES_VALUE",
  "gross": "SV",
  "gross after discount": "GROSS_AFTER_DISCOUNT",
  "sum of sales value": "SV",
  "sales value": "SV",
  "line item discount": "LID",
  "item-wise discount": "LID",
  "bill-wise discount": "BWD",
  "order-wise discount": "BWD",
  "customer discount": "CUD",
  "service charge": "SC",
  "tdl": "TDL",
  "other vat": "OVAT",
  "vat": "VAT",
  "delivery amount": "DELIVERY_AMOUNT",
  "delivery charge": "DELIVERY_AMOUNT",
  "rate": "RATE",
  "fixed amount": "AMOUNT",
};

const CODE_TO_LABEL: Record<string, string> = {
  SALES_VALUE: "Sales amount",
  SV: "Sales amount",
  GROSS: "Sales amount",
  AFTER_DISCOUNT: "Gross After Discount",
  GROSS_AFTER_DISCOUNT: "Gross After Discount",
  LID: "Line item discount",
  LINE_ITEM_DISCOUNT: "Line item discount",
  BWD: "Bill-wise discount",
  BILL_DISCOUNT: "Bill-wise discount",
  CUD: "Customer discount",
  CUSTOMER_DISCOUNT: "Customer discount",
  SC: "Service charge",
  TDL: "TDL",
  OVAT: "Other VAT",
  VAT: "VAT",
  DELIVERY: "Delivery amount",
  DELIVERY_AMOUNT: "Delivery amount",
  RATE: "Rate",
  AMOUNT: "Fixed amount",
};

const OPERATOR_TO_CODE: Record<string, string> = { "−": "-", "–": "-", "×": "*", "÷": "/" };
const CODE_TO_OPERATOR: Record<string, string> = { "-": "−", "*": "×", "/": "÷" };

/** Convert the visual token list into the canonical formula stored in SQL. */
export function formulaTokensToExpression(tokens: string[]): string {
  return tokens.map((raw) => {
    const token = raw.trim();
    if (!token) throw new Error("Formula contains an empty component.");
    const operator = OPERATOR_TO_CODE[token] ?? token;
    if (["+", "-", "*", "/", "(", ")"].includes(operator)) return operator;
    if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) return token;
    const code = LABEL_TO_CODE[token.toLocaleLowerCase()] ?? (/^[A-Za-z][A-Za-z0-9_]*$/.test(token) ? token.toUpperCase() : "");
    if (!code) throw new Error(`Unsupported formula component: ${token}`);
    return `[${code}]`;
  }).join(" ");
}

/** Convert a stored canonical formula back into the visible formula-builder tokens. */
export function expressionToFormulaTokens(formula: string, codeLabels: Record<string, string> = {}): string[] {
  const tokens: string[] = [];
  const pattern = /\s*(\[[A-Za-z][A-Za-z0-9_]*\]|(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/])\s*/gy;
  let index = 0;
  while (index < formula.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(formula);
    if (!match || match.index !== index) throw new Error("Stored formula has an invalid token.");
    const token = match[1];
    if (token.startsWith("[")) {
      const code = token.slice(1, -1).toUpperCase();
      tokens.push(codeLabels[code] ?? CODE_TO_LABEL[code] ?? code);
    } else {
      tokens.push(CODE_TO_OPERATOR[token] ?? token);
    }
    index = pattern.lastIndex;
  }
  return tokens;
}

type FormulaNode =
  | { kind: "number"; value: number }
  | { kind: "variable"; name: string }
  | { kind: "unary"; operator: "+" | "-"; child: FormulaNode }
  | { kind: "binary"; operator: "+" | "-" | "*" | "/"; left: FormulaNode; right: FormulaNode };

function parseFormula(expression: string): FormulaNode {
  const tokens: string[] = [];
  const pattern = /\s*(\[[A-Za-z][A-Za-z0-9_]*\]|(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/])\s*/gy;
  let index = 0;
  while (index < expression.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(expression);
    if (!match || match.index !== index) throw new Error("Formula contains an unsupported character or token.");
    tokens.push(match[1]);
    index = pattern.lastIndex;
  }
  if (!tokens.length) throw new Error("Formula is empty.");

  let cursor = 0;
  const parseExpression = (): FormulaNode => {
    let node = parseTerm();
    while (tokens[cursor] === "+" || tokens[cursor] === "-") {
      const operator = tokens[cursor++] as "+" | "-";
      node = { kind: "binary", operator, left: node, right: parseTerm() };
    }
    return node;
  };
  const parseTerm = (): FormulaNode => {
    let node = parseFactor();
    while (tokens[cursor] === "*" || tokens[cursor] === "/") {
      const operator = tokens[cursor++] as "*" | "/";
      node = { kind: "binary", operator, left: node, right: parseFactor() };
    }
    return node;
  };
  const parseFactor = (): FormulaNode => {
    const token = tokens[cursor];
    if (token === "+" || token === "-") {
      cursor += 1;
      return { kind: "unary", operator: token, child: parseFactor() };
    }
    if (token === "(") {
      cursor += 1;
      const child = parseExpression();
      if (tokens[cursor] !== ")") throw new Error("Formula parentheses are not balanced.");
      cursor += 1;
      return child;
    }
    if (!token) throw new Error("Formula ends before an operand.");
    cursor += 1;
    if (token.startsWith("[")) return { kind: "variable", name: token.slice(1, -1).toUpperCase() };
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("Formula contains an invalid number.");
    return { kind: "number", value };
  };

  const root = parseExpression();
  if (cursor !== tokens.length) throw new Error("Formula has an unexpected operator or closing parenthesis.");
  return root;
}

/** Validate and safely evaluate formulas without eval or dynamic SQL. */
export function evaluateBillFormula(expression: string, values: Record<string, number>): number {
  const root = parseFormula(expression);
  const evaluate = (node: FormulaNode): number => {
    if (node.kind === "number") return node.value;
    if (node.kind === "variable") {
      const value = values[node.name];
      if (!Number.isFinite(value)) throw new Error(`Formula variable ${node.name} is missing or invalid.`);
      return value;
    }
    if (node.kind === "unary") {
      const value = evaluate(node.child);
      return node.operator === "-" ? -value : value;
    }
    const left = evaluate(node.left);
    const right = evaluate(node.right);
    if (node.operator === "+") return left + right;
    if (node.operator === "-") return left - right;
    if (node.operator === "*") return left * right;
    if (right === 0) throw new Error("Formula cannot divide by zero.");
    return left / right;
  };
  const result = evaluate(root);
  if (!Number.isFinite(result)) throw new Error("Formula result is not a finite number.");
  return result;
}

export function validateBillFormula(expression: string): void {
  parseFormula(expression);
}

// Shared, client-safe types for agent-generated reports.
// The model chooses the structure; it never supplies executable code.
export type AiOutput =
  | "auto"
  | "pdf"
  | "excel"
  | "word"
  | "csv"
  | "html"
  | "json"
  | "image"
  | "chat";

export type ReportFormat = "currency" | "number" | "percent";
export type ReportCell = string | number | null;

export type AgentChartType =
  | "bar"
  | "horizontal_bar"
  | "stacked_bar"
  | "line"
  | "area"
  | "combo"
  | "pie"
  | "doughnut"
  | "radar"
  | "scatter"
  | "funnel";

export type AgentChart = {
  type: AgentChartType;
  title: string;
  labels: string[];
  datasets: { label: string; data: number[] }[];
  format?: ReportFormat;
};

export type AgentTable = {
  title?: string;
  columns: string[];
  rows: ReportCell[][];
};

export type AgentReportBlock =
  | { type: "text"; text: string }
  | { type: "note"; text: string }
  | { type: "table"; table: AgentTable }
  | { type: "chart"; chart: AgentChart };

export type AgentReport = {
  title: string;
  answer: string;
  output: AiOutput;
  blocks: AgentReportBlock[];
};

export type AiTokenUsage = {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** False when the provider did not return a usage object. */
  reported: boolean;
};

export type AgentContext = {
  question: string;
  reportTitle?: string;
  answer?: string;
};

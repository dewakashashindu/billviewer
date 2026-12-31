import { notFound } from "next/navigation";
import DesignSettingsWorkspace from "@/components/DesignSettingsWorkspace";

export const dynamic = "force-dynamic";

const sections = ["theme-colors", "fonts-text", "dining-table-colors", "pos-header", "receipt-kot-print", "other-documents"] as const;
type Section = typeof sections[number];

export default async function DesignSettingsPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!sections.includes(section as Section)) notFound();
  return <DesignSettingsWorkspace activeSection={section as Section} />;
}

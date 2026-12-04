import { notFound } from "next/navigation";
import { renderScreenAccess } from "@/lib/screenAccess";
import PickMeLiveOrdersWorkspace from "@/components/pickme/PickMeLiveOrdersWorkspace";
import PickMeOrderHistoryWorkspace from "@/components/pickme/PickMeOrderHistoryWorkspace";
import PickMeBlankPage from "@/components/pickme/PickMeBlankPage";

export const dynamic = "force-dynamic";

const screenMap: Record<string, string> = {
  "live-orders": "pickme-live-orders",
  "order-history": "pickme-order-history",
  menu: "pickme-menu",
  "sku-management": "pickme-sku",
  "outlet-status": "pickme-outlet",
  settings: "pickme-settings",
};

export default async function PickMePage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const screenId = screenMap[section];
  if (!screenId) notFound();

  let content: React.ReactNode;
  if (section === "live-orders") {
    content = <PickMeLiveOrdersWorkspace />;
  } else if (section === "order-history") {
    content = <PickMeOrderHistoryWorkspace />;
  } else {
    content = <PickMeBlankPage />;
  }

  return renderScreenAccess(`${screenId}:VIEW`, content);
}

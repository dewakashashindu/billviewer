import PosWorkspace from "@/components/pos/PosWorkspace";
import { renderScreenAccess } from "@/lib/screenAccess";
import "./pos.css";
import "./pos-payment.css";
import "./order-notepad.css";

export const dynamic = "force-dynamic";

export default async function PointOfSalePage() {
  return renderScreenAccess("pos:VIEW", <PosWorkspace />);
}

import "./menu-item-setup.css";
import ScreenAccess from "@/components/ScreenAccess";
import BillingMenuItemSetup from "@/components/BillingMenuItemSetup";

export const dynamic = "force-dynamic";

export default function Page() {
  return <ScreenAccess permission="void-approval:VIEW"><BillingMenuItemSetup /></ScreenAccess>;
}

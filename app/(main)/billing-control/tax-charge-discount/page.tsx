import "./tax-charge-discount.css";
import ScreenAccess from "@/components/ScreenAccess";
import TaxChargeDiscountSetup from "@/components/TaxChargeDiscountSetup";

export const dynamic = "force-dynamic";

export default function Page() {
  return <ScreenAccess permission="void-approval:VIEW"><TaxChargeDiscountSetup /></ScreenAccess>;
}

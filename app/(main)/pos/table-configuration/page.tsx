import RestaurantFloorPlanDesigner from "@/components/pos/RestaurantFloorPlanDesigner";
import { renderScreenAccess } from "@/lib/screenAccess";
import "../floor-plan-designer.css";

export const dynamic = "force-dynamic";

export default async function TableConfigurationPage() {
  return renderScreenAccess("pos:VIEW", <RestaurantFloorPlanDesigner />);
}

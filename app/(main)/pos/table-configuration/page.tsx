import TableLayoutDesignerWorkspace from "@/components/pos/TableLayoutDesignerWorkspace";
import { renderScreenAccess } from "@/lib/screenAccess";
import "../table-layout-designer.css";

export const dynamic = "force-dynamic";

export default async function TableConfigurationPage() {
  return renderScreenAccess("pos:VIEW", <TableLayoutDesignerWorkspace />);
}

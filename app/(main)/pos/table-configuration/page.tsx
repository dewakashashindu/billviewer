import TableConfigurationWorkspace from "@/components/pos/TableConfigurationWorkspace";
import { renderScreenAccess } from "@/lib/screenAccess";
import "../table-configuration.css";

export const dynamic = "force-dynamic";

export default async function TableConfigurationPage() {
  return renderScreenAccess("pos:VIEW", <TableConfigurationWorkspace />);
}

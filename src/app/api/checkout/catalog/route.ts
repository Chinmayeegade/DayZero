import { connection } from "next/server";
import { checkoutConfigured, loadCatalog } from "@/lib/bilt/checkout";

export async function GET() {
  await connection(); // per-request: the catalog/config can change without a rebuild
  const catalog = await loadCatalog();
  return Response.json({ configured: checkoutConfigured(), catalog: catalog ?? [], catalogAvailable: Boolean(catalog) });
}

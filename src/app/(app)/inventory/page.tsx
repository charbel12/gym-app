import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { InventoryForms } from "@/components/inventory/inventory-forms";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { getSettings, listAllProducts } from "@/lib/queries";

export default async function InventoryPage() {
  const products = await listAllProducts();
  const settings = await getSettings();
  const lowCount = products.filter(
    (p) => p.active && p.quantityOnHand <= p.lowStockThreshold,
  ).length;

  return (
    <div>
      <PageHeader
        title="Inventory"
        description={
          lowCount
            ? `${lowCount} SKU${lowCount === 1 ? "" : "s"} at or below low-stock threshold`
            : "Stock levels for supplements, merch, and retail"
        }
        action={<InventoryForms mode="create" />}
      />

      {products.length === 0 ? (
        <div className="border border-[var(--sc-border)] bg-white p-8 text-center">
          <p className="text-[var(--sc-subtle)]">No products yet.</p>
          <div className="mt-4 flex justify-center">
            <InventoryForms mode="create" />
          </div>
        </div>
      ) : (
        <div className="overflow-hidden border border-[var(--sc-border)] bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Price</TableHead>
                <TableHead />
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => {
                const low = p.quantityOnHand <= p.lowStockThreshold;
                return (
                  <TableRow key={p.id} className="transition-colors hover:bg-[#f7f7f7]">
                    <TableCell className="font-medium">
                      {p.name}
                      {!p.active ? (
                        <span className="ml-2 text-xs text-[var(--sc-subtle)]">
                          (inactive)
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{p.sku}</TableCell>
                    <TableCell>{p.quantityOnHand}</TableCell>
                    <TableCell>
                      {formatMoney(p.priceCents, settings)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={
                          p.quantityOnHand < 0
                            ? "check stock"
                            : low
                              ? "low"
                              : "ok"
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <InventoryForms mode="adjust" product={p} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

import { ExportLink } from "@/components/export-link";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import {
  AddProductDialog,
  AdjustStockDialog,
  CostDialog,
} from "@/components/inventory/inventory-forms";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { StatusBadge } from "@/components/status-badge";
import { usdCentsToDisplay } from "@/lib/money";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { getSettings, listAllProducts } from "@/lib/queries";
import { cn } from "@/lib/utils";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; add?: string }>;
}) {
  const params = await searchParams;
  const lowOnly = params.filter === "low";
  const settings = await getSettings();
  const all = await listAllProducts();
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const isLow = (p: (typeof all)[number]) =>
    p.active && p.quantityOnHand <= p.lowStockThreshold;
  const lowCount = all.filter(isLow).length;
  // Low stock first, then by name.
  const products = (lowOnly ? all.filter(isLow) : [...all]).sort(
    (a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name),
  );

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Stock for supplements, merchandise and drinks"
        action={
          <div className="flex flex-wrap gap-2">
          {owner ? <ExportLink kind="stock" /> : null}
          <AddProductDialog
            key={params.add ?? "closed"}
            currency={settings.currency}
            defaultOpen={Boolean(params.add)}
          />
          </div>
        }
      />

      <nav aria-label="Filter products" className="mb-4 flex gap-2">
        {[
          { href: "/inventory", label: "All", count: all.length, on: !lowOnly },
          {
            href: "/inventory?filter=low",
            label: "Low stock",
            count: lowCount,
            on: lowOnly,
          },
        ].map((item) => (
          <Link
            key={item.label}
            href={item.href}
            prefetch={false}
            aria-current={item.on ? "true" : undefined}
            className={cn(
              "sc-pressable inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium max-sm:min-h-11",
              item.on
                ? "border-ink bg-ink text-surface"
                : "border-line bg-surface hover:bg-neutral-tint",
            )}
          >
            {item.label}
            <span className="tabular-nums opacity-80">{item.count}</span>
          </Link>
        ))}
      </nav>

      <Panel flush>
        {products.length === 0 ? (
          <EmptyState>
            {lowOnly ? "Nothing is running low." : "No products yet."}
          </EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Product" },
              { header: "SKU" },
              { header: "Price", end: true },
              { header: "Status" },
              { header: "Stock", end: true },
            ]}
            rows={products.map((p) => ({
              key: p.id,
              cells: [
                <span key="name" className="font-medium">
                  {p.name}
                </span>,
                p.sku,
                <span key="price">
                  <MoneyText cents={p.priceCents} money={settings} />
                  {owner ? (
                    <CostDialog
                      key={String(p.costCents)}
                      productId={p.id}
                      name={p.name}
                      cost={
                        p.costCents === null
                          ? null
                          : usdCentsToDisplay(
                              p.costCents,
                              settings.currency,
                              settings.usdToLbpRate,
                            )
                      }
                    />
                  ) : null}
                </span>,
                <StatusBadge
                  key="status"
                  status={
                    p.quantityOnHand < 0
                      ? "check stock"
                      : !p.active
                        ? "inactive"
                        : isLow(p)
                          ? "low"
                          : "ok"
                  }
                />,
                <span
                  key="stock"
                  className="inline-flex items-center justify-end gap-2"
                >
                  <AdjustStockDialog product={p} direction={-1} />
                  <span className="w-10 text-center font-semibold">
                    {p.quantityOnHand}
                  </span>
                  <AdjustStockDialog product={p} direction={1} />
                </span>,
              ],
            }))}
          />
        )}
      </Panel>
    </div>
  );
}

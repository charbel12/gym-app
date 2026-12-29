import { ExportLink } from "@/components/export-link";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { LiveSearch } from "@/components/live-search";
import { EmptyState } from "@/components/empty-state";
import {
  AddProductDialog,
  AdjustStockDialog,
  EditProductDialog,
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
  searchParams: Promise<{
    filter?: string;
    add?: string;
    q?: string;
    sort?: string;
  }>;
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
  const shown = (cents: number) =>
    usdCentsToDisplay(cents, settings.currency, settings.usdToLbpRate);
  const term = params.q?.trim().toLowerCase() ?? "";
  const [key, reverse] = (params.sort ?? "").split("-");
  const byName = (a: (typeof all)[number], b: (typeof all)[number]) =>
    a.name.localeCompare(b.name);
  // Unless a column is chosen, low stock comes first, then by name.
  const order =
    key === "name"
      ? byName
      : key === "price"
        ? (a: (typeof all)[number], b: (typeof all)[number]) =>
            a.priceCents - b.priceCents || byName(a, b)
        : key === "stock"
          ? (a: (typeof all)[number], b: (typeof all)[number]) =>
              a.quantityOnHand - b.quantityOnHand || byName(a, b)
          : (a: (typeof all)[number], b: (typeof all)[number]) =>
              Number(isLow(b)) - Number(isLow(a)) || byName(a, b);
  const products = (lowOnly ? all.filter(isLow) : all)
    .filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(term))
    .sort((a, b) => (reverse ? order(b, a) : order(a, b)));

  const href = (values: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(values)) {
      if (value) query.set(name, value);
    }
    return query.size ? `/inventory?${query}` : "/inventory";
  };
  const sortHeader = (column: "name" | "price" | "stock") => ({
    href: href({
      q: params.q,
      filter: params.filter,
      sort: params.sort === column ? `${column}-desc` : column,
    }),
    direction:
      params.sort === column
        ? ("ascending" as const)
        : params.sort === `${column}-desc`
          ? ("descending" as const)
          : undefined,
  });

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

      <div className="mb-4 space-y-3">
      <LiveSearch
        term={params.q ?? ""}
        pathname="/inventory"
        keep={{ filter: params.filter, sort: params.sort }}
        label="Search products by name or SKU"
        placeholder="Search name or SKU…"
      />
      <nav aria-label="Filter products" className="flex flex-wrap gap-2">
        {[
          { href: href({ q: params.q, sort: params.sort }), label: "All", count: all.length, on: !lowOnly },
          {
            href: href({ q: params.q, sort: params.sort, filter: "low" }),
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
      </div>

      <Panel flush>
        {products.length === 0 ? (
          <EmptyState>
            {term
              ? "No products match."
              : lowOnly
                ? "Nothing is running low."
                : "No products yet."}
          </EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Product", sort: sortHeader("name") },
              { header: "SKU" },
              { header: "Price", end: true, sort: sortHeader("price") },
              { header: "Status" },
              { header: "Stock", end: true, sort: sortHeader("stock") },
            ]}
            rows={products.map((p) => ({
              key: p.id,
              cells: [
                <span key="name" className="font-medium">
                  <span className="capitalize">{p.name}</span>
                </span>,
                p.sku,
                <span key="price" className="inline-flex items-center justify-end gap-2">
                  <MoneyText cents={p.priceCents} money={settings} />
                  {owner ? (
                    <EditProductDialog
                      // Start the form again after a save.
                      key={`${p.updatedAt}-${settings.currency}`}
                      currency={settings.currency}
                      product={{
                        id: p.id,
                        name: p.name,
                        sku: p.sku,
                        lowStockThreshold: p.lowStockThreshold,
                        price: shown(p.priceCents),
                        cost: p.costCents === null ? null : shown(p.costCents),
                      }}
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
                  <AdjustStockDialog
                    product={p}
                    direction={-1}
                    currency={settings.currency}
                  />
                  <span className="w-10 text-center font-semibold">
                    {p.quantityOnHand}
                  </span>
                  <AdjustStockDialog
                    product={p}
                    direction={1}
                    currency={settings.currency}
                  />
                </span>,
              ],
            }))}
          />
        )}
      </Panel>
    </div>
  );
}

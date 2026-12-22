import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { EmptyState } from "@/components/empty-state";
import { PosClient } from "@/components/sell/pos-client";
import { getSettings, listProducts } from "@/lib/queries";

export default async function SellPage() {
  const products = await listProducts();
  const settings = await getSettings();

  return (
    <div>
      <PageHeader
        title="Sell"
        description="Quick retail checkout"
      />
      {products.length === 0 ? (
        <Panel>
          <EmptyState>Add products in Inventory before selling.</EmptyState>
        </Panel>
      ) : (
        <PosClient
          products={products}
          currency={settings.currency}
          usdToLbpRate={settings.usdToLbpRate}
        />
      )}
    </div>
  );
}

import { PageHeader } from "@/components/page-header";
import { PosClient } from "@/components/sell/pos-client";
import { ensureSeeded, getSettings, listProducts } from "@/lib/queries";

export default async function SellPage() {
  await ensureSeeded();
  const products = (await listProducts()).filter((p) => p.quantityOnHand > 0);
  const settings = await getSettings();

  return (
    <div>
      <PageHeader
        title="Sell"
        description="Quick retail checkout — stock updates automatically"
      />
      <PosClient
        products={products}
        currency={settings.currency}
        usdToLbpRate={settings.usdToLbpRate}
      />
    </div>
  );
}

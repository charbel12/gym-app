import { CheckInDesk } from "@/components/check-in/check-in-desk";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/queries";

export default async function CheckInPage() {
  const settings = await getSettings();
  return (
    <div>
      <PageHeader title="Check-in" description="Who may come in today" />
      <CheckInDesk
        money={{
          currency: settings.currency,
          usdToLbpRate: settings.usdToLbpRate,
        }}
      />
    </div>
  );
}

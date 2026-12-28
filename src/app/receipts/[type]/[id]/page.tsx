import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/closing/print-button";
import { isAuthenticated } from "@/lib/auth";
import { gymDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getReceipt, getSettings } from "@/lib/queries";
import { receiptNumber } from "@/lib/receipt";

/** Narrow enough for an 80mm roll; `?paper=a4` widens it for a sheet. */
export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ paper?: string }>;
}) {
  if (!(await isAuthenticated())) redirect("/login");
  const { type, id } = await params;
  if (type !== "sale" && type !== "payment") notFound();
  const receipt = await getReceipt(type, Number(id));
  if (!receipt) notFound();
  const settings = await getSettings();
  const a4 = (await searchParams).paper === "a4";
  const date = gymDate(receipt.at, settings.timezone);
  const rate = receipt.rate ?? settings.usdToLbpRate;
  const money = (currency: "USD" | "LBP", cents: number) =>
    formatMoney(cents, { currency, usdToLbpRate: rate });

  return (
    <main className="mx-auto w-full max-w-xl p-4 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={type === "sale" ? "/sell" : `/members/${receipt.memberId}`}
          className="text-sm underline"
        >
          Back
        </Link>
        <Link
          href={`/receipts/${type}/${id}${a4 ? "" : "?paper=a4"}`}
          replace
          className="text-sm underline"
        >
          {a4 ? "For an 80mm roll" : "For an A4 sheet"}
        </Link>
        <PrintButton />
      </div>
      <div
        className={`mx-auto bg-surface p-3 text-sm text-ink print:p-0 ${a4 ? "max-w-md" : "max-w-[72mm]"}`}
      >
        <Image
          src="/logo-mark.png"
          alt=""
          width={436}
          height={246}
          unoptimized
          priority
          className="mx-auto mb-1 h-auto w-32"
        />
        <h1 className="text-center font-heading text-lg font-bold">
          {settings.gymName}
        </h1>
        <p className="text-center">
          Receipt {receiptNumber(date, Number(id))}
        </p>
        <p className="mb-2 text-center">{date}</p>
        {receipt.member ? <p>Member: {receipt.member}</p> : null}
        <table className="my-2 w-full border-y border-ink tabular-nums">
          <tbody>
            {receipt.lines.map((line, index) => (
              <tr key={index}>
                <td className="py-1 align-top">
                  {line.label}
                  {line.quantity > 1 ? ` ×${line.quantity}` : ""}
                </td>
                <td className="py-1 text-end align-top">
                  {money("USD", line.cents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="flex justify-between font-semibold">
          <span>Total USD</span>
          <span>{money("USD", receipt.totalCents)}</span>
        </p>
        <p className="flex justify-between font-semibold">
          <span>Total LBP</span>
          <span>{money("LBP", receipt.totalCents)}</span>
        </p>
        <p className="mt-2">
          Paid by {receipt.method}
          {receipt.currency ? ` in ${receipt.currency}` : ""}
        </p>
        <p className="mt-3 text-center">Thank you</p>
      </div>
    </main>
  );
}

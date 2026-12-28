"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  faCashRegister,
  faMinus,
  faPlus,
  faPrint,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { completeSaleAction } from "@/lib/actions";
import { formatMoney } from "@/lib/money";
import { FaIcon } from "@/components/fa-icon";
import { FormError, NativeSelect } from "@/components/form-fields";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Product = {
  id: number;
  name: string;
  priceCents: number;
  quantityOnHand: number;
};

const METHODS = [
  ["cash", "Cash"],
  ["card", "Card"],
  ["transfer", "Transfer"],
] as const;

export function PosClient({
  products,
  currency,
  usdToLbpRate,
}: {
  products: Product[];
  currency: string;
  usdToLbpRate: number;
}) {
  const money = { currency, usdToLbpRate };
  const [cart, setCart] = useState<Record<number, number>>({});
  const [term, setTerm] = useState("");
  const [method, setMethod] = useState("cash");
  const [paidIn, setPaidIn] = useState(currency === "LBP" ? "LBP" : "USD");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [lastSale, setLastSale] = useState<number | null>(null);

  const shown = products.filter((p) =>
    p.name.toLowerCase().includes(term.trim().toLowerCase()),
  );
  const lines = useMemo(
    () =>
      products
        .filter((p) => cart[p.id])
        .map((p) => ({
          product: p,
          quantity: cart[p.id],
          lineTotal: p.priceCents * cart[p.id],
        })),
    [cart, products],
  );
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);

  function setQuantity(product: Product, quantity: number) {
    setError(null);
    setCart((prev) => {
      const next = { ...prev };
      const capped = Math.min(quantity, product.quantityOnHand);
      if (capped <= 0) delete next[product.id];
      else next[product.id] = capped;
      return next;
    });
  }

  function checkout() {
    setError(null);
    const fd = new FormData();
    fd.set(
      "items",
      JSON.stringify(
        lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
      ),
    );
    fd.set("method", method);
    fd.set("paidCurrency", paidIn);
    startTransition(async () => {
      const result = await completeSaleAction(fd);
      if (result && "error" in result && result.error) {
        setError(result.error);
        return;
      }
      setCart({});
      setMethod("cash");
      setLastSale(result && "saleId" in result ? result.saleId : null);
      toast(`Sale recorded · ${formatMoney(total, money)}`);
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem] [&_button:enabled]:cursor-pointer [&_select]:cursor-pointer">
      <div className="min-w-0 space-y-3">
        <Input
          type="search"
          aria-label="Search products"
          placeholder="Search products…"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          className="sm:max-w-sm"
        />
        {shown.length === 0 ? (
          <p className="text-sm text-subtle">No product matches that search.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
            {shown.map((p) => {
              const left = p.quantityOnHand - (cart[p.id] ?? 0);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={left <= 0}
                  onClick={() => setQuantity(p, (cart[p.id] ?? 0) + 1)}
                  className="sc-pressable flex min-h-24 flex-col justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-start hover:border-ink disabled:cursor-not-allowed disabled:bg-neutral-tint disabled:text-neutral disabled:hover:border-line"
                >
                  <span className="capitalize font-medium">{p.name}</span>
                  <span className="flex w-full flex-wrap items-end justify-between gap-1">
                    <span className="font-semibold tabular-nums">
                      {formatMoney(p.priceCents, money)}
                    </span>
                    <span className="text-xs text-subtle">
                      {p.quantityOnHand <= 0
                        ? "Out of stock"
                        : left <= 0
                          ? "All in cart"
                          : `${left} left`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <section
        aria-label="Cart"
        className="h-fit rounded-lg border border-line bg-surface p-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
      >
        <h2 className="font-heading text-base font-semibold">Cart</h2>
        {lines.length === 0 ? (
          <p className="mt-3 text-sm text-subtle">Choose products to add them.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {lines.map(({ product, quantity, lineTotal }) => (
              <li key={product.id} className="space-y-2 py-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="capitalize font-medium">{product.name}</span>
                  <span className="tabular-nums">
                    {formatMoney(lineTotal, money)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="icon-sm"
                    aria-label={`One less ${product.name}`}
                    onClick={() => setQuantity(product, quantity - 1)}
                  >
                    <FaIcon icon={faMinus} />
                  </Button>
                  <span className="w-8 text-center tabular-nums">
                    {quantity}
                  </span>
                  <Button
                    variant="secondary"
                    size="icon-sm"
                    aria-label={`One more ${product.name}`}
                    disabled={quantity >= product.quantityOnHand}
                    onClick={() => setQuantity(product, quantity + 1)}
                  >
                    <FaIcon icon={faPlus} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${product.name}`}
                    className="ms-auto"
                    onClick={() => setQuantity(product, 0)}
                  >
                    <FaIcon icon={faTrash} />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <fieldset className="mt-3">
          <legend className="mb-1 text-xs text-subtle">Payment method</legend>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map(([value, label]) => (
              <label
                key={value}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium max-sm:min-h-11 has-focus-visible:outline-2 has-focus-visible:outline-ink",
                  method === value
                    ? "border-ink bg-ink text-surface"
                    : "border-line bg-surface",
                )}
              >
                <input
                  type="radio"
                  name="method"
                  value={value}
                  checked={method === value}
                  onChange={() => setMethod(value)}
                  className="sr-only"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-3">
          <label htmlFor="paid-in" className="mb-1 block text-xs text-subtle">
            Paid in
          </label>
          <NativeSelect
            id="paid-in"
            value={paidIn}
            onChange={(event) => setPaidIn(event.target.value)}
          >
            <option value="USD">US dollars</option>
            <option value="LBP">Lebanese pounds</option>
          </NativeSelect>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2 font-heading">
          <span className="text-base font-semibold">Total</span>
          <span className="text-end">
            <span className="block text-2xl font-bold tabular-nums">
              {formatMoney(total, money)}
            </span>
            <span className="block text-sm text-subtle tabular-nums">
              {formatMoney(total, {
                currency: currency === "LBP" ? "USD" : "LBP",
                usdToLbpRate,
              })}
            </span>
          </span>
        </div>
        <div className="mt-2">
          <FormError>{error}</FormError>
        </div>
        <Button
          disabled={pending || lines.length === 0}
          onClick={checkout}
          className="mt-2 w-full"
        >
          {pending ? <Spinner /> : <FaIcon icon={faCashRegister} />}
          {pending ? "Recording…" : "Complete sale"}
        </Button>
        {lastSale && lines.length === 0 ? (
          <Link
            href={`/receipts/sale/${lastSale}`}
            prefetch={false}
            className="mt-2 flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium hover:border-ink max-sm:min-h-11"
          >
            <FaIcon icon={faPrint} />
            Print receipt
          </Link>
        ) : null}
      </section>
    </div>
  );
}

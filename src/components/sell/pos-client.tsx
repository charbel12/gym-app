"use client";

import { useMemo, useState, useTransition } from "react";
import { faCashRegister } from "@fortawesome/free-solid-svg-icons";
import { completeSaleAction } from "@/lib/actions";
import { formatMoney } from "@/lib/money";
import { FaIcon } from "@/components/fa-icon";
import { Spinner } from "@/components/spinner";
import { Button } from "@/components/ui/button";

type Product = {
  id: number;
  name: string;
  priceCents: number;
  quantityOnHand: number;
};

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
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const lines = useMemo(() => {
    return products
      .filter((p) => cart[p.id])
      .map((p) => ({
        product: p,
        quantity: cart[p.id],
        lineTotal: p.priceCents * cart[p.id],
      }));
  }, [cart, products]);

  const total = lines.reduce((s, l) => s + l.lineTotal, 0);

  function add(product: Product) {
    setSuccess(null);
    setError(null);
    setCart((prev) => {
      const nextQty = (prev[product.id] || 0) + 1;
      if (nextQty > product.quantityOnHand) return prev;
      return { ...prev, [product.id]: nextQty };
    });
  }

  function dec(id: number) {
    setCart((prev) => {
      const qty = (prev[id] || 0) - 1;
      if (qty <= 0) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: qty };
    });
  }

  function checkout() {
    setError(null);
    setSuccess(null);
    const items = Object.entries(cart).map(([productId, quantity]) => ({
      productId: Number(productId),
      quantity,
    }));
    const fd = new FormData();
    fd.set("items", JSON.stringify(items));
    fd.set("method", "cash");
    startTransition(async () => {
      const result = await completeSaleAction(fd);
      if (result && "error" in result && result.error) {
        setError(result.error);
        return;
      }
      setCart({});
      setSuccess(
        result && "saleId" in result
          ? `Sale #${result.saleId} recorded`
          : "Sale recorded",
      );
    });
  }

  if (products.length === 0) {
    return (
      <p className="border border-[var(--sc-border)] bg-white p-8 text-center text-[var(--sc-subtle)]">
        Add products in Inventory before selling.
      </p>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
      <div className="space-y-2">
        {products.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => add(p)}
            className="sc-pressable flex w-full items-center justify-between border border-[var(--sc-border)] bg-white px-4 py-3.5 text-left hover:bg-[#f7f7f7]"
          >
            <div>
              <p className="font-medium">{p.name}</p>
              <p className="text-xs text-[var(--sc-subtle)]">
                {p.quantityOnHand} in stock
              </p>
            </div>
            <p className="font-semibold">
              {formatMoney(p.priceCents, money)}
            </p>
          </button>
        ))}
      </div>

      <div className="h-fit border border-[var(--sc-border)] bg-[var(--sc-muted)] p-5">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">
          Cart
        </h2>
        {lines.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--sc-subtle)]">
            Tap products to add them.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {lines.map(({ product, quantity, lineTotal }) => (
              <li
                key={product.id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <button
                  type="button"
                  className="text-left hover:underline"
                  onClick={() => dec(product.id)}
                >
                  {product.name} ×{quantity}
                </button>
                <span>{formatMoney(lineTotal, money)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex items-center justify-between font-[family-name:var(--font-display)] text-2xl">
          <span>Total</span>
          <span>{formatMoney(total, money)}</span>
        </div>
        {error ? <p className="sc-fade-in mt-2 text-sm text-red-600">{error}</p> : null}
        {success ? (
          <p className="sc-fade-in mt-2 text-sm text-emerald-700">{success}</p>
        ) : null}
        <Button
          type="button"
          disabled={pending || lines.length === 0}
          onClick={checkout}
          className="mt-3 h-10 w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
        >
          {pending ? <Spinner /> : <FaIcon icon={faCashRegister} />}
          {pending ? "Recording…" : "Complete sale"}
        </Button>
      </div>
    </div>
  );
}

import { z } from "zod";
import { UserError } from "./transaction";

export const paymentMethod = z.enum(["cash", "card", "transfer"], {
  error: "Choose cash, card or transfer",
});

export const saleItemsInput = z
  .array(
    z.object({
      productId: z.int({ error: "Invalid product" }),
      quantity: z
        .int({ error: "Quantity must be a whole number" })
        .min(1, "Quantity must be at least 1"),
    }),
    { error: "Invalid cart" },
  )
  .min(1, "Cart is empty")
  // A product listed twice must pass the stock check as one total.
  .transform((items) => {
    const merged = new Map<number, number>();
    for (const item of items) {
      merged.set(
        item.productId,
        (merged.get(item.productId) ?? 0) + item.quantity,
      );
    }
    return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
  });

export const money = z
  .string()
  .trim()
  .min(1, "Enter an amount")
  .transform(Number)
  .pipe(
    z
      .number({ error: "Enter a valid amount" })
      .finite("Enter a valid amount")
      .min(0, "Amounts cannot be negative"),
  );

export const durationDays = z
  .int({ error: "Duration must be a whole number of days" })
  .min(1, "Duration must be at least 1 day");

export const stockCount = z
  .int({ error: "Use a whole number" })
  .min(0, "Stock values cannot be negative");

export const stockDelta = z
  .int({ error: "Use a whole number" })
  .refine((n) => n !== 0, "Enter a change other than zero");

export const classCredits = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? Number(value) : null))
  .pipe(stockCount.nullable());

/** The value, or a `UserError` with the first thing that is wrong with it. */
export function valid<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new UserError(result.error.issues[0]?.message ?? "Invalid input");
  }
  return result.data;
}

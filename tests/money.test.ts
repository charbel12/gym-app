import { describe, expect, it } from "vitest";
import {
  displayToUsdCents,
  formatMoney,
  normalizeCurrency,
  usdCentsToDisplay,
} from "@/lib/money";

describe("money", () => {
  it("converts USD cents to display units", () => {
    expect(usdCentsToDisplay(7900, "USD")).toBe(79);
    expect(usdCentsToDisplay(7900, "LBP", 89500)).toBe(7_070_500);
  });

  it("parses display amounts into USD cents with rounding", () => {
    expect(displayToUsdCents("79", "USD")).toBe(7900);
    expect(displayToUsdCents("10.005", "USD")).toBe(1001);
    expect(displayToUsdCents("7070500", "LBP", 89500)).toBe(7900);
    expect(displayToUsdCents("1000", "LBP", 89500)).toBe(1);
  });

  it("treats invalid input as zero and unknown currencies as USD", () => {
    expect(displayToUsdCents("abc", "USD")).toBe(0);
    expect(displayToUsdCents("", "LBP", 89500)).toBe(0);
    expect(normalizeCurrency("EUR")).toBe("USD");
  });

  it("formats both currencies", () => {
    expect(formatMoney(7900, "USD")).toBe("$79.00");
    expect(formatMoney(100, "LBP", 89500)).toContain("89,500");
  });
});

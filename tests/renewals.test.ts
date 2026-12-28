import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "./helpers/db";
import { addDays } from "@/lib/dates";
import { toWhatsAppNumber } from "@/lib/phone";
import {
  DEFAULT_REMINDER_TEMPLATE,
  renderReminder,
  unknownPlaceholders,
  whatsappLink,
} from "@/lib/reminder";

describe("phone numbers", () => {
  it.each([
    ["+961 3 123 456", "9613123456"],
    ["03 123456", "9613123456"],
    ["+961 03 123456", "9613123456"],
    ["70/123456", "96170123456"],
    ["0096170123456", "96170123456"],
    ["961 70 123 456", "96170123456"],
    ["(+1) 415-555-0142", "14155550142"],
    ["٠٣ ١٢٣٤٥٦", "9613123456"],
  ])("reads %s", (raw, digits) => {
    expect(toWhatsAppNumber(raw, "961")).toBe(digits);
  });

  it.each(["", "   ", null, "call me", "12345", "+1234567890123456"])(
    "refuses %s",
    (raw) => expect(toWhatsAppNumber(raw, "961")).toBeNull(),
  );
});

describe("reminder message", () => {
  const values = {
    name: "مايا & Sam",
    plan: "Monthly 💪",
    gym: "Spring Club",
    date: "3 January 2027",
  };

  it("fills placeholders and survives the link", () => {
    const text = renderReminder("مرحبا {name}\n{plan} @ {gym}: {date}", values);
    expect(text).toBe(
      "مرحبا مايا & Sam\nMonthly 💪 @ Spring Club: 3 January 2027",
    );
    const url = new URL(whatsappLink("9613123456", text));
    expect(url.pathname).toBe("/9613123456");
    expect(url.searchParams.get("text")).toBe(text);
  });

  it("does not fill a value's own braces again", () => {
    expect(renderReminder("{name}", { ...values, name: "{plan}" })).toBe(
      "{plan}",
    );
  });

  it("names unknown placeholders", () => {
    expect(unknownPlaceholders(DEFAULT_REMINDER_TEMPLATE)).toEqual([]);
    expect(unknownPlaceholders("{name} {price} {}")).toEqual(["{price}", "{}"]);
  });
});

describe("renewal list", () => {
  let ctx: Awaited<ReturnType<typeof createTestDb>>;
  let m: typeof import("@/data/mutations");
  let q: typeof import("@/data/queries");
  let s: typeof import("@/db/schema");
  let db: import("@/db").AppDb;
  let today: string;
  let planId: number;

  beforeAll(async () => {
    ctx = await createTestDb();
    m = await import("@/data/mutations");
    q = await import("@/data/queries");
    s = await import("@/db/schema");
    db = await (await import("@/db")).getOperationalDb();
    today = await q.getToday();
    await m.createPlan({ name: "Monthly", durationDays: 30, price: "50" });
    planId = (await q.listPlans())[0].id;
  });
  afterAll(() => ctx.cleanup());

  async function memberEnding(name: string, days: number) {
    const result = await m.createMember({ fullName: name, planId });
    if (!("memberId" in result)) throw new Error(result.error);
    const sub = (await q.getMemberDetail(result.memberId))!.subscriptions[0];
    db.update(s.subscriptions)
      .set({ endDate: addDays(today, days) })
      .where(eq(s.subscriptions.id, sub.id))
      .run();
    return { memberId: result.memberId, subscriptionId: sub.id };
  }

  const names = async (tab: "week" | "month" | "expired") =>
    (await q.listRenewals(tab)).rows.map((r) => r.memberName);

  it("sorts members into the three tabs", async () => {
    await memberEnding("Today", 0);
    await memberEnding("Week", 7);
    await memberEnding("Month", 30);
    await memberEnding("Later", 31);
    await memberEnding("Lapsed", -1);
    await memberEnding("Long gone", -31);
    expect(await names("week")).toEqual(["Today", "Week"]);
    expect(await names("month")).toEqual(["Today", "Week", "Month"]);
    expect(await names("expired")).toEqual(["Lapsed"]);
  });

  it("drops a member as soon as they renew or take another plan", async () => {
    const renewed = await memberEnding("Renews", 2);
    const switched = await memberEnding("Switches", -2);
    await m.renewSubscription({ subscriptionId: renewed.subscriptionId });
    await m.assignSubscription({ memberId: switched.memberId, planId });
    expect(await names("month")).not.toContain("Renews");
    expect(await names("expired")).not.toContain("Switches");
  });

  it("remembers when a message was last opened", async () => {
    const row = (await q.listRenewals("week")).rows[0];
    expect(row.remindedAt).toBeNull();
    await m.recordReminder({ subscriptionId: row.id, createdBy: "desk@test" });
    expect((await q.listRenewals("week")).rows[0].remindedAt).not.toBeNull();
  });

  it("refuses a template with an unknown placeholder", async () => {
    expect(
      await m.setReminderSettings({ template: "{price}", countryCode: "961" }),
    ).toEqual({ error: "Unknown placeholder: {price}" });
    expect(
      await m.setReminderSettings({ template: "Hi {name}", countryCode: "+1" }),
    ).toEqual({ ok: true });
  });
});

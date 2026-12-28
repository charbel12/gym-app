/**
 * `npm run bench` (after `npm run build`): time every page of the production
 * server against a large temporary database, then remove it.
 *
 * `npm run bench -- --years 1,5,10,20` is the scalability test: the same pages
 * against that many years of a busy gym, plus requests made all at once, the
 * server's start-up and the daily backup.
 */
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import Database from "better-sqlite3";
import { migrateSqlite } from "../src/db/migrate.ts";
import { root } from "./standalone-assets.mjs";

const PASSWORD = "bench-password";
const RUNS = 6;
const DAY = 86_400_000;
/** What one year adds at a busy gym: about 250 visits and 55 sales a day. */
const PER_YEAR = {
  members: 600,
  subscriptions: 6000,
  sales: 20_000,
  checkIns: 90_000,
};
const AT_ONCE = 10;

const yearsFlag = process.argv.indexOf("--years");
const YEARS =
  yearsFlag < 0
    ? [null]
    : process.argv[yearsFlag + 1].split(",").map(Number);

let COUNTS;
let SPAN_DAYS;
let dataDir;

function size(years) {
  SPAN_DAYS = years ? Math.max(720, years * 365) : 720;
  COUNTS = years
    ? Object.fromEntries(
        Object.entries(PER_YEAR).map(([name, n]) => [name, n * years]),
      )
    : { members: 2000, subscriptions: 6000, sales: 8000, checkIns: 100_000 };
}

function populate() {
  const sqlite = new Database(path.join(dataDir, "gym.sqlite"));
  sqlite.pragma("journal_mode = WAL");
  migrateSqlite(sqlite);

  const now = Date.now();
  const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
  const date = (daysAgo) => iso(daysAgo).slice(0, 10);
  const insert = (table, row) => {
    const columns = Object.keys(row);
    const statement = (insert[table] ??= sqlite.prepare(
      `INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
    ));
    statement.run(...Object.values(row));
  };

  sqlite.transaction(() => {
    for (let id = 1; id <= 4; id++) {
      insert("plans", {
        id,
        name: `Plan ${id}`,
        duration_days: 30 * id,
        price_cents: 4000 * id,
        created_at: iso(900),
        updated_at: iso(900),
      });
    }
    for (let id = 1; id <= COUNTS.members; id++) {
      insert("members", {
        id,
        full_name: `Member ${String(id).padStart(5, "0")}`,
        email: `member${id}@example.com`,
        phone: `+961 70 ${String(id).padStart(6, "0")}`,
        created_at: iso(700),
        updated_at: iso(700),
      });
    }
    for (let id = 1; id <= COUNTS.subscriptions; id++) {
      const memberId = ((id - 1) % COUNTS.members) + 1;
      // Spread end dates so some are active, some expiring, most expired.
      const startedAgo = (id * 7) % SPAN_DAYS;
      const planId = (id % 4) + 1;
      insert("subscriptions", {
        id,
        member_id: memberId,
        plan_id: planId,
        status: "active",
        start_date: date(startedAgo),
        end_date: date(startedAgo - 30 * planId),
        created_at: iso(startedAgo),
        updated_at: iso(startedAgo),
      });
      // One in twenty still owes half.
      insert("charges", {
        id,
        member_id: memberId,
        subscription_id: id,
        amount_cents: 4000 * planId * (id % 20 === 0 ? 1.5 : 1),
        charged_at: iso(startedAgo),
        created_at: iso(startedAgo),
        updated_at: iso(startedAgo),
      });
      insert("payments", {
        id,
        member_id: memberId,
        subscription_id: id,
        amount_cents: 4000 * planId,
        method: "cash",
        note: `Plan ${planId}`,
        tendered_currency: "USD",
        tendered_amount: 4000 * planId,
        usd_to_lbp_rate: 89500,
        paid_at: iso(startedAgo),
        created_at: iso(startedAgo),
        updated_at: iso(startedAgo),
      });
    }
    for (let id = 1; id <= 20; id++) {
      insert("products", {
        id,
        name: `Product ${id}`,
        sku: `SKU-${id}`,
        price_cents: 100 * id,
        quantity_on_hand: 500,
        created_at: iso(900),
        updated_at: iso(900),
      });
      insert("stock_moves", {
        id,
        product_id: id,
        delta: 500,
        reason: "Initial stock",
        created_at: iso(900),
        updated_at: iso(900),
      });
    }
    for (let id = 1; id <= COUNTS.sales; id++) {
      const at = iso((id * 3) % SPAN_DAYS);
      const productId = (id % 20) + 1;
      insert("sales", {
        id,
        total_cents: 100 * productId,
        tendered_currency: "USD",
        tendered_amount: 100 * productId,
        usd_to_lbp_rate: 89500,
        sold_at: at,
        created_at: at,
        updated_at: at,
      });
      insert("sale_items", {
        id,
        sale_id: id,
        product_id: productId,
        quantity: 1,
        unit_price_cents: 100 * productId,
        line_total_cents: 100 * productId,
        updated_at: at,
      });
    }
    for (let id = 1; id <= COUNTS.checkIns; id++) {
      const at = iso(1 + ((id * 7) % (SPAN_DAYS * 10)) / 10);
      const memberId = (id % COUNTS.members) + 1;
      insert("check_ins", {
        id,
        member_id: memberId,
        subscription_id: memberId,
        result: "allowed",
        credit_used: id % 3 === 0 ? 1 : 0,
        created_by: "bench",
        checked_in_at: at,
        created_at: at,
        updated_at: at,
      });
    }
    for (let id = 1; id <= COUNTS.sales + COUNTS.subscriptions; id++) {
      insert("audit_log", {
        id,
        actor_email: "Local admin",
        actor_role: "local",
        action: id % 4 === 0 ? "payment" : "sale",
        entity: id % 4 === 0 ? "payments" : "sales",
        entity_id: id,
        summary: "Benchmark entry",
        created_at: iso((id * 3) % SPAN_DAYS),
      });
    }
    for (let ago = 1; ago <= SPAN_DAYS; ago++) {
      insert("expenses", {
        id: ago,
        category: "Utilities",
        description: "Benchmark",
        amount_cents: 2500,
        tendered_currency: "USD",
        tendered_amount: 2500,
        spent_at: iso(ago),
        created_by: "bench",
        created_at: iso(ago),
        updated_at: iso(ago),
      });
      insert("day_closings", {
        id: ago,
        business_date: date(ago),
        opening_usd_cents: 0,
        opening_lbp: 0,
        expected_usd_cents: 0,
        expected_lbp: 0,
        counted_usd_cents: 0,
        counted_lbp: 0,
        closed_by: "bench",
        closed_at: iso(ago),
        created_at: iso(ago),
        updated_at: iso(ago),
      });
    }
  })();
  // As on a real desk, where the database has had time to settle.
  sqlite.pragma("wal_checkpoint(TRUNCATE)");
  sqlite.close();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(url, server) {
  for (let attempt = 0; attempt < 600; attempt++) {
    if (server.exitCode !== null) break;
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  throw new Error("The production server did not start");
}

const unescape = (value) =>
  value
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

/** Submit the login form the way a browser without JavaScript would. */
async function signIn(base) {
  const html = await (await fetch(`${base}/login`)).text();
  const body = new FormData();
  for (const [tag] of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = tag.match(/name="([^"]*)"/)?.[1];
    const value = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    if (name) body.set(unescape(name), unescape(value));
  }
  body.set("password", PASSWORD);
  const res = await fetch(`${base}/login`, {
    method: "POST",
    body,
    headers: { origin: base },
    redirect: "manual",
  });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!cookie) throw new Error(`Sign-in failed (${res.status})`);
  return cookie;
}

async function time(base, pathname, cookie) {
  const started = performance.now();
  const res = await fetch(base + pathname, {
    headers: { cookie },
    redirect: "manual",
  });
  const text = await res.text();
  if (res.status !== 200) throw new Error(`${pathname} returned ${res.status}`);
  return { ms: performance.now() - started, bytes: Buffer.byteLength(text) };
}

/** The work behind one scan, called directly rather than through a page. */
async function timeCheckIn() {
  process.env.SPRING_CLUB_DATA_DIR = dataDir;
  const { checkIn } = await import("../src/data/mutations.ts");
  const times = [];
  for (let memberId = 100; memberId < 140; memberId++) {
    const started = performance.now();
    const answer = await checkIn({ memberId, reason: "bench" });
    if (!("result" in answer)) throw new Error(JSON.stringify(answer));
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  console.log(
    `One check-in: median ${times[20].toFixed(1)} ms, slowest ${times.at(-1).toFixed(1)} ms`,
  );
  // Or Windows will not let the folder be removed.
  globalThis.springLocalDb.$client.close();
  delete globalThis.springLocalDb;
}

/** Several screens asking at once, as with a desk, a tablet and the owner. */
async function timeTogether(base, pages, cookie) {
  const queue = Array.from({ length: 200 }, (_, i) => pages[i % pages.length]);
  const times = [];
  const started = performance.now();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = queue.pop(); next; next = queue.pop()) {
        times.push((await time(base, next, cookie)).ms);
      }
    }),
  );
  const seconds = (performance.now() - started) / 1000;
  times.sort((a, b) => a - b);
  console.log(
    `${AT_ONCE} at once, ${times.length} pages: ${Math.round(times.length / seconds)} a second, ` +
      `median ${Math.round(times[times.length >> 1])} ms, ` +
      `95% under ${Math.round(times[Math.floor(times.length * 0.95)])} ms`,
  );
}

/** The copy and check that run once a day, inside the server. */
async function timeBackup() {
  const sqlite = new Database(path.join(dataDir, "gym.sqlite"));
  const target = path.join(dataDir, "bench-copy.sqlite");
  let started = performance.now();
  await sqlite.backup(target);
  const copying = performance.now() - started;
  sqlite.close();
  const copy = new Database(target);
  started = performance.now();
  copy.pragma("quick_check", { simple: true });
  const checking = performance.now() - started;
  copy.close();
  console.log(
    `Database ${Math.round(fs.statSync(target).size / 1e6)} MB, backup copy ${Math.round(copying)} ms, ` +
      `check ${Math.round(checking)} ms`,
  );
  fs.rmSync(target);
}

async function run(years) {
  size(years);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spring-club-bench-"));
  let server;
  try {
    if (years) console.log(`\n=== ${years} year(s): ${JSON.stringify(COUNTS)}`);
    populate();
    await timeBackup();
    // Timed above; keep the server's own daily one out of the page timings.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Beirut" }).format();
    fs.mkdirSync(path.join(dataDir, "backups"));
    fs.writeFileSync(path.join(dataDir, "backups", `gym-${today}.sqlite`), "");
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const started = performance.now();
    server = spawn(process.execPath, [path.join(root, "scripts", "start.mjs")], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        SPRING_CLUB_DATA_DIR: dataDir,
        SPRING_CLUB_HOST: "127.0.0.1",
        SPRING_CLUB_PORT: String(port),
        // Without this, production cookies are Secure and do not work over HTTP.
        SPRING_CLUB_DESKTOP: "1",
        SPRING_CLUB_HOSTED: "0",
        SPRING_CLUB_MODE: "local",
        FORGE_ADMIN_PASSWORD: PASSWORD,
      },
    });
    await waitFor(`${base}/login`, server);
    console.log(`Server start: ${Math.round(performance.now() - started)} ms`);
    const cookie = await signIn(base);

    const pages = [
      "/",
      "/members",
      "/members?q=Member+01999",
      "/members?sort=ends",
      "/members?filter=expired",
      "/members?filter=owes",
      "/api/members/search?q=Member+01",
      "/members/1",
      "/renewals?tab=month",
      "/plans",
      "/revenue",
      "/inventory",
      "/sell",
      "/closing",
      "/settings",
      "/settings/activity",
    ];
    const rows = [];
    for (const pathname of pages) {
      const results = [];
      for (let i = 0; i < RUNS; i++) {
        results.push(await time(base, pathname, cookie));
      }
      const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
      const median = (sorted[RUNS / 2 - 1] + sorted[RUNS / 2]) / 2;
      rows.push({
        page: pathname,
        "first ms": Math.round(results[0].ms),
        "median ms": Math.round(median),
        "HTML KB": Math.round(results.at(-1).bytes / 1024),
      });
    }
    console.table(rows);
    await timeTogether(base, pages, cookie);
    await timeCheckIn();
  } finally {
    if (server && server.exitCode === null) {
      const exited = new Promise((resolve) => server.once("exit", resolve));
      server.kill("SIGTERM");
      await exited;
    }
    if (process.argv.includes("--keep")) console.log(`Kept ${dataDir}`);
    // The server can hold the files for a moment after it stops.
    else fs.rmSync(dataDir, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 250,
    });
  }
}

for (const years of YEARS) await run(years);

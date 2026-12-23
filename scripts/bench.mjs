/**
 * `npm run bench` (after `npm run build`): time every page of the production
 * server against a large temporary database, then remove it.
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
const COUNTS = {
  members: 2000,
  subscriptions: 6000,
  sales: 8000,
  checkIns: 100_000,
};
const DAY = 86_400_000;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "spring-club-bench-"));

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
      const startedAgo = (id * 7) % 720;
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
      insert("payments", {
        id,
        member_id: memberId,
        subscription_id: id,
        amount_cents: 4000 * planId,
        method: "cash",
        note: `Plan ${planId}`,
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
      const at = iso((id * 3) % 720);
      const productId = (id % 20) + 1;
      insert("sales", {
        id,
        total_cents: 100 * productId,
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
      const at = iso(1 + ((id * 7) % 7200) / 10);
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
  })();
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
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) break;
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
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
}

let server;
try {
  populate();
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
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
  const cookie = await signIn(base);

  const pages = [
    "/",
    "/members",
    "/members?q=Member+01999",
    "/members?sort=ends",
    "/members?filter=expired",
    "/api/members/search?q=Member+01",
    "/members/1",
    "/renewals?tab=month",
    "/plans",
    "/revenue",
    "/inventory",
    "/sell",
    "/check-in",
    "/schedule",
    "/expenses",
    "/closing",
    "/settings",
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
  await timeCheckIn();
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGTERM");
    await exited;
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
}

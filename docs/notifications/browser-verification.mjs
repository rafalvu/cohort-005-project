import { chromium } from "playwright-core";
import fs from "node:fs";
const B = "http://localhost:5199";
const exe = fs
  .readdirSync(
    process.env.HOME +
      "/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64"
  )
  .includes("chrome-headless-shell")
  ? process.env.HOME +
    "/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell"
  : undefined;
const browser = await chromium.launch({ executablePath: exe });
const results = [];
const check = (name, ok, extra = "") => {
  results.push({ name, ok });
  console.log(ok ? "PASS" : "FAIL", name, extra);
};
async function login(ctx, userId) {
  const r = await ctx.request.post(`${B}/api/switch-user`, {
    form: { userId: String(userId) },
    headers: { Origin: B },
    maxRedirects: 0,
  });
  return r.status();
}
async function newPage(userId, viewport = { width: 1400, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  await login(ctx, userId);
  return { ctx, page: await ctx.newPage() };
}
// 1. buyer raises refund through the real route
const buyer = await browser.newContext();
await login(buyer, 12);
const r = await buyer.request.post(
  `${B}/courses/building-rest-apis-with-nodejs/refund`,
  {
    form: {
      purchaseId: "54",
      previousRefundRequestId: "0",
      reason: "SECRET reason text for refund",
    },
    headers: { Origin: B },
    maxRedirects: 0,
  }
);
check(
  "buyer refund request accepted",
  [302, 303].includes(r.status()),
  String(r.status())
);
// outbox privacy
const files = fs.existsSync(".outbox") ? fs.readdirSync(".outbox") : [];
check("outbox email written", files.length >= 1);
const mail = files
  .map((f) => fs.readFileSync(".outbox/" + f, "utf8"))
  .join("\n");
check(
  "email omits reason/amount/title",
  !/SECRET|\$|Building REST/.test(
    JSON.parse(
      files.length
        ? fs.readFileSync(".outbox/" + files[files.length - 1], "utf8")
        : "{}"
    ).body ?? ""
  )
);

// 2. admin wide view
const a = await newPage(1);
const p = a.page;
await p.goto(`${B}/notifications`);
await p.waitForSelector("text=Refund requested");
const badge = async (pg) =>
  (await pg.locator("aside, nav").first().innerText()).match(
    /Notifications\s*(\d+)?/
  )?.[1];
const unread0 = await p
  .locator("header span.text-muted-foreground")
  .first()
  .innerText();
check("unread shown", /1 unread/.test(unread0), unread0);
await p.goto(`${B}/notifications?id=1`);
const afterDirect = await p
  .locator("header span.text-muted-foreground")
  .first()
  .innerText();
check(
  "direct ?id= load leaves unread",
  /1 unread/.test(afterDirect),
  afterDirect
);
check(
  "detail shows exact destination link",
  (await p.locator("a", { hasText: "Review refund request" }).count()) === 1
);

// 3. multiple sessions + 30s refresh
const b = await newPage(1);
await b.page.goto(`${B}/notifications`);
await p.goto(`${B}/notifications`);
await p.locator("#notification-1").click();
await p.waitForSelector("text=0 unread");
const t0 = Date.now();
await b.page.waitForSelector("text=0 unread", { timeout: 40000 });
check(
  "second session converges within ~30s",
  true,
  `${Math.round((Date.now() - t0) / 1000)}s`
);

// 4. hidden-tab pause + request cadence
let hits = 0;
await b.page.route("**/api/notifications?limit=1", async (rt) => {
  hits++;
  await rt.continue();
});
await b.page.evaluate(() => {
  Object.defineProperty(document, "visibilityState", {
    get: () => "hidden",
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
});
await b.page.waitForTimeout(35000);
check("no polling while hidden", hits === 0, `hits=${hits}`);
await b.page.evaluate(() => {
  Object.defineProperty(document, "visibilityState", {
    get: () => "visible",
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
});
await b.page.waitForTimeout(1500);
check("immediate refresh when visible again", hits >= 1, `hits=${hits}`);

// 5. failure and recovery
await b.page.unroute("**/api/notifications?limit=1");
await b.page.route("**/api/notifications?limit=1", (rt) => rt.abort());
await b.page.evaluate(() => window.dispatchEvent(new Event("focus")));
await b.page.waitForSelector("text=could not be refreshed");
check(
  "failure shows recoverable banner, last view kept",
  (await b.page.locator("text=0 unread").count()) === 1
);
await b.page.unroute("**/api/notifications?limit=1");
await b.page.getByRole("button", { name: "Retry" }).click();
await b.page.waitForFunction(
  () => !document.body.innerText.includes("could not be refreshed")
);
check("recovery clears banner", true);

// 6. account change with in-flight request
await b.page.route("**/api/notifications?limit=1", async (rt) => {
  await new Promise((r) => setTimeout(r, 3000));
  await rt.continue();
});
await b.page.evaluate(() => window.dispatchEvent(new Event("focus")));
await b.ctx.request.post(`${B}/api/switch-user`, {
  form: { userId: "5" },
  headers: { Origin: B },
});
await b.page.goto(`${B}/notifications`);
await b.page.waitForTimeout(4000);
const txt = await b.page.locator("body").innerText();
check(
  "switched account sees no admin notifications",
  !/Refund requested/.test(txt) && /Notifications/.test(txt)
);
await b.page.unroute("**/api/notifications?limit=1");

// 7. signed out: no polling, 401 boundary
const out = await browser.newContext();
const op = await out.newPage();
let oh = 0;
op.on("request", (q) => {
  if (q.url().includes("/api/notifications")) oh++;
});
await op.goto(`${B}/`);
await op.waitForTimeout(2000);
check("signed-out makes no notification requests", oh === 0, `hits=${oh}`);

// 8. narrow viewport
const n = await newPage(1, { width: 390, height: 800 });
await n.page.goto(`${B}/notifications`);
await n.page.locator("#notification-1").click();
await n.page.waitForSelector("text=Back to Notifications");
const focused = await n.page.evaluate(() => document.activeElement?.tagName);
check("narrow: detail focus on heading", focused === "H2", focused);
await n.page.getByText("Back to Notifications").click();
await n.page.waitForTimeout(300);
const f2 = await n.page.evaluate(() => document.activeElement?.id);
check("narrow: focus returns to list item", f2 === "notification-1", f2);
await p.screenshot({ path: "/tmp/pw/wide.png" });
await n.page.screenshot({ path: "/tmp/pw/narrow.png" });
// 9. unavailable
await p.goto(`${B}/notifications?id=9999`);
check(
  "unavailable pane",
  (await p.locator("text=Notification unavailable").count()) > 0
);
await browser.close();
console.log(results.filter((x) => !x.ok).length ? "SOME FAILED" : "ALL PASSED");

const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const baseURL = "http://localhost:8000";
const key = Date.now().toString(36);
const password = require("node:crypto").randomBytes(14).toString("hex");
const errors = [];
async function go(page, path) {
  const r = await page.goto(path);
  assert.equal(r.status(), 200, (await page.innerText("body")).slice(0, 200));
  assert.equal(page.url(), baseURL + path);
}
async function submit(page, form, path) {
  await page
    .locator(form)
    .first()
    .evaluate((f) => f.requestSubmit());
  await page.waitForURL(baseURL + path);
}
async function account(browser, role, index, excluded) {
  const p = await browser
    .newContext({ baseURL, viewport: { width: 1440, height: 930 } })
    .then((ctx) => ctx.newPage());
  p.setDefaultTimeout(7000);
  await p.route("https://**/*", (r) => r.abort());
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  const userName = "demo" + key + index;
  const data = {
    fullName:
      role === "technical" ? "Demo Technician " + index : "Demo Customer",
    userName,
    password,
    address: "Demo Street",
    phoneNumber: "0500000000",
  };
  await go(p, "/signup/" + role);
  if (role === "technical") {
    Object.assign(data, {
      yearsOfExperience: "5",
      email: userName + "@example.com",
      qualifications: "Maintenance",
    });
    for (const c of await p.locator("[name=category]").all())
      if ((await c.inputValue()) !== excluded)
        await c.evaluate((el) => el.click());
  }
  for (const [k, v] of Object.entries(data))
    await p.locator("[name=" + k + "]").fill(v);
  await submit(
    p,
    'form[action="/signup/' + role + '"]',
    role === "technical" ? "/login?role=technical" : "/login",
  );
  await p.selectOption("[name=role]", role);
  await p.fill("[name=userName]", userName);
  await p.fill("[name=password]", password);
  await submit(p, 'form[action="/login"]', "/home/" + role);
  await p.waitForFunction(() => socket.connected);
  console.log("Signed in", role, index);
  return p;
}
function post(p, path, form, origin = baseURL) {
  return p.request
    .post(path, { form, headers: { origin }, maxRedirects: 0 })
    .then((r) => r.status());
}
async function run(browser) {
  const guest = await browser.newPage({ baseURL });
  await guest.route("https://**/*", (r) => r.abort());
  await go(guest, "/login");
  await guest.addScriptTag({ url: "/socket.io/socket.io.js" });
  const denied = await guest.evaluate(
    () =>
      new Promise((resolve) => {
        const client = io({ reconnection: false, timeout: 3000 });
        client.on("connect_error", (e) => {
          client.close();
          resolve(e.message);
        });
        client.on("connect", () => {
          client.close();
          resolve("connected");
        });
      }),
  );
  assert.equal(denied, "Authentication required");
  assert.equal(
    (
      await guest.request.get("/socket.io/?EIO=4&transport=polling", {
        headers: { origin: "https://example.org" },
      })
    ).status(),
    403,
  );
  const customer = await account(browser, "helpseeker", 0);
  const failedLogin = await guest.request.post("/login", {
    headers: { origin: baseURL },
    form: {
      userName: "demo" + key + 0,
      password: password + "x",
      role: "helpseeker",
    },
    maxRedirects: 0,
  });
  assert.equal(failedLogin.headers().location, "/login");
  assert.equal(
    (await guest.request.get("/home/helpseeker", { maxRedirects: 0 })).status(),
    302,
  );
  await guest.close();
  console.log("PASS anonymous and foreign-origin socket denial, failed login");
  const a = await account(browser, "technical", 1),
    b = await account(browser, "technical", 2);
  const other = await account(browser, "helpseeker", 3);
  const badFile = {
    name: "fake.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  };
  for (const [url, status] of [
    ["/home/request", 415],
    ["/api/upload-image", 400],
  ]) {
    const response = await customer.request.post(url, {
      headers: { origin: baseURL },
      multipart: { image: badFile, category: "pip", details: "Invalid upload" },
    });
    assert.equal(response.status(), status);
  }
  const manual = {
    category: "pip",
    details: "Manual repair <strong>example</strong>",
  };
  assert.equal(await post(other, "/home/request", manual), 302);
  const history = await other.context().newPage();
  await history.route("https://**/*", (r) => r.abort());
  await go(history, "/home/helpseeker/requests");
  assert.ok((await history.innerText("body")).includes(manual.details));
  const id = await history.locator("[name=requestID]").first().inputValue();
  assert.equal(await post(customer, "/request/delete", { requestID: id }), 404);
  assert.equal(
    await post(other, "/home/request", {
      req_id: id,
      category: "door handlers",
      details: "Updated repair",
    }),
    302,
  );
  assert.equal(await post(other, "/request/delete", { requestID: id }), 302);
  const form = await customer.context().newPage();
  form.setDefaultTimeout(20000);
  form.on("pageerror", (e) => errors.push(e.message));
  await form.route("https://**/*", (r) => r.abort());
  form.on("dialog", (d) => d.accept());
  await go(form, "/home/request");
  const prediction = form.waitForResponse((r) =>
    r.url().endsWith("/api/upload-image"),
  );
  await form.setInputFiles("#image", "web/public/img/card.jpg");
  const result = await prediction;
  assert.equal(result.status(), 200, await result.text());
  console.log("Inference", await result.json());
  await form.waitForFunction(() => document.querySelector("#category").value);
  const unmatched = await account(
    browser,
    "technical",
    4,
    await form.inputValue("#category"),
  );
  const details = "Repair needed " + key;
  await form.fill("#details", details);
  await submit(form, "#MainForm", "/home/helpseeker/requests");
  await a.waitForFunction(
    (k) => document.querySelector("#notifications").textContent.includes(k),
    key,
  );
  for (const tech of [a, b]) {
    await go(tech, "/techhome/request");
    const card = tech.locator(".card").filter({ hasText: details }).last();
    await card.locator("summary").click();
    await card.locator("[name=bid]").fill(tech === a ? "125" : "150");
    await card.locator("[name=comments]").fill("Available tomorrow");
    await card
      .locator("button[type=submit]")
      .filter({ hasText: "Send offer" })
      .click();
    await tech.waitForURL(baseURL + "/tech/offers");
  }
  await customer.waitForFunction(
    () => document.querySelectorAll("#notifications p").length === 2,
  );
  await go(form, "/home/offers");
  const offers = await form
    .locator('form[action="/home/acceptOffer"]')
    .evaluateAll((fs) =>
      fs
        .map((f) => Object.fromEntries(new FormData(f)))
        .filter((o) => o.bool === "0"),
    );
  assert.equal(offers.length, 2);
  assert.equal(await unmatched.locator("#notifications p").count(), 0);
  assert.equal(
    await post(unmatched, "/tech/addOffer", {
      requestID: offers[0].requestID,
      bid: "30",
      comments: "Unassigned",
    }),
    404,
  );
  assert.equal(
    await post(unmatched, "/tech/updateOffer", {
      offerID: offers[0].offerID,
      bid: "30",
      comments: "Not owner",
    }),
    404,
  );
  assert.equal(
    await post(unmatched, "/deleteOffer", { offerID: offers[0].offerID }),
    404,
  );
  const editId = await a.locator("[name=offerID]").first().inputValue();
  assert.equal(
    await post(a, "/tech/updateOffer", {
      offerID: editId,
      bid: "135",
      comments: "Updated offer",
    }),
    302,
  );
  assert.equal(await post(other, "/home/acceptOffer", offers[0]), 403);
  assert.equal(
    await post(a, "/tech/addOffer", {
      requestID: offers[0].requestID,
      bid: "10",
      comments: "Duplicate",
    }),
    409,
  );
  assert.equal(
    await post(customer, "/home/acceptOffer", {
      ...offers[0],
      offerID: "invalid",
    }),
    400,
  );
  assert.equal(
    (await customer.request.post("/logout", { form: {} })).status(),
    403,
  );
  assert.equal((await customer.request.get("/logout")).status(), 404);
  assert.equal(await other.locator("#notifications p").count(), 0);
  console.log(
    "PASS upload validation, manual create/edit/delete, HTML escaping, ownership and duplicate controls",
  );
  assert.equal(
    await post(customer, "/home/acceptOffer", offers[0], "https://example.org"),
    403,
  );
  assert.equal(await post(a, "/home/acceptOffer", offers[0]), 302);
  const statuses = await Promise.all(
    offers.map((o) => post(customer, "/home/acceptOffer", o)),
  );
  assert.deepEqual(statuses.sort(), [302, 409]);
  await go(form, "/home/offers");
  const body = await form.innerText("body");
  assert.match(body, /Updated offer/);
  assert.match(body, /Status: approved/i);
  assert.match(body, /Status: rejected/i);
  if (process.env.CAPTURE)
    await form.screenshot({
      path: "docs/offers.png",
      fullPage: true,
      animations: "disabled",
    });
  await go(a, "/home/technical");
  await go(b, "/home/techincal_profile");
  await go(form, "/home/Profile");
  if (process.env.CAPTURE)
    await customer.screenshot({
      path: "docs/customer.png",
      animations: "disabled",
    });
  assert.equal(await post(customer, "/logout", {}), 302);
  await customer.waitForFunction(() => !socket.connected);
  assert.equal(
    (await customer.request.get("/home/offers", { maxRedirects: 0 })).status(),
    302,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS matching, notifications, offers, concurrent acceptance, profiles, logout",
  );
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  try {
    await run(browser);
  } finally {
    console.log(errors);
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

// Against a running local board. Install Edge or set BROWSER_CHANNEL=chrome.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import path from "node:path";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
  throw Error("Test only against loopback");
const temp = path.resolve(".local/browser-checks");
await mkdir(temp, { recursive: true });
process.env.TEMP = temp;
process.env.TMP = temp;
process.env.TMPDIR = temp;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 920 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "?country=Canada&region=Europe");
    await page.locator(".card").first().waitFor({ timeout: 90000 });
    assert.equal(await page.locator("#country, #region").count(), 0);
    assert.ok(!new URL(page.url()).searchParams.has("country"));
    assert.equal(
      await page.locator("[data-tab=all]").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `overflow at ${width}`,
    );
    assert.equal(
      await page.locator("#filterPanel").evaluate((d) => d.open),
      width > 660,
    );
    await page.locator("[data-key=mode]").click();
    assert.match(page.url(), /mode=Remote/);
    await page.locator("[data-clear=mode]").click();
    assert.equal(await page.locator("#sort").inputValue(), "early");
    const companies = await page.locator(".org").allTextContents();
    for (const company of new Set(companies))
      assert.ok(companies.filter((c) => c === company).length <= 3);
    if (width <= 660) await page.locator("#filterPanel > summary").click();
    await page.locator("#company").fill("no-such-company-xyz");
    assert.equal(await page.locator(".card").count(), 0);
    assert.equal(
      await page.locator('[data-value="Entry-level"]').isVisible(),
      false,
    );
    assert.equal(
      await page.locator('#level option[value="Entry-level"]').count(),
      0,
    );
    const company = await page
      .locator("#companyNames option")
      .first()
      .getAttribute("value");
    await page.locator("#company").fill(company.slice(0, 3).toUpperCase());
    await page.locator(".card").first().waitFor();
    assert.ok(
      (await page.locator(".card .org").allTextContents()).every((t) =>
        t.toLowerCase().includes(company.slice(0, 3).toLowerCase()),
      ),
    );
    await page.locator("[data-clear=company]").click();
    assert.equal(await page.locator("[data-key=city]").count(), 0);
    await page.locator("#city").selectOption("Chennai");
    assert.equal(await page.locator("#city").inputValue(), "Chennai");
    assert.match(page.url(), /city=Chennai/);
    if ((await page.locator(".card").count()) === 0) {
      assert.match(await page.locator(".empty").innerText(), /Chennai/);
      await page.locator("[data-reset]").click();
    } else await page.locator("[data-clear=city]").click();
    const first = page.locator(".card").first();
    const title = await first.locator("h3").textContent();
    await first.getByRole("button", { name: "View details" }).click();
    assert.equal(await page.locator("dialog[open] h2").innerText(), title);
    await page.locator("#detailBody h3").first().waitFor({ timeout: 45000 });
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await first.locator("[data-kind=saved]").click();
    await page.locator("[data-tab=saved]").click();
    assert.equal(await page.locator(".card").count(), 1);
    await page.reload();
    await page.locator(".card").first().waitFor();
    assert.equal(await page.locator("h3").first().textContent(), title);
    await page.locator(".card [data-kind=applied]").click();
    await page.locator("[data-tab=applied]").click();
    assert.equal(await page.locator(".card").count(), 1);
    const download = page.waitForEvent("download");
    await page.locator("#export").click();
    assert.equal((await download).suggestedFilename(), "job-radar.csv");
    await page.locator("[data-tab=personal]").click();
    assert.equal(await page.locator(".card").count(), 0);
    if (!(await page.locator("#filterPanel").evaluate((el) => el.open)))
      await page.locator("#filterPanel > summary").click();
    await page.locator("#role").selectOption({ index: 1 });
    await page.locator("#setProfile").click();
    await page.locator(".card").first().waitFor();
    await page.locator("#clearProfile").click();
    await page.locator("#reset").click();
    await page.locator("[data-tab=all]").click();
    await page.locator("#sort").selectOption("recent");
    await page.locator("#next").click();
    assert.match(await page.locator("#page").textContent(), /Page 2/);
    await page.locator("#prev").click();
    await page.locator("#q").fill("no-such-opening-xyz");
    assert.equal(await page.locator(".card").count(), 0);
    await page.locator("#q").fill("");
    await page.screenshot({ path: path.join(temp, `catalog-${width}.png`) });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Passed catalog interactions and layout at ${width}px`);
  }
} finally {
  await browser.close();
}

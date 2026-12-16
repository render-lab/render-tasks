import { expect, test } from "@playwright/test";
import typescript from "../../verification.json" with { type: "json" };
import python from "../src/data/python-packages.json" with { type: "json" };
import catalog from "../src/generated/catalog.json" with { type: "json" };
import { taskEvidence, type Verification } from "../src/lib/verification.js";

test("live coverage filters intersect with search and clear independently", async ({ page }) => {
  await page.goto("/tasks/");
  const selector = page.getByLabel("Live verification");
  const search = page.getByLabel("Filter task packs");
  const rows = page.locator("[data-package-row]:visible");
  await selector.selectOption("both");
  await search.fill("llm.classify");
  await expect(rows).toHaveCount(1);
  await expect(rows.locator("[data-verification]")).toContainText("Python");
  await selector.selectOption("none");
  await expect(rows).toHaveCount(0);
  await expect(page.locator("[data-no-results]")).toBeVisible();
  await selector.selectOption("all");
  await expect(rows).toHaveCount(1);
});

test("task details distinguish the hosted approval simulation from live delivery", async ({ page }) => {
  await page.goto("/tasks/slack/");
  const task = page.locator("section").filter({
    has: page.getByRole("heading", { name: "slack.postMessage", exact: true }),
  }).last();
  await task.getByText("Hosted simulation", { exact: false }).first().click();
  await expect(task.getByText(/simulated Slack responses/).first()).toBeVisible();
  await expect(task.getByText(/Live verified|Verified on Render/).first()).toBeVisible();
  await page.goto("/status/#verification");
  await expect(page.locator("#verification")).toBeVisible();
});

test("first ten packs show full hosted coverage without empty gap controls", async ({ page }) => {
  await page.goto("/status/#first-ten-packs");
  await expect(page.getByText("132 of 132 operations")).toBeVisible();
  await expect(page.getByText(/10 of 10 packs/)).toBeVisible();
  await expect(page.getByText(/Expand the counts below/)).toHaveCount(0);
  const table = page.getByRole("table", { name: "Hosted verification by pack" });
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(table.getByText("Complete", { exact: true })).toHaveCount(10);
  for (const [pack, count, transport] of [
    ["Notion", "15/15", "Connector"],
    ["Render Key Value", "9/9", "Direct"],
    ["Render", "16/16", "Relay"],
    ["GitHub", "26/26", "Direct + relay"],
    ["Slack", "10/10", "Connector"],
    ["Gmail", "16/16", "Connector"],
    ["Exa", "12/12", "Direct"],
  ]) {
    const row = table.getByRole("row").filter({ has: page.getByRole("link", { name: pack, exact: true }) });
    await expect(row.getByRole("cell").filter({ hasText: count })).toHaveCount(2);
    await expect(row).toContainText(transport);
  }
  await expect(table.locator("details")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
});

test("status shows results by pack and separates local checks from hosted checks", async ({ page }) => {
  await page.goto("/status/");
  await expect(page.getByRole("heading", { name: /wave \d+/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Local failure tests" })).toBeVisible();
  await expect(page.getByText(/Direct Gmail OAuth/)).toBeVisible();
  const versions = page.locator("[data-python-release-status] details");
  await expect(versions).not.toHaveAttribute("open", "");
  await versions.locator("summary").click();
  await expect(versions.getByRole("link").first()).toBeVisible();
});

test("each live operation exposes its recorded results in the referenced pack", async ({ page }) => {
  await page.goto("/status/");
  const table = page.getByRole("table", { name: "Hosted verification by pack" });
  const links = await table.getByRole("link").evaluateAll((anchors) =>
    anchors.map((anchor) => anchor.getAttribute("href")!),
  );
  for (const path of [...links, "/tasks/sanity/", "/tasks/scrape/"]) {
    await page.goto(path);
    for (const operation of catalog.packages.find((p) => path === `/tasks/${p.slug}/`)!.tasks) {
      const name = operation.registeredName;
      const section = page.locator("section").filter({
        has: page.getByRole("heading", { name, exact: true }),
      }).last();
      const results = section.locator("[data-task-verification] > div");
      for (const [index, records] of [typescript, python.verification].entries()) {
        const { hosted, live } = taskEvidence(records as Verification, name);
        const expected = hosted ? `Verified on Render · ${hosted.recordedAt}`
          : live ? `Live verified · ${live.recordedAt}` : "Unit tested";
        await expect(results.nth(index)).toContainText(expected);
      }
    }
  }
});

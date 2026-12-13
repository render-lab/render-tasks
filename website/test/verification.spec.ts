import { expect, test } from "@playwright/test";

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

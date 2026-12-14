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

test("the issue triage report links to all ten operations and distinguishes local checks", async ({ page }) => {
  await page.goto("/status/#issue-triage-checks");
  const report = page.getByRole("table").filter({ hasText: "github.listNewIssues" });
  await expect(report.getByRole("link")).toHaveCount(10);
  await expect(report.getByRole("row").filter({ hasText: "Local CLI" })).toHaveCount(2);
  await expect(report.getByRole("row").filter({ hasText: "Render" })).toHaveCount(2);
  await expect(page.getByText(/Slack used an authenticated connector/)).toBeVisible();
  for (const [pack, name, status] of [
    ["github", "applyLabels", "Live verified"],
    ["slack", "awaitReaction", "Live verified"],
    ["llm", "extractStrict", "Verified on Render"],
  ]) {
    await page.goto(`/tasks/${pack}/#${pack}.${name}`);
    const section = page.locator("section").filter({
      has: page.getByRole("heading", { name: `${pack}.${name}`, exact: true }),
    }).last();
    await expect(section.getByText(`${status} · 2026-12-14`)).toHaveCount(2);
  }
});

test("infrastructure results link to the exact operation and runner in both languages", async ({ page }) => {
  await page.goto("/status/#infrastructure-checks");
  const report = page.getByRole("table").filter({ hasText: "http.download" });
  const links = report.getByRole("link");
  await expect(links).toHaveCount(19);
  await expect(report.getByRole("row").filter({ hasText: "Local CLI" }).getByRole("link")).toHaveCount(6);
  if ((page.viewportSize()?.width ?? Infinity) <= 640) {
    const row = report.getByRole("row").filter({ hasText: "http.download" });
    const result = row.getByRole("cell").last();
    expect(await result.evaluate((el) => el.clientWidth)).toBeGreaterThan(
      await row.evaluate((el) => el.clientWidth * 0.9),
    );
  }
  const hrefs = await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")!));
  expect(new Set(hrefs).size).toBe(19);
  for (const path of new Set(hrefs.map((href) => href.split("#")[0]!))) {
    await page.goto(path);
    for (const link of hrefs.filter((href) => href.startsWith(path + "#"))) {
      const name = link.split("#")[1]!;
      const section = page.locator("section").filter({
        has: page.getByRole("heading", { name, exact: true }),
      }).last();
      const status = name.startsWith("render.") ? "Live verified" : "Verified on Render";
      await expect(section.getByText(`${status} · 2026-12-14`)).toHaveCount(2);
    }
  }
});

test("research and inbox checks show the runner for each language", async ({ page }) => {
  await page.goto("/status/#research-and-inbox-checks");
  const report = page.getByRole("table").filter({ hasText: "gmail.draftReply" });
  await expect(report.getByRole("link")).toHaveCount(10);
  await expect(report.getByText("Render (TS), local (Python)")).toBeVisible();
  await expect(page.getByText(/Direct Gmail OAuth/)).toBeVisible();
  for (const [pack, names] of [
    ["exa", ["search", "getContents", "answer"]],
    ["notion", ["upsertByProperty", "getPage", "listBlocks"]],
    ["gmail", ["search", "getFullThread", "labelThread", "draftReply"]],
  ] as const) {
    await page.goto(`/tasks/${pack}/`);
    for (const name of names) {
      const section = page.locator("section").filter({
        has: page.getByRole("heading", { name: `${pack}.${name}`, exact: true }),
      }).last();
      const summaries = section.locator("[data-task-verification] summary");
      const tsStatus = pack === "exa" ? "Verified on Render" : "Live verified";
      await expect(summaries).toHaveText([
        `${tsStatus} · 2026-12-14`,
        "Live verified · 2026-12-14",
      ]);
    }
  }
});

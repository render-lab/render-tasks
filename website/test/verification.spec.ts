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

test("the issue triage report links to all ten operations and shows hosted results", async ({ page }) => {
  await page.goto("/status/#issue-triage-checks");
  const report = page.getByRole("table").filter({ hasText: "github.listNewIssues" });
  await expect(report.getByRole("link")).toHaveCount(10);
  await expect(report.getByRole("row").filter({ hasText: "Render" })).toHaveCount(4);
  await expect(page.getByText(/Bot authentication/)).toBeVisible();
  for (const [pack, name] of [
    ["github", "applyLabels"],
    ["slack", "awaitReaction"],
    ["llm", "extractStrict"],
  ]) {
    await page.goto(`/tasks/${pack}/#${pack}.${name}`);
    const section = page.locator("section").filter({
      has: page.getByRole("heading", { name: `${pack}.${name}`, exact: true }),
    }).last();
    await expect(section.getByText("Verified on Render · 2026-12-14")).toHaveCount(2);
  }
});

test("infrastructure results link to the exact operation and runner in both languages", async ({ page }) => {
  await page.goto("/status/#infrastructure-checks");
  const report = page.getByRole("table").filter({ hasText: "http.download" });
  const links = report.getByRole("link");
  await expect(links).toHaveCount(19);
  await expect(report.getByRole("row").filter({ hasText: "Render" }).getByRole("link")).toHaveCount(19);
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
      await expect(section.getByText("Verified on Render · 2026-12-14")).toHaveCount(2);
    }
  }
});

test("research and inbox checks show the runner for each language", async ({ page }) => {
  await page.goto("/status/#research-and-inbox-checks");
  const report = page.getByRole("table").filter({ hasText: "gmail.draftReply" });
  await expect(report.getByRole("link")).toHaveCount(12);
  await expect(report.getByRole("cell", { name: "Render", exact: true })).toHaveCount(4);
  await expect(page.getByText(/Direct Gmail OAuth/)).toBeVisible();
  for (const [pack, names] of [
    ["llm", ["complete"]],
    ["exa", ["search", "getContents", "answer"]],
    ["notion", ["upsertByProperty", "upsertPage", "getPage", "listBlocks"]],
    ["gmail", ["search", "getFullThread", "labelThread", "draftReply"]],
  ] as const) {
    await page.goto(`/tasks/${pack}/`);
    for (const name of names) {
      const section = page.locator("section").filter({
        has: page.getByRole("heading", { name: `${pack}.${name}`, exact: true }),
      }).last();
      const summaries = section.locator("[data-task-verification] summary");
      await expect(summaries).toHaveText(Array(2).fill("Verified on Render · 2026-12-14"));
    }
  }
});

test("production usage links show both hosted results and distinguish connections", async ({ page }) => {
  await page.goto("/status/#production-usage-checks");
  const report = page.getByRole("table").filter({ hasText: "postgres.searchVectors" });
  const links = report.getByRole("link");
  await expect(links).toHaveCount(33);
  for (const [operation, transport] of [
    ["notion.appendBlock", "Connector"],
    ["notion.pageToMarkdown", "Connector"],
    ["gmail.listLabels", "Connector"],
    ["sanity.query", "Relay"],
    ["postgres.execute", "Direct SQL"],
    ["llm.embed", "Direct API"],
  ] as const) {
    await expect(report.getByRole("row").filter({ hasText: operation })).toContainText(transport);
  }
  const hrefs = await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")!));
  expect(new Set(hrefs).size).toBe(33);
  for (const path of new Set(hrefs.map((href) => href.split("#")[0]!))) {
    await page.goto(path);
    for (const href of hrefs.filter((item) => item.startsWith(path + "#"))) {
      const section = page.locator("section").filter({
        has: page.getByRole("heading", { name: href.split("#")[1]!, exact: true }),
      }).last();
      await expect(section.getByText("Verified on Render · 2026-12-14")).toHaveCount(2);
    }
  }
});

test("first ten packs list hosted counts and expandable gaps", async ({ page }) => {
  await page.goto("/status/#first-ten-packs");
  await expect(page.getByText("123 of 132 operations")).toBeVisible();
  await expect(page.getByText(/9 remaining operations/)).toBeVisible();
  const table = page.getByRole("table", { name: "Hosted verification by pack" });
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(table.getByText("Complete", { exact: true })).toHaveCount(9);
  for (const [pack, count, transport] of [
    ["Notion", "15/15", "Connector"],
    ["Render Key Value", "9/9", "Direct"],
    ["Render", "16/16", "Relay"],
    ["GitHub", "26/26", "Direct + relay"],
    ["Slack", "10/10", "Connector"],
    ["Gmail", "16/16", "Connector"],
  ]) {
    const row = table.getByRole("row").filter({ has: page.getByRole("link", { name: pack, exact: true }) });
    await expect(row.getByRole("cell").filter({ hasText: count })).toHaveCount(2);
    await expect(row).toContainText(transport);
  }
  const missing = table.locator("details a");
  await expect(missing.first()).toBeHidden();
  for (const toggle of await table.locator("summary").all()) await toggle.click();
  await expect(table.getByRole("link", { name: "exa.awaitAgent" })).toBeVisible();
  const links = await missing.evaluateAll((items) => items.map((item) => item.getAttribute("href")));
  expect(new Set(links).size).toBe(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
  for (const toggle of await table.locator("summary").all()) await toggle.click();
  await expect(missing.first()).toBeHidden();
});

for (const [wave, operation, expected] of [
  [6, "http.webhookVerify", 15],
  [7, "github.listOrganizationRepositories", 20],
  [8, "gmail.awaitReply", 17],
] as const) {
  test(`Wave ${wave} links to both hosted results for every newly verified operation`, async ({ page }) => {
    await page.goto(`/status/#wave-${wave}-checks`);
    const report = page.getByRole("table").filter({ hasText: operation });
    const hrefs = await report.getByRole("link").evaluateAll((items) =>
      items.map((item) => item.getAttribute("href")!),
    );
    expect(new Set(hrefs).size).toBe(expected);
    for (const path of new Set(hrefs.map((href) => href.split("#")[0]!))) {
      await page.goto(path);
      for (const href of hrefs.filter((item) => item.startsWith(path + "#"))) {
        const section = page.locator("section").filter({
          has: page.getByRole("heading", { name: href.split("#")[1]!, exact: true }),
        }).last();
        await expect(section.getByText("Verified on Render · 2026-12-14")).toHaveCount(2);
      }
    }
  });
}

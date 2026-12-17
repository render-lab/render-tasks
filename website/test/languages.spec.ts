import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { sdk } from "../src/lib/sdk.js";

test("the homepage offers both quickstarts and matching examples", async ({ page }) => {
  await page.goto("/");
  if (page.viewportSize()!.width >= 1280) {
    const tops = await page.locator(".snippet").evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
  }
  for (const [label, path] of [["TypeScript", "/quickstart/"], ["Python", "/python/"]]) {
    const link = page.locator(".hero").getByRole("link", { name: label + " quickstart" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", path);
    await expect(page.getByRole("region", { name: label + " classification example" })).toContainText("ctx.invoke");
    const nav = page.locator("#starlight__sidebar details").filter({ hasText: "Getting started" });
    await expect(nav.getByRole("link", { name: label, exact: true, includeHidden: true })).toHaveAttribute("href", path);
  }
});

test("GitHub navigation and package links lead to the matching repository", async ({ page }) => {
  await page.goto("/");
  const menu = page.locator("starlight-menu-button button");
  if (await menu.isVisible()) await menu.click();
  const sidebar = page.locator("#starlight__sidebar");
  const repos = {
    TypeScript: "https://github.com/render-lab/render-tasks",
    Python: "https://github.com/render-lab/render-tasks-python",
  };
  for (const [language, repo] of Object.entries(repos)) {
    const link = sidebar.getByRole("link", { name: language + " repository" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", repo);
  }

  await page.goto("/tasks/render-postgres/");
  for (const [language, repo] of Object.entries(repos)) {
    const install = page.locator(`[data-install="${language}"]`);
    const source = install.getByRole("link", { name: language + " source on GitHub" });
    await expect(source).toBeVisible();
    await expect(source).toHaveAttribute("href", repo + "/tree/main/packages/tasks-render-postgres");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("catalog search finds the same pack by either language's export", async ({ page }) => {
  await page.goto("/tasks/");
  for (const name of ["listNewIssues", "list_new_issues", "applyLabels", "apply_labels"]) {
    await page.getByLabel("Filter task packs").fill(name);
    const rows = page.locator("[data-package-row]:visible");
    await expect(rows).toHaveCount(1);
    await expect(rows.locator("h2 a")).toHaveAttribute("href", "/tasks/github/");
  }
});

test("mobile category navigation wraps and closes after selection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tasks/");
  const picker = page.locator(".category-picker");
  await picker.locator("summary").click();
  const link = picker.locator("a:visible").last();
  const target = await link.getAttribute("href");
  await link.click();
  await expect(picker.locator("nav")).toBeHidden();
  await expect(page).toHaveURL(new RegExp(target + "$"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(picker.locator("nav")).toBeVisible();
});

test("pack commands copy exactly what the page shows", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/tasks/github/");
  for (const label of ["TypeScript", "Python"]) {
    const command = page.locator(`[data-install="${label}"]`);
    await command.getByRole("button", { name: `Copy ${label} install command` }).click();
    await expect(command.getByRole("status")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await command.locator("code").textContent());
  }
});

test("install commands match the task packs for every example", async ({ page }) => {
  await page.goto("/examples/");
  const examples = page.locator("[data-example-row]");
  expect(await examples.count()).toBeGreaterThan(0);
  for (const row of await examples.all()) {
    await row.locator("summary").click();
    const ts = row.locator('[data-install="TypeScript"] code');
    const py = row.locator('[data-install="Python"] code');
    await expect(ts).toContainText(`@renderinc/sdk@${sdk.TypeScript}`);
    await expect(py).toContainText(`render==${sdk.Python}`);
    for (const link of await row.locator("[data-example-pack] a").all()) {
      const slug = (await link.getAttribute("href"))!.split("/")[2];
      await expect(ts).toContainText(`@render-lab/tasks-${slug}@`);
      await expect(py).toContainText(`render-lab-tasks-${slug}==`);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const [label, path] of [["TypeScript", "/quickstart/"], ["Python", "/python/"]]) {
  test(`${label} quickstart uses an opt-in write and fits the viewport`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: label + " quickstart", level: 1 })).toBeVisible();
    await expect(page.locator("[data-install] code")).toContainText("tasks-github");
    await expect(page.locator("main")).toContainText("acme.triage");
    await expect(page.locator("main")).toContainText(/write(.*)= [Ff]alse/);
    await expect(page.locator("main")).toContainText("ctx.invoke");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations.map(v => v.id)).toEqual([]);
  });
}

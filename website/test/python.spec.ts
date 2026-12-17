import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { packName } from "../src/lib/pack-name.js";
import snapshot from "../src/data/python-packages.json" with { type: "json" };

const packs = Object.entries(snapshot.packages).filter(([name]) =>
  name.startsWith("@render-lab/tasks-") && name !== "@render-lab/tasks-core",
);

test("every catalog pack links to Python without inventing unpublished PyPI pages", async ({ page }) => {
  await page.goto("/tasks/");
  for (const [name, info] of packs) {
    const row = page.locator("[data-package-row]").filter({ has: page.getByRole("heading", { name: packName(name.replace("@render-lab/tasks-", "")), exact: true }) });
    await expect(row.locator("a[href^='https://www.npmjs.com/']")).toBeVisible();
    await expect(row.getByRole("link", { name: "Python source", exact: true })).toHaveCount(0);
    const pypi = row.locator('a[href^="https://pypi.org/"]');
    if (info.publishedVersion) {
      await expect(pypi).toHaveAttribute("href", `https://pypi.org/project/${info.distribution}/${info.publishedVersion}/`);
    } else {
      await expect(pypi).toHaveCount(0);
      await expect(row).toContainText("PyPI pending");
    }
  }
});

test("catalog search accepts Python distribution names", async ({ page }) => {
  await page.goto("/tasks/");
  await page.getByLabel("Filter task packs").fill("render-lab-tasks-llm");
  await expect(page.locator("[data-package-row]:visible")).toHaveCount(1);
  await expect(page.locator("[data-package-row]:visible")).toContainText("@render-lab/tasks-llm");
});

for (const [state, match] of [
  ["current", (p: (typeof packs)[number][1]) => p.publishedVersion === p.sourceVersion],
  ["earlier", (p: (typeof packs)[number][1]) => p.publishedVersion && p.publishedVersion !== p.sourceVersion],
  ["pending", (p: (typeof packs)[number][1]) => !p.publishedVersion],
] as const) {
  const pack = packs.find(([, info]) => match(info));
  if (!pack) continue;
  test(`package page explains the ${state} Python release and labels TypeScript types`, async ({ page }) => {
    const [name, info] = pack;
    await page.goto(`/tasks/${name.replace("@render-lab/tasks-", "")}/`);
    const section = page.locator("[data-python-package]");
    await expect(section).toContainText(info.distribution);
    await expect(section).toContainText(state === "pending" ? "not yet on PyPI" : state === "earlier" ? "earlier release" : info.module + ".tasks");
    await expect(page.getByRole("heading", { name: "Task reference" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Python", level: 4 })).toHaveCount(info.taskCount);
    await expect(page.locator("dd").filter({ hasText: /^TaskContext$/ })).toHaveCount(0);
  });
}

for (const path of ["/status/"]) {
  test(`${path} shows verified release status and remains accessible`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("[data-python-release-status]")).toContainText(snapshot.checkedAt);
    const releases = page.locator("[data-python-release-status]");
    await releases.locator("summary").click();
    await expect(releases.locator('a[href^="https://pypi.org/"]')).toHaveCount(
      Object.values(snapshot.packages).filter((entry) => entry.publishedVersion).length,
    );
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

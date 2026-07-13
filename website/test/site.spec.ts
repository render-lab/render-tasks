import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const path of ["/", "/tasks/", "/tasks/slack/"]) {
  test(`${path} has no automatically detectable accessibility violations`, async ({
    page,
  }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

for (const path of ["/", "/tasks/", "/tasks/slack/"]) {
  test(`${path} has no automatically detectable accessibility violations in dark theme`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("starlight-theme", "dark");
    });
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

test("catalog filters task names and politely announces the result", async ({
  page,
}) => {
  await page.goto("/tasks/");
  await page.getByLabel("Filter task packs").fill("slack.postMessage");
  await expect(page.locator("[data-package-row]:visible")).toHaveCount(1);
  await expect(
    page.locator("[data-package-row][hidden]"),
  ).toHaveCount(
    (await page.locator("[data-package-row]").count()) - 1,
  );
  await expect(page.locator("#catalog-status")).toHaveAttribute(
    "aria-live",
    "polite",
  );
  await expect(page.locator("#catalog-status")).toContainText("1 pack");
});

test("home uses the documentation layout with a single hero heading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  expect(await page.evaluate(() => window.innerWidth)).toBe(1440);
  await expect(page.locator("#starlight__sidebar")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Assemble durable workflows from reusable tasks.",
    }),
  ).toHaveCount(1);
  await expect(page.locator("h1:visible")).toHaveCount(1);
  await expect(
    page.getByText("Render Tasks", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
});

test("custom pages omit an Overview-only table of contents", async ({ page }) => {
  for (const path of ["/", "/tasks/", "/tasks/slack/", "/examples/"]) {
    await page.goto(path);
    await expect(
      page.getByRole("navigation", { name: "On this page Overview" }),
    ).toHaveCount(0);
  }
});

test("package directory rows stack without overflow at 412px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/tasks/");

  const row = page.locator("[data-package-row]").filter({
    hasText: "braintrust.deleteDatasetRows",
  });
  const identity = row.locator("[data-package-identity]");
  const preview = row.locator("[data-package-task-preview]");
  const count = row.locator("[data-package-task-count]");

  await expect(row).toHaveCount(1);
  await expect(identity).toBeVisible();
  await expect(preview).toContainText("braintrust.deleteDatasetRows");
  await expect(count).toBeVisible();

  const [rowBox, identityBox, previewBox, countBox] = await Promise.all([
    row.boundingBox(),
    identity.boundingBox(),
    preview.boundingBox(),
    count.boundingBox(),
  ]);
  expect(rowBox).not.toBeNull();
  expect(identityBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(countBox).not.toBeNull();
  expect(previewBox?.y).toBeGreaterThan((identityBox?.y ?? 0) + (identityBox?.height ?? 0));
  expect(countBox?.y).toBeGreaterThan((previewBox?.y ?? 0) + (previewBox?.height ?? 0));

  const widths = await page.evaluate(() => {
    const longTask = Array.from(
      document.querySelectorAll<HTMLElement>("[data-package-row]"),
    ).find((candidate) =>
      candidate.textContent?.includes("braintrust.deleteDatasetRows"),
    );
    return {
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      row: longTask?.scrollWidth ?? 0,
      rowVisible: longTask?.clientWidth ?? 0,
    };
  });
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  expect(widths.row).toBeLessThanOrEqual(widths.rowVisible);
});

test("pages do not overflow horizontally at the active viewport", async ({
  page,
}) => {
  for (const path of ["/", "/tasks/"]) {
    await page.goto(path);
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  }
});

test("example directory uses aligned rows with consistent package labels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/examples/");

  const directory = page.locator("[data-example-directory]");
  const row = page.locator("[data-example-row]").first();
  const identity = row.locator("[data-example-identity]");
  const packs = row.locator("[data-example-packs]");
  const action = row.locator("[data-example-action]");
  const labels = row.locator("[data-example-pack]");

  await expect(directory).toHaveCount(1);
  await expect(row).toHaveCount(1);
  await expect(identity).toBeVisible();
  await expect(packs).toBeVisible();
  await expect(action).toBeVisible();
  await expect(labels).not.toHaveCount(0);

  const [identityBox, packsBox, actionBox] = await Promise.all([
    identity.boundingBox(),
    packs.boundingBox(),
    action.boundingBox(),
  ]);
  expect(identityBox).not.toBeNull();
  expect(packsBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(Math.abs((identityBox?.y ?? 0) - (packsBox?.y ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((identityBox?.y ?? 0) - (actionBox?.y ?? 0))).toBeLessThanOrEqual(1);

  const labelHeights = await labels.evaluateAll((elements) =>
    elements.map((element) => Math.round(element.getBoundingClientRect().height)),
  );
  expect(new Set(labelHeights).size).toBe(1);
});

test("example rows stack at 412px without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/examples/");

  const row = page.locator("[data-example-row]").filter({
    hasText: "durable AI media pipeline",
  });
  const identity = row.locator("[data-example-identity]");
  const packs = row.locator("[data-example-packs]");
  const action = row.locator("[data-example-action]");

  await expect(row).toHaveCount(1);
  await expect(identity).toBeVisible();
  await expect(packs).toBeVisible();
  await expect(action).toBeVisible();

  const [identityBox, packsBox, actionBox] = await Promise.all([
    identity.boundingBox(),
    packs.boundingBox(),
    action.boundingBox(),
  ]);
  expect(identityBox).not.toBeNull();
  expect(packsBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(packsBox?.y).toBeGreaterThan(
    (identityBox?.y ?? 0) + (identityBox?.height ?? 0),
  );
  expect(actionBox?.y).toBeGreaterThan(
    (packsBox?.y ?? 0) + (packsBox?.height ?? 0),
  );

  const widths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
    row: document.querySelector<HTMLElement>(
      "[data-example-row]",
    )?.scrollWidth,
    rowVisible: document.querySelector<HTMLElement>(
      "[data-example-row]",
    )?.clientWidth,
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  expect(widths.row).toBeLessThanOrEqual(widths.rowVisible ?? 0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("landing and catalog content remain available", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: "Assemble durable workflows from reusable tasks.",
      }),
    ).toBeVisible();
    await page.goto("/tasks/");
    await expect(page.locator("[data-package-row]").first()).toBeVisible();
    await page.goto("/examples/");
    await expect(page.locator("[data-example-row]").first()).toBeVisible();
    await expect(
      page.locator("[data-example-action]").first(),
    ).toHaveAttribute("href", /github\.com\/render-lab\/render-tasks\/tree\/main/);
  });
});

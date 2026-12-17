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
      name: /Install a task\.\s*Skip the boilerplate\./,
    }),
  ).toHaveCount(1);
  await expect(page.locator("h1:visible")).toHaveCount(1);
  await expect(
    page.getByText("Render Tasks", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
});

test("desktop headers stay contained across sidebar breakpoints", async ({
  page,
}) => {
  for (const width of [800, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tasks/");

    const bounds = await page.evaluate(() => {
      const visibleControls = Array.from(
        document.querySelectorAll<HTMLElement>(
          "header a, header button, header input, header select, header textarea",
        ),
      ).filter((element) => {
        const styles = getComputedStyle(element);
        const { height, width } = element.getBoundingClientRect();
        return (
          styles.display !== "none" &&
          styles.visibility !== "hidden" &&
          width > 0 &&
          height > 0
        );
      });

      return {
        documentWidth: document.documentElement.scrollWidth,
        header: document.querySelector("header")?.getBoundingClientRect().toJSON(),
        controls: visibleControls.map((element) =>
          element.getBoundingClientRect().toJSON(),
        ),
        viewportWidth: document.documentElement.clientWidth,
      };
    });

    expect(bounds.documentWidth).toBeLessThanOrEqual(bounds.viewportWidth);
    expect(bounds.header?.left).toBeGreaterThanOrEqual(0);
    expect(bounds.header?.right).toBeLessThanOrEqual(bounds.viewportWidth);
    for (const control of bounds.controls) {
      expect(control.left).toBeGreaterThanOrEqual(0);
      expect(control.right).toBeLessThanOrEqual(bounds.viewportWidth);
    }
  }
});

test("interactive surfaces use square corners", async ({ page }) => {
  const expectSquareCorners = async (selector: string) => {
    await expect(page.locator(selector).first()).toHaveCSS("border-radius", "0px");
  };

  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/");
  await expectSquareCorners(".hero .primary-action");
  await expectSquareCorners(".hero .secondary-action");
  await expectSquareCorners("button[data-open-modal]");
  await expectSquareCorners("starlight-theme-select select");

  await page.goto("/tasks/");
  await expectSquareCorners("#catalog-filter");
  await expectSquareCorners("[data-package-row] .task-preview li");
  await expectSquareCorners("[data-package-row] .task-count");
  await expectSquareCorners("#starlight__sidebar a[aria-current='page']");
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
  const taskBadgeHeights = await preview.locator("li").evaluateAll((badges) =>
    badges.map((badge) => badge.getBoundingClientRect().height),
  );
  expect(new Set(taskBadgeHeights).size).toBe(1);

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

test("task badges share a common baseline and height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tasks/");

  const badges = page
    .locator("[data-package-row]")
    .filter({ hasText: "@render-lab/tasks-github" })
    .locator("[data-package-task-preview] li");
  const boxes = await badges.evaluateAll((elements) =>
    elements.slice(0, 2).map((element) => {
      const box = element.getBoundingClientRect();
      return { height: Math.round(box.height), top: Math.round(box.top) };
    }),
  );
  expect(new Set(boxes.map(({ height }) => height)).size).toBe(1);
  expect(new Set(boxes.map(({ top }) => top)).size).toBe(1);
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
  const labelTops = await labels.evaluateAll((elements) =>
    elements.slice(0, 2).map((element) => Math.round(element.getBoundingClientRect().top)),
  );
  expect(new Set(labelHeights).size).toBe(1);
  expect(new Set(labelTops).size).toBe(1);
});

test("example rows stack at 412px without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/examples/");

  const row = page.locator("[data-example-row]").filter({
    hasText: "AI media pipeline",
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

  await action.locator("summary").click();
  await expect(action.locator('[data-install="TypeScript"] code')).toBeVisible();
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
        name: /Install a task\.\s*Skip the boilerplate\./,
      }),
    ).toBeVisible();
    await page.goto("/tasks/");
    await expect(page.locator("[data-package-row]").first()).toBeVisible();
    await page.goto("/examples/");
    await expect(page.locator("[data-example-row]").first()).toBeVisible();
    const action = page.locator("[data-example-action]").first();
    await action.locator("summary").click();
    await expect(action.locator('[data-install="TypeScript"] code')).toContainText("pnpm add --save-exact @renderinc/sdk@");
    await expect(page.locator("[data-example-pack] a").first()).toHaveAttribute("href", /^\/tasks\//);
  });
});

/*
 * Starlight paints the header's bottom rule and the sidebar's trailing rule
 * with --sl-color-hairline-shade, which falls back to --sl-color-black in dark.
 * Aliasing the brand palette onto Starlight's variables without also aliasing
 * -shade left both borders the exact colour of the page background.
 */
for (const theme of ["light", "dark"] as const) {
  test(`structural borders stay visible against their surface in ${theme}`, async ({
    page,
  }) => {
    await page.addInitScript((t) => {
      localStorage.setItem("starlight-theme", t);
    }, theme);
    await page.goto("/");

    const measured = await page.evaluate(() => {
      const read = (selector: string, side: "Bottom" | "InlineEnd") => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          border:
            side === "Bottom"
              ? style.borderBottomColor
              : style.borderInlineEndColor,
          background: style.backgroundColor,
        };
      };
      return {
        header: read("header.header", "Bottom"),
        sidebar: read("#starlight__sidebar", "InlineEnd"),
      };
    });

    expect(measured.header).not.toBeNull();
    expect(measured.header!.border).not.toBe(measured.header!.background);
    expect(measured.sidebar).not.toBeNull();
    expect(measured.sidebar!.border).not.toBe(measured.sidebar!.background);
  });
}

/*
 * A rule sharing a line with a WIDER rule shows through as a step where the
 * narrower one begins. Starlight's ContentPanel separator landed on the
 * header's border-bottom (full width vs content width), and nested code
 * containers each drew their own frame. Both were invisible while the dark
 * hairline matched the page background.
 *
 * Pairs with identical spans are excluded — that is Starlight's deliberate
 * stacking for the mobile ToC, and it reads as a single line.
 */
for (const path of ["/", "/principles/"]) {
  test(`no doubled horizontal rules on ${path}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("starlight-theme", "dark");
    });
    await page.goto(path);

    const doubled = await page.evaluate(() => {
      const describe = (el: Element) =>
        el.tagName.toLowerCase() +
        (el.id ? `#${el.id}` : "") +
        (typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/)[0]}`
          : "");

      const rules: Array<{ el: string; y: number; x0: number; x1: number }> = [];
      for (const el of document.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        if (box.width < 200) continue;
        if (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none")
          rules.push({ el: describe(el), y: Math.round(box.top), x0: box.left, x1: box.right });
        if (parseFloat(style.borderBottomWidth) > 0 && style.borderBottomStyle !== "none")
          rules.push({ el: describe(el), y: Math.round(box.bottom), x0: box.left, x1: box.right });
      }

      const pairs: string[] = [];
      for (let i = 0; i < rules.length; i++) {
        for (let j = i + 1; j < rules.length; j++) {
          const a = rules[i]!;
          const b = rules[j]!;
          const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          if (Math.abs(a.y - b.y) > 1 || overlap <= 20) continue;
          // Two rules sharing a line with IDENTICAL spans are the deliberate
          // stacking Starlight uses (MobileTableOfContents' .dropdown pulls
          // itself up by its own border width) — they paint over each other
          // and read as one line. The defect is a pair whose spans DIFFER:
          // the wider rule shows through as a step where the narrower begins.
          const stepped =
            Math.abs(a.x0 - b.x0) > 20 || Math.abs(a.x1 - b.x1) > 20;
          if (stepped) {
            pairs.push(`${a.el}@y${a.y} steps against ${b.el}@y${b.y}`);
          }
        }
      }
      return pairs;
    });

    expect(doubled).toEqual([]);
  });
}

/*
 * The site footer breaks out of the centered reading column to span the full
 * content panel, cancelling the panel's own inline padding with a negative
 * margin. That padding is Starlight's `--sl-content-pad-x`, which is 1rem below
 * its layout breakpoint and 1.5rem above it. Hardcoding the wide value pulled
 * the footer 8px past each edge on every narrower viewport, so the document
 * scrolled horizontally. 800px is the width that regressed without any test
 * noticing.
 */
for (const width of [412, 800, 1280]) {
  test(`site footer stays within the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tasks/");

    const box = await page.locator(".site-footer").boundingBox();
    expect(box).not.toBeNull();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);

    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  });
}

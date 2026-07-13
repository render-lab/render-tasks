import { access, readFile } from "node:fs/promises";
import { dirname, extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import fg from "fast-glob";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distRoot = resolve(websiteRoot, "dist");
const htmlFiles = await fg("**/*.html", { absolute: true, cwd: distRoot });
const failures: string[] = [];

type TargetResolution =
  | { target: string }
  | { failure: string }
  | undefined;

function pagePathFor(htmlPath: string): string {
  const outputPath = relative(distRoot, htmlPath).split(sep).join("/");

  if (outputPath.endsWith("/index.html")) {
    return `/${outputPath.slice(0, -"index.html".length)}`;
  }
  if (outputPath === "index.html") {
    return "/";
  }
  return `/${outputPath}`;
}

function targetFor(
  href: string,
  sourceHtmlPath: string,
): TargetResolution {
  if (
    href.startsWith("#") ||
    href.startsWith("//") ||
    /^[a-z][a-z\d+.-]*:/i.test(href)
  ) {
    return undefined;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(
      new URL(
        href,
        `https://render-tasks.test${pagePathFor(sourceHtmlPath)}`,
      ).pathname,
    );
  } catch {
    return { failure: "malformed internal path" };
  }

  const target = pathname.endsWith("/")
    ? resolve(distRoot, pathname.slice(1), "index.html")
    : extname(pathname)
      ? resolve(distRoot, pathname.slice(1))
      : resolve(distRoot, pathname.slice(1), "index.html");
  const targetRelative = relative(distRoot, target);

  if (targetRelative.startsWith(`..${sep}`) || targetRelative === "..") {
    return { failure: "internal path escapes dist" };
  }
  return { target };
}

for (const htmlPath of htmlFiles) {
  const $ = cheerio.load(await readFile(htmlPath, "utf8"));

  for (const element of $("a[href]").toArray()) {
    const href = $(element).attr("href");
    if (href === undefined) continue;

    const resolution = targetFor(href, htmlPath);
    if (!resolution) continue;
    if ("failure" in resolution) {
      failures.push(
        `${relative(websiteRoot, htmlPath)}: ${href} (${resolution.failure})`,
      );
      continue;
    }

    try {
      await access(resolution.target);
    } catch {
      failures.push(`${relative(websiteRoot, htmlPath)}: ${href}`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Broken internal links:\n${failures.join("\n")}`);
  process.exit(1);
}

console.log(`Checked ${htmlFiles.length} HTML files.`);

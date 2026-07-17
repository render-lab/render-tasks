import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import fg from "fast-glob";
import ts from "typescript";
import { packageDescriptions } from "../data/packageDescriptions.js";
import {
  CatalogValidationError,
  type Catalog,
  type CatalogPackage,
  type CatalogTask,
} from "./types.js";

interface PackageJson {
  name?: string;
  version?: string;
  description?: string;
}

interface ParsedSourceFile extends ts.SourceFile {
  parseDiagnostics: readonly ts.DiagnosticWithLocation[];
}

function repoRelative(repoRoot: string, path: string): string {
  return relative(repoRoot, path).split(sep).join("/");
}

function parseSource(sourceText: string, fileName: string): ts.SourceFile {
  const source = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const diagnostics = (source as ParsedSourceFile).parseDiagnostics;
  if (diagnostics.length > 0) {
    const diagnostic = diagnostics[0];
    throw new CatalogValidationError(
      `${fileName} contains invalid TypeScript: ${ts.flattenDiagnosticMessageText(
        diagnostic.messageText,
        "\n",
      )}`,
    );
  }
  return source;
}

function textOfType(node: ts.TypeNode | undefined): string {
  if (!node) return "unknown";
  if (
    ts.isTypeReferenceNode(node) &&
    node.typeName.getText() === "Promise" &&
    node.typeArguments?.[0]
  ) {
    return node.typeArguments[0].getText();
  }
  return node.getText();
}

function summaryOf(node: ts.Node, fallback: string): string {
  const comment = ts
    .getJSDocCommentsAndTags(node)
    .filter(ts.isJSDoc)
    .map((doc) => doc.comment)
    .find((value): value is string => typeof value === "string");
  return comment?.replace(/\s+/g, " ").trim() ?? fallback;
}

function descriptionFromReadme(readme: string): string | undefined {
  return readme
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("#"));
}

interface ExportBinding {
  localName: string;
  publicName: string;
  sourcePath: string;
}

function exportBindings(sourceText: string, fileName: string): ExportBinding[] {
  const source = parseSource(sourceText, fileName);
  const bindings: ExportBinding[] = [];

  for (const statement of source.statements) {
    if (
      !ts.isExportDeclaration(statement) ||
      !statement.exportClause ||
      !ts.isNamedExports(statement.exportClause) ||
      !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      continue;
    }
    const modulePath = statement.moduleSpecifier.text;
    const sourceModulePath = modulePath.endsWith(".js")
      ? `${modulePath.slice(0, -3)}.ts`
      : modulePath;
    const sourcePath = resolve(fileName, "..", sourceModulePath);
    for (const element of statement.exportClause.elements) {
      bindings.push({
        localName: element.propertyName?.text ?? element.name.text,
        publicName: element.name.text,
        sourcePath,
      });
    }
  }

  return bindings;
}

/** Find a function declaration by name within a single source file. */
function findFunctionDeclaration(
  source: ts.SourceFile,
  name: string,
): ts.FunctionDeclaration | undefined {
  return source.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === name,
  );
}

/**
 * Resolve the sibling module a name is imported from, if any. A task file may
 * keep its `*Impl` in a task-free helper module (so sibling tasks can reuse it
 * without triggering this task's registration) and import it back in.
 */
function importedFrom(source: ts.SourceFile, name: string): string | undefined {
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !statement.importClause?.namedBindings ||
      !ts.isNamedImports(statement.importClause.namedBindings) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      continue;
    }
    const match = statement.importClause.namedBindings.elements.some(
      (element) => element.name.text === name,
    );
    if (!match) continue;
    const modulePath = statement.moduleSpecifier.text;
    if (!modulePath.startsWith(".")) return undefined;
    const sourceModulePath = modulePath.endsWith(".js")
      ? `${modulePath.slice(0, -3)}.ts`
      : `${modulePath}.ts`;
    return resolve(source.fileName, "..", sourceModulePath);
  }
  return undefined;
}

function implementationType(
  source: ts.SourceFile,
  implementationName: string,
): { inputType: string; outputType: string } {
  let declaration = findFunctionDeclaration(source, implementationName);
  let declaringSource = source;

  // The impl may live in an imported task-free helper module rather than the
  // task file itself; follow the import one hop to find the declaration.
  if (!declaration) {
    const importPath = importedFrom(source, implementationName);
    if (importPath) {
      const helperSource = parseSource(readFileSync(importPath, "utf8"), importPath);
      const helperDeclaration = findFunctionDeclaration(helperSource, implementationName);
      if (helperDeclaration) {
        declaration = helperDeclaration;
        declaringSource = helperSource;
      }
    }
  }

  if (!declaration) {
    throw new CatalogValidationError(
      `${source.fileName} does not declare implementation ${implementationName}`,
    );
  }
  return {
    inputType: declaration.parameters[0]?.type?.getText(declaringSource) ?? "unknown",
    outputType: textOfType(declaration.type),
  };
}

function taskFromDeclaration(
  declaration: ts.VariableDeclaration,
  source: ts.SourceFile,
  repoRoot: string,
): CatalogTask | undefined {
  if (!ts.isIdentifier(declaration.name)) return undefined;
  if (!declaration.initializer || !ts.isCallExpression(declaration.initializer)) {
    return undefined;
  }
  if (
    !ts.isIdentifier(declaration.initializer.expression) ||
    declaration.initializer.expression.text !== "task"
  ) {
    return undefined;
  }

  const [options, implArgument] = declaration.initializer.arguments;
  if (!options || !ts.isObjectLiteralExpression(options)) {
    throw new CatalogValidationError(
      `Task ${declaration.name.text} has no object-literal options`,
    );
  }
  const nameProperty = options.properties.find(
    (property): property is ts.PropertyAssignment =>
      ts.isPropertyAssignment(property) &&
      property.name.getText(source).replaceAll('"', "") === "name",
  );
  if (!nameProperty || !ts.isStringLiteral(nameProperty.initializer)) {
    throw new CatalogValidationError(
      `Task ${declaration.name.text} has no literal registration name`,
    );
  }
  if (!implArgument || !ts.isIdentifier(implArgument)) {
    throw new CatalogValidationError(
      `Task ${nameProperty.initializer.text} has no implementation identifier`,
    );
  }

  const types = implementationType(source, implArgument.text);
  const variableStatement = declaration.parent.parent;

  return {
    exportName: declaration.name.text,
    registeredName: nameProperty.initializer.text,
    summary: summaryOf(variableStatement, nameProperty.initializer.text),
    ...types,
    sourcePath: repoRelative(repoRoot, source.fileName),
  };
}

async function loadPackage(
  repoRoot: string,
  packageJsonPath: string,
): Promise<CatalogPackage> {
  try {
    const packageRoot = resolve(packageJsonPath, "..");
    const rawPackage = JSON.parse(
      await readFile(packageJsonPath, "utf8"),
    ) as PackageJson;
    if (!rawPackage.name || !rawPackage.version) {
      throw new CatalogValidationError(
        `${repoRelative(repoRoot, packageJsonPath)} needs name and version`,
      );
    }

    const readmePath = resolve(packageRoot, "README.md");
    const slug = rawPackage.name.replace("@render-lab/tasks-", "");
    const description =
      packageDescriptions[slug] ??
      rawPackage.description ??
      descriptionFromReadme(await readFile(readmePath, "utf8"));
    if (!description) {
      throw new CatalogValidationError(
        `${repoRelative(repoRoot, packageJsonPath)} needs a description or README summary`,
      );
    }

    const indexPath = resolve(packageRoot, "src/index.ts");
    const indexExports = exportBindings(await readFile(indexPath, "utf8"), indexPath);
    const sourcePaths = await fg("src/**/*.ts", {
      absolute: true,
      cwd: packageRoot,
      ignore: ["src/index.ts", "src/**/*.test.ts", "src/**/*.live.test.ts"],
    });
    const tasks: CatalogTask[] = [];

    for (const sourcePath of sourcePaths.sort()) {
      const source = parseSource(await readFile(sourcePath, "utf8"), sourcePath);
      for (const statement of source.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const declaration of statement.declarationList.declarations) {
          const task = taskFromDeclaration(declaration, source, repoRoot);
          if (!task) continue;
          const indexExport = indexExports.find(
            (binding) =>
              binding.localName === task.exportName &&
              binding.sourcePath === sourcePath,
          );
          if (!indexExport) {
            throw new CatalogValidationError(
              `${task.registeredName} is not exported from ${repoRelative(repoRoot, indexPath)}`,
            );
          }
          tasks.push({ ...task, exportName: indexExport.publicName });
        }
      }
    }

    return {
      slug,
      name: rawPackage.name,
      version: rawPackage.version,
      description,
      readmePath: repoRelative(repoRoot, readmePath),
      tasks: tasks.sort((a, b) =>
        a.registeredName.localeCompare(b.registeredName),
      ),
    };
  } catch (error) {
    if (error instanceof CatalogValidationError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new CatalogValidationError(
      `Unable to parse package ${repoRelative(repoRoot, packageJsonPath)}: ${message}`,
    );
  }
}

export async function loadCatalog(repoRoot: string): Promise<Catalog> {
  const indexPaths = await fg("packages/tasks-*/src/index.ts", {
    absolute: true,
    cwd: repoRoot,
    ignore: ["packages/tasks-core/src/index.ts"],
  });
  const packages = await Promise.all(
    indexPaths
      .sort()
      .map((indexPath) =>
        loadPackage(repoRoot, resolve(indexPath, "../..", "package.json")),
      ),
  );
  const owners = new Map<string, string>();
  for (const packageEntry of packages) {
    for (const task of packageEntry.tasks) {
      const owner = owners.get(task.registeredName);
      if (owner) {
        throw new CatalogValidationError(
          `Duplicate registered task name "${task.registeredName}" in ${owner} and ${packageEntry.name}`,
        );
      }
      owners.set(task.registeredName, packageEntry.name);
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    packages,
  };
}

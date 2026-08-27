/**
 * One-time codemod for the @renderinc/sdk 0.6.0 -> 1.0.0 migration.
 *
 * Two breaking changes are handled:
 *
 *  1. A task function's signature gained a context first parameter:
 *     `(...args) => R` became `(ctx: TaskContext, ...args) => R`.
 *  2. `task()` used to return a callable; it now returns a TaskDefinition, so a
 *     direct call to a wrapped task has to go through `ctx.run(task, ...args)`
 *     (or `task.func(ctx, ...args)` to run it in-process, as tests do).
 *
 * Identifier matching is scope-aware on purpose. Task names like `get`, `request`
 * and `create` collide with ordinary local helpers, so a bare-name match would
 * rewrite unrelated code. A call is only rewritten when the identifier actually
 * resolves to a task const, and a local declaration always shadows an import.
 *
 * Call sites with no `ctx` in scope are left alone and reported: threading a
 * context through those needs a real decision (usually turning a default-deps
 * object into a factory), not a guess.
 *
 * Usage:
 *   node scripts/codemod-sdk-ctx.mjs .                  # dry run, prints a plan
 *   node scripts/codemod-sdk-ctx.mjs . --apply          # write changes
 *   node scripts/codemod-sdk-ctx.mjs . --filter=tasks-gmail --apply
 *
 * Requires the TypeScript 5 AST API. The repo ships TypeScript 7, whose AST is
 * only exposed under `unstable/*`, so point TS_LIB at a typescript@5 install:
 *   TS_LIB=/path/to/node_modules/typescript node scripts/codemod-sdk-ctx.mjs .
 */
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const ts = (() => {
  for (const c of [process.env.TS_LIB, "typescript"].filter(Boolean)) {
    try {
      const m = require_(c);
      if (typeof m.createSourceFile === "function") return m;
    } catch {
      /* try next */
    }
  }
  console.error("codemod: need the TypeScript 5 AST API. Set TS_LIB to a typescript@5 install.");
  process.exit(1);
})();

const root = resolve(process.argv[2] ?? ".");
const apply = process.argv.includes("--apply");
const filter = process.argv.find((a) => a.startsWith("--filter="))?.slice(9);
const verbose = process.argv.includes("--verbose");
/**
 * Only rewrite wrapped-task calls in non-test sources. The parameter and
 * test passes are not idempotent, so a second run over already-migrated files
 * needs this to avoid inserting a context twice.
 */
const wrappedSrcOnly = process.argv.includes("--wrapped-src-only");

const SDK_WORKFLOWS = "@renderinc/sdk/workflows";
const TEST_UTILS = "@render-lab/test-utils";

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === "dist" || e === ".git") continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (e.endsWith(".ts") && !e.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const allTs = walk(root);
const inWorkspace = (f) => f.includes("/packages/") || f.includes("/examples/");
/**
 * In this monorepo, only packages/ and examples/ are migration targets. In a
 * consumer repo there is no such layout, so take every source file instead.
 */
const universe = allTs.some(inWorkspace) ? allTs.filter(inWorkspace) : allTs;
const parse = (f) => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.ESNext, true);
/** Every file is parsed: resolution needs the whole graph even when filtered. */
const srcs = new Map(universe.map((f) => [f, parse(f)]));
/** Files eligible for edits. */
const targetFiles = new Set(filter ? universe.filter((f) => f.includes(filter)) : universe);

const isTestFile = (f) => /\/test\//.test(f) || f.endsWith(".test.ts");
const fnLike = (n) =>
  ts.isFunctionDeclaration(n) ||
  ts.isFunctionExpression(n) ||
  ts.isArrowFunction(n) ||
  ts.isMethodDeclaration(n);

/** package name -> src dir, for resolving bare @render-lab/* specifiers. */
const pkgSrcDir = new Map();
for (const group of ["packages", "examples"]) {
  const base = join(root, group);
  if (!existsSync(base)) continue;
  for (const e of readdirSync(base)) {
    const pj = join(base, e, "package.json");
    if (!existsSync(pj)) continue;
    try {
      const name = JSON.parse(readFileSync(pj, "utf8")).name;
      if (name) pkgSrcDir.set(name, join(base, e, "src"));
    } catch {
      /* ignore unreadable manifest */
    }
  }
}

// ---------------------------------------------------------------------------
// Pass 1: per-file declarations.
// ---------------------------------------------------------------------------
/** file -> Set(name) declared as `const NAME = task(...)` */
const taskConstsByFile = new Map();
/** file -> Set(name) declared locally at all (functions, consts, imports) */
const localNamesByFile = new Map();
/** file -> Map(name -> module specifier) for named imports */
const importsByFile = new Map();
/** file -> Set(function node) that must gain a ctx parameter */
const ctxTargetsByFile = new Map();
/** file -> Set(name) of local functions that are task targets */
const taskTargetNamesByFile = new Map();

const addTo = (map, file, value) => {
  if (!map.has(file)) map.set(file, new Set());
  map.get(file).add(value);
};

for (const [file, src] of srcs) {
  const imports = new Map();
  const visit = (n) => {
    if (ts.isImportDeclaration(n) && n.importClause) {
      const spec = n.moduleSpecifier.text;
      const nb = n.importClause.namedBindings;
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) {
          const local = el.name.text;
          const orig = el.propertyName?.text ?? local;
          imports.set(local, { spec, orig });
          addTo(localNamesByFile, file, local);
        }
      }
      if (n.importClause.name) addTo(localNamesByFile, file, n.importClause.name.text);
    }
    if (ts.isFunctionDeclaration(n) && n.name) addTo(localNamesByFile, file, n.name.text);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) {
      addTo(localNamesByFile, file, n.name.text);
      if (
        n.initializer &&
        ts.isCallExpression(n.initializer) &&
        ts.isIdentifier(n.initializer.expression) &&
        n.initializer.expression.text === "task"
      ) {
        addTo(taskConstsByFile, file, n.name.text);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
  importsByFile.set(file, imports);
}

/** installed pack name -> dist dir, for resolving bare specifiers in a consumer repo. */
const pkgDistDir = new Map();

/**
 * Index the .d.ts of every installed @render-lab pack.
 *
 * A consumer repo gets the packs from node_modules, not from a sibling folder,
 * so the only way to know which imported names are wrapped tasks (and which
 * impls take a context) is to read what the packs actually ship. These files are
 * never edited: they are not in `universe`, so they cannot become targets.
 */
function indexInstalledPacks() {
  const base = join(root, "node_modules", "@render-lab");
  if (!existsSync(base)) return;
  for (const pkg of readdirSync(base)) {
    const dist = join(base, pkg, "dist");
    if (!existsSync(dist)) continue;
    pkgDistDir.set(`@render-lab/${pkg}`, dist);
    for (const entry of readdirSync(dist)) {
      if (!entry.endsWith(".d.ts")) continue;
      const file = join(dist, entry);
      const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ESNext, true);
      srcs.set(file, src);
      for (const st of src.statements) {
        // export declare const X: TaskDefinition<...>  =>  a wrapped task
        if (ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (ts.isIdentifier(d.name) && d.type && /TaskDefinition/.test(d.type.getText(src))) {
              addTo(taskConstsByFile, file, d.name.text);
            }
          }
        }
        // export declare function xImpl(ctx: TaskContext, ...)  =>  takes a context
        if (ts.isFunctionDeclaration(st) && st.name) {
          const first = st.parameters[0];
          if (first && ts.isIdentifier(first.name) && first.name.text === "ctx") {
            addTo(taskTargetNamesByFile, file, st.name.text);
          }
        }
      }
    }
  }
}
indexInstalledPacks();

/** Resolve an import specifier to the set of files it could declare names in. */
function resolveSpecFiles(fromFile, spec) {
  const out = [];
  if (spec.startsWith(".")) {
    const base = join(dirname(fromFile), spec.replace(/\.js$/, ""));
    for (const cand of [`${base}.ts`, join(base, "index.ts")]) {
      if (existsSync(cand)) out.push(cand);
    }
    // A barrel re-exports its siblings, so include the directory it indexes.
    const last = out[out.length - 1];
    if (last && last.endsWith("index.ts")) {
      out.push(...universe.filter((f) => dirname(f) === dirname(last)));
    }
    return out;
  }
  // Bare specifier: @render-lab/<pkg> or @render-lab/<pkg>/<sub>
  const m = spec.match(/^(@[^/]+\/[^/]+)(?:\/(.+))?$/);
  if (!m) return out;
  const dir = pkgSrcDir.get(m[1]);
  if (dir) {
    if (m[2]) {
      const sub = join(dir, `${m[2].replace(/\.js$/, "")}.ts`);
      if (existsSync(sub)) return [sub];
    }
    return universe.filter((f) => f.startsWith(dir + "/"));
  }
  // Not a sibling package: fall back to the installed pack's declarations.
  const dist = pkgDistDir.get(m[1]);
  if (!dist) return out;
  if (m[2]) {
    const sub = join(dist, `${m[2].replace(/\.js$/, "")}.d.ts`);
    if (existsSync(sub)) return [sub];
  }
  return [...srcs.keys()].filter((f) => f.startsWith(dist + "/"));
}

/** Is `name`, as used in `file`, actually a wrapped task const? */
function isTaskConstInScope(file, name) {
  if ((taskConstsByFile.get(file) ?? new Set()).has(name)) return true;
  const imp = importsByFile.get(file)?.get(name);
  if (!imp) return false;
  for (const f of resolveSpecFiles(file, imp.spec)) {
    if ((taskConstsByFile.get(f) ?? new Set()).has(imp.orig)) return true;
  }
  return false;
}

/** Resolve a task()'s identifier argument to its declaring function node. */
function findDecl(file, name, seen = new Set()) {
  const key = `${file}::${name}`;
  if (seen.has(key)) return null;
  seen.add(key);
  const src = srcs.get(file);
  if (!src) return null;

  let found = null;
  const visit = (n) => {
    if (found) return;
    if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = { file, node: n };
    else ts.forEachChild(n, visit);
  };
  visit(src);
  if (found) return found;

  const imp = importsByFile.get(file)?.get(name);
  if (!imp) return null;
  for (const f of resolveSpecFiles(file, imp.spec)) {
    const hit = findDecl(f, imp.orig, seen);
    if (hit) return hit;
  }
  return null;
}

// Collect the functions that need a ctx parameter.
for (const [file, src] of srcs) {
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "task") {
      const a = n.arguments[1];
      if (a && ts.isIdentifier(a)) {
        const d = findDecl(file, a.text);
        if (d) {
          addTo(ctxTargetsByFile, d.file, d.node);
          addTo(taskTargetNamesByFile, d.file, a.text);
        } else if (verbose) {
          console.warn(`codemod: cannot resolve task target ${a.text} in ${file}`);
        }
      } else if (a && (ts.isFunctionExpression(a) || ts.isArrowFunction(a))) {
        addTo(ctxTargetsByFile, file, a);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}

/**
 * Propagate the context requirement through the call graph.
 *
 * A task target needs a context. So does any function that calls one, and any
 * function that calls *that*, transitively: SDK 1.0 dispatches a run through
 * ctx.run, so the context has to reach every frame that dispatches. Consumer
 * code often routes task calls through a helper layer, which is where this
 * matters.
 *
 * Functions passed around as values rather than called are reported instead of
 * rewritten: changing their arity would break whoever invokes them.
 */
function propagateCtxRequirement() {
  /** file -> Map(name -> function node) for resolvable declarations */
  const declsByFile = new Map();
  for (const [file, src] of srcs) {
    if (file.endsWith(".d.ts")) continue;
    const m = new Map();
    const visit = (n) => {
      if (ts.isFunctionDeclaration(n) && n.name) m.set(n.name.text, n);
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
      ) {
        m.set(n.name.text, n.initializer);
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
    declsByFile.set(file, m);
  }

  /** Resolve a called name to its declaring (file, node), following relative imports. */
  const resolveFn = (file, name, seen = new Set()) => {
    const key = `${file}::${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const local = declsByFile.get(file)?.get(name);
    if (local) return { file, node: local };
    const imp = importsByFile.get(file)?.get(name);
    if (!imp) return null;
    for (const f of resolveSpecFiles(file, imp.spec)) {
      const hit = resolveFn(f, imp.orig, seen);
      if (hit) return hit;
    }
    return null;
  };

  const needs = new Set();
  for (const [, nodes] of ctxTargetsByFile) for (const n of nodes) needs.add(n);

  let grew = true;
  let rounds = 0;
  const unnamed = [];
  while (grew && rounds++ < 20) {
    grew = false;
    for (const [file, src] of srcs) {
      if (file.endsWith(".d.ts")) continue;
      // A test passes fakeCtx() explicitly; its callbacks are invoked by the
      // runner, so their arity is not ours to change.
      if (isTestFile(file)) continue;
      const stack = [];
      const visit = (n) => {
        const isFn = fnLike(n);
        if (isFn) stack.push(n);

        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
          const name = n.expression.text;
          const isTask = isTaskConstInScope(file, name) || isCtxTakingImpl(file, name);
          const target = isTask ? null : resolveFn(file, name);
          const calleeNeeds = isTask || (target && needs.has(target.node));
          if (calleeNeeds) {
            const enclosing = stack[stack.length - 1];
            if (enclosing && !needs.has(enclosing)) {
              const named = [...(declsByFile.get(file) ?? new Map())].some(
                ([, node]) => node === enclosing,
              );
              if (named) {
                needs.add(enclosing);
                grew = true;
              } else {
                const { line } = src.getLineAndCharacterOfPosition(enclosing.getStart(src));
                unnamed.push(`${file.replace(root + "/", "")}:${line + 1}  anonymous function needs ctx`);
              }
            }
          }
        }

        ts.forEachChild(n, visit);
        if (isFn) stack.pop();
      };
      visit(src);
    }
  }

  // Attribute each newly-required function back to its file, and record the
  // names so call sites can be rewritten.
  const added = [];
  for (const [file, src] of srcs) {
    if (file.endsWith(".d.ts")) continue;
    const owned = new Set();
    const visit = (n) => {
      if (fnLike(n) && needs.has(n)) owned.add(n);
      ts.forEachChild(n, visit);
    };
    visit(src);
    for (const n of owned) {
      const existing = ctxTargetsByFile.get(file);
      if (existing?.has(n)) continue;
      if (isTestFile(file)) continue;
      addTo(ctxTargetsByFile, file, n);
      // name it, so calls to it get a forwarded ctx
      const nm = [...(declsByFile.get(file) ?? new Map())].find(([, node]) => node === n)?.[0];
      if (nm) {
        addTo(taskTargetNamesByFile, file, nm);
        added.push(`${file.replace(root + "/", "")}::${nm}`);
      }
    }
  }
  return { added, unnamed: [...new Set(unnamed)] };
}

const propagation = propagateCtxRequirement();

/** Is `name`, as used in `file`, a function that will gain a ctx parameter? */
function isCtxTakingImpl(file, name) {
  if ((taskTargetNamesByFile.get(file) ?? new Set()).has(name)) return true;
  const imp = importsByFile.get(file)?.get(name);
  if (!imp) return false;
  for (const f of resolveSpecFiles(file, imp.spec)) {
    if ((taskTargetNamesByFile.get(f) ?? new Set()).has(imp.orig)) return true;
    // The name may be re-exported from the module that declares it, so follow
    // the chain to the declaration and check that node directly.
    const d = findDecl(f, imp.orig);
    if (d && (ctxTargetsByFile.get(d.file) ?? new Set()).has(d.node)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Pass 2: build edits.
// ---------------------------------------------------------------------------
const edits = new Map();
const addEdit = (file, start, end, text) => {
  if (!edits.has(file)) edits.set(file, []);
  edits.get(file).push({ start, end, text });
};

const skipped = [...propagation.unnamed];
let paramsAdded = 0;
let implForwards = 0;
let implTestArgs = 0;
let wrappedSrcCalls = 0;
let wrappedTestCalls = 0;

// 2a. ctx parameter.
for (const [file, nodes] of wrappedSrcOnly ? [] : ctxTargetsByFile) {
  if (!targetFiles.has(file)) continue;
  const src = srcs.get(file);
  for (const node of nodes) {
    const params = node.parameters;
    if (params.length > 0 && ts.isIdentifier(params[0].name) && params[0].name.text === "ctx") {
      continue;
    }
    const openParen = node.getChildren(src).find((c) => c.kind === ts.SyntaxKind.OpenParenToken);
    if (params.length === 0) {
      addEdit(file, openParen?.end ?? node.getStart(src), openParen?.end ?? node.getStart(src), "ctx: TaskContext");
      paramsAdded++;
      continue;
    }
    // Reuse the existing separator so a one-per-line parameter list keeps its
    // layout instead of collapsing onto a single line.
    const firstStart = params[0].getStart(src);
    const sep = openParen ? src.getFullText().slice(openParen.end, firstStart) : "";
    addEdit(file, firstStart, firstStart, sep.includes("\n") ? `ctx: TaskContext,${sep}` : "ctx: TaskContext, ");
    paramsAdded++;
  }
}

// 2b. call sites.
for (const [file, src] of srcs) {
  if (!targetFiles.has(file)) continue;
  const test = isTestFile(file);
  const stack = [];
  const declaresCtx = (fn) =>
    fn?.parameters?.length > 0 &&
    ts.isIdentifier(fn.parameters[0].name) &&
    fn.parameters[0].name.text === "ctx";
  const willGetCtx = (fn) => (ctxTargetsByFile.get(file) ?? new Set()).has(fn);
  const hasCtx = () => stack.some((fn) => declaresCtx(fn) || willGetCtx(fn));

  const visit = (n) => {
    if (fnLike(n)) stack.push(n);

    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const name = n.expression.text;
      const openParen = n.getChildren(src).find((c) => c.kind === ts.SyntaxKind.OpenParenToken);
      const hasArgs = n.arguments.length > 0;
      const sep =
        hasArgs && openParen
          ? src.getFullText().slice(openParen.end, n.arguments[0].getStart(src))
          : "";
      const gap = !hasArgs ? "" : sep.includes("\n") ? `,${sep}` : ", ";
      const line = () => src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1;
      const rel = file.replace(root + "/", "");

      if (openParen && !wrappedSrcOnly && isCtxTakingImpl(file, name)) {
        // Calling a raw impl: it now takes a context first.
        // Skip when a context is already there, so a re-run is a no-op rather
        // than inserting a second one.
        const firstArg = hasArgs ? n.arguments[0].getText(src) : "";
        if (/^(ctx|fakeCtx\(\)|localCtx\(\)|_ctx)$/.test(firstArg.trim())) {
          ts.forEachChild(n, visit);
          if (fnLike(n)) stack.pop();
          return;
        }
        const at = hasArgs ? n.arguments[0].getStart(src) : openParen.end;
        if (test) {
          addEdit(file, at, at, `fakeCtx()${gap}`);
          implTestArgs++;
        } else if (hasCtx()) {
          addEdit(file, at, at, `ctx${gap}`);
          implForwards++;
        } else {
          skipped.push(`${rel}:${line()}  ${name}(  [raw impl]`);
        }
      } else if (openParen && isTaskConstInScope(file, name)) {
        // Calling a wrapped task: no longer callable in 1.0.
        const from = n.expression.getStart(src);
        const to = openParen.end;
        if (test) {
          if (!wrappedSrcOnly) {
            addEdit(file, from, to, `${name}.func(localCtx()${gap}`);
            wrappedTestCalls++;
          }
        } else if (hasCtx()) {
          addEdit(file, from, to, `ctx.run(${name}${gap}`);
          wrappedSrcCalls++;
        } else {
          skipped.push(`${rel}:${line()}  ${name}(  [wrapped task]`);
        }
      }
    }

    ts.forEachChild(n, visit);
    if (fnLike(n)) stack.pop();
  };
  visit(src);
}

// 2c. imports.
for (const file of [...edits.keys()]) {
  const src = srcs.get(file);
  const text = src.getFullText();
  const list = edits.get(file) ?? [];
  const needsTaskContext = list.some((e) => e.text.includes("TaskContext"));
  const needsFakeCtx = list.some((e) => e.text.includes("fakeCtx()"));
  const needsLocalCtx = list.some((e) => e.text.includes("localCtx()"));

  if (needsTaskContext && !/\bTaskContext\b/.test(text)) {
    const sdkImport = src.statements.find(
      (s) =>
        ts.isImportDeclaration(s) &&
        s.moduleSpecifier.text === SDK_WORKFLOWS &&
        s.importClause?.namedBindings &&
        ts.isNamedImports(s.importClause.namedBindings),
    );
    if (sdkImport) {
      const els = sdkImport.importClause.namedBindings.elements;
      const last = els[els.length - 1];
      addEdit(file, last.end, last.end, ", type TaskContext");
    } else {
      const pos = src.statements[0]?.getStart(src) ?? 0;
      addEdit(file, pos, pos, `import type { TaskContext } from "${SDK_WORKFLOWS}";\n`);
    }
  }

  const wanted = [needsFakeCtx && "fakeCtx", needsLocalCtx && "localCtx"].filter(Boolean);
  if (wanted.length && !new RegExp(`from "${TEST_UTILS}"`).test(text)) {
    const pos = src.statements[0]?.getStart(src) ?? 0;
    addEdit(file, pos, pos, `import { ${wanted.join(", ")} } from "${TEST_UTILS}";\n`);
  }
}

// ---------------------------------------------------------------------------
console.log(`files scanned:          ${targetFiles.size}${filter ? ` (filter: ${filter})` : ""}`);
console.log(`ctx params inserted:    ${paramsAdded}`);
console.log(`  of which propagated:  ${propagation.added.length}`);
console.log(`impl calls + ctx (src): ${implForwards}`);
console.log(`impl calls + fakeCtx:   ${implTestArgs}`);
console.log(`wrapped -> ctx.run:     ${wrappedSrcCalls}`);
console.log(`wrapped -> .func tests: ${wrappedTestCalls}`);
console.log(`files to change:        ${edits.size}`);
console.log(`skipped (need a decision): ${skipped.length}`);
for (const s of skipped) console.log("   ", s);

if (!apply) {
  console.log("\ndry run. re-run with --apply to write.");
  process.exit(0);
}

for (const [file, list] of edits) {
  const original = readFileSync(file, "utf8");
  const sorted = [...list].sort((a, b) => b.start - a.start || b.end - a.end);
  let out = original;
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  writeFileSync(file, out);
}
console.log(`\napplied to ${edits.size} files.`);

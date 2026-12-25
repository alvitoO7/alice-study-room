import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

/**
 * Zero-dependency ES module graph collector & inline bundler for Alice's Study Room.
 *
 * Keeps `src/**\/*.js` native-browser-loadable ES modules with explicit relative `.js`
 * paths while allowing `scripts/build-singlefile.mjs` and `tests/evaluation.test.mjs`
 * to stitch them in topological order without external build tools.
 */

const IMPORT_STATEMENT_RE = /^import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"];?\s*$/gm;
const EXPORT_DECL_RE = /^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm;
const EXPORT_LIST_RE = /^export\s*\{[\s\S]*?\};?\s*$/gm;

function normalizeRel(rootDir, absPath) {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

/**
 * Parses top-level `import` statements at column 0 from an ES module file.
 */
export function parseModuleImports(source) {
  const imports = [];
  IMPORT_STATEMENT_RE.lastIndex = 0;
  let match;
  while ((match = IMPORT_STATEMENT_RE.exec(source)) !== null) {
    imports.push({
      statement: match[0].trim(),
      specifier: match[1],
    });
  }
  return imports;
}

/**
 * Walks one or more entry modules in topological post-order DFS.
 * Throws immediately if any circular local import or missing file is found.
 */
export function collectModuleGraph(entryFiles, rootDir = process.cwd()) {
  const entries = (Array.isArray(entryFiles) ? entryFiles : [entryFiles]).map((f) => path.resolve(f));
  const visited = new Set();
  const visiting = new Set();
  const stack = [];
  const order = [];
  const externalImports = [];
  const seenExternals = new Set();
  const edges = new Map();

  function visit(absPath) {
    if (visited.has(absPath)) return;
    if (visiting.has(absPath)) {
      const cycleStart = stack.indexOf(absPath);
      const cycle = [...stack.slice(cycleStart), absPath].map((p) => normalizeRel(rootDir, p)).join(' -> ');
      throw new Error(`Circular ES module import detected: ${cycle}`);
    }
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing ES module file: ${normalizeRel(rootDir, absPath)}`);
    }

    visiting.add(absPath);
    stack.push(absPath);

    const source = fs.readFileSync(absPath, 'utf8');
    const parsed = parseModuleImports(source);
    const localDeps = [];

    for (const imp of parsed) {
      if (imp.specifier.startsWith('./') || imp.specifier.startsWith('../')) {
        const depAbs = path.resolve(path.dirname(absPath), imp.specifier);
        localDeps.push(normalizeRel(rootDir, depAbs));
        visit(depAbs);
      } else if (!seenExternals.has(imp.statement)) {
        seenExternals.add(imp.statement);
        externalImports.push(imp.statement);
      }
    }

    edges.set(normalizeRel(rootDir, absPath), localDeps);
    stack.pop();
    visiting.delete(absPath);
    visited.add(absPath);
    order.push(absPath);
  }

  for (const entry of entries) {
    visit(entry);
  }

  return { order, externalImports, edges };
}

/**
 * Strips top-level ES module `import` and `export` syntax while preserving
 * all runtime declarations, constants, and comments intact.
 */
export function stripModuleSyntax(source) {
  return source
    .replace(IMPORT_STATEMENT_RE, '')
    .replace(EXPORT_LIST_RE, '')
    .replace(EXPORT_DECL_RE, '')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

/**
 * Bundles one or more entry modules and all their transitive local dependencies
 * into a single JavaScript string in topological order.
 */
export function bundleModuleFiles(entryFiles, {
  rootDir = process.cwd(),
  includeExternalImports = true,
  verifySyntax = true,
} = {}) {
  const graph = collectModuleGraph(entryFiles, rootDir);
  const chunks = [];

  if (includeExternalImports && graph.externalImports.length > 0) {
    chunks.push(graph.externalImports.join('\n'));
  }

  for (const absPath of graph.order) {
    const relPath = normalizeRel(rootDir, absPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const stripped = stripModuleSyntax(raw);
    chunks.push(`// --- Module: ${relPath} ---\n${stripped}`);
  }

  const code = chunks.join('\n\n') + '\n';

  if (verifySyntax) {
    // 1. Strip external ESM imports for fast vm.Script check
    const scriptCheck = code.replace(IMPORT_STATEMENT_RE, '');
    new vm.Script(scriptCheck, { filename: 'bundled-modules.js' });

    // 2. Strict ES-module parse gate via `node --check` (catches duplicate top-level `function` declarations
    //    that classic vm.Script permits but `<script type="module">` rejects with SyntaxError!)
    const tmpPath = path.join(os.tmpdir(), `alice-flat-bundle-check-${process.pid}-${Date.now()}.mjs`);
    try {
      fs.writeFileSync(tmpPath, code, 'utf8');
      execFileSync(process.execPath, ['--check', tmpPath], { stdio: 'pipe' });
    } catch (err) {
      const detail = err?.stderr?.toString?.('utf8')?.trim() || err?.message || 'Unknown ESM SyntaxError';
      throw new Error(`Flat-bundle ES module syntax check failed:\n${detail}`);
    } finally {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
    }
  }

  return { code, graph };
}

/**
 * Convenience wrapper for bundling a single entry file (e.g. src/main.js).
 */
export function bundleEntryModule(entryFile, options = {}) {
  return bundleModuleFiles([entryFile], options);
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
import { beforeAll, expect, test } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));
const src = path.join(root, 'src');
const graph = new Map<string, string[]>();

function staticSpecifiers(file: string, source: string): string[] {
  const { program, errors } = parseSync(file, source);
  expect(errors, path.relative(root, file)).toEqual([]);

  const specifiers: string[] = [];
  for (const node of program.body) {
    if (node.type === 'ImportDeclaration' && node.importKind !== 'type') {
      const hasRuntimeImport = node.specifiers.length === 0 || node.specifiers.some(
        specifier => specifier.type !== 'ImportSpecifier' || specifier.importKind !== 'type',
      );
      if (hasRuntimeImport) specifiers.push(node.source.value);
    } else if (node.type === 'ExportAllDeclaration' && node.exportKind !== 'type') {
      specifiers.push(node.source.value);
    } else if (node.type === 'ExportNamedDeclaration' && node.source && node.exportKind !== 'type') {
      if (node.specifiers.length === 0 || node.specifiers.some(specifier => specifier.exportKind !== 'type')) {
        specifiers.push(node.source.value);
      }
    }
  }
  return specifiers;
}

beforeAll(() => {
  const files = fs.readdirSync(src, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts'))
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort();
  const sourceFiles = new Set(files);
  for (const file of files) {
    const dependencies = new Set<string>();
    for (const specifier of staticSpecifiers(file, fs.readFileSync(file, 'utf8'))) {
      const base = specifier.startsWith('.') ? path.resolve(path.dirname(file), specifier)
        : specifier.startsWith('/src/') ? path.join(root, specifier.slice(1)) : undefined;
      if (!base) continue;
      const dependency = [base, base.replace(/\.js$/, '.ts'), base + '.ts', path.join(base, 'index.ts')]
        .find(candidate => sourceFiles.has(candidate));
      if (dependency) dependencies.add(dependency);
    }
    graph.set(file, [...dependencies]);
  }
});

test('runtime imports and re-exports are acyclic', () => {
  const visited = new Set<string>();
  const active = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[] = [];

  function visit(file: string) {
    visited.add(file);
    active.set(file, stack.length);
    stack.push(file);
    for (const dependency of graph.get(file) ?? []) {
      const start = active.get(dependency);
      if (start !== undefined) {
        cycles.push([...stack.slice(start), dependency].map(file => path.relative(root, file)).join(' → '));
      } else if (!visited.has(dependency)) {
        visit(dependency);
      }
    }
    stack.pop();
    active.delete(file);
  }

  for (const file of graph.keys()) if (!visited.has(file)) visit(file);
  expect(cycles).toEqual([]);
});

function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [...(graph.get(entry) ?? [])];
  while (queue.length > 0) {
    const next = queue.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    for (const dep of graph.get(next) ?? []) queue.push(dep);
  }
  return seen;
}

test('the showroom has no transitive static dependency on Game', () => {
  expect(reachable(path.join(src, 'car/showroom.ts')).has(path.join(src, 'game/Game.ts'))).toBe(false);
});

test('Game does not statically bundle dev tools, route overlay, or Shinkai showcase', () => {
  const fromGame = reachable(path.join(src, 'game/Game.ts'));
  expect(fromGame.has(path.join(src, 'debug/devTools.ts'))).toBe(false);
  expect(fromGame.has(path.join(src, 'debug/routeOverlay.ts'))).toBe(false);
  expect(fromGame.has(path.join(src, 'render/shinkaiShowcase.ts'))).toBe(false);
});

test('cityPlan does not directly import Shinkai district pass modules', () => {
  const direct = graph.get(path.join(src, 'render/cityPlan.ts')) ?? [];
  expect(direct.some(dep => path.relative(src, dep).startsWith('render/districtPasses/'))).toBe(false);
});

test('racer identity stays Node-safe without DOM or racerBadge imports', () => {
  expect(fs.readFileSync(path.join(src, 'game/racerIdentity.ts'), 'utf8')).not.toMatch(/\bHTMLElement\b/);
  expect(reachable(path.join(src, 'game/racerIdentity.ts')).has(path.join(src, 'ui/racerBadge.ts'))).toBe(false);
});

#!/usr/bin/env node
// The web tests run on one vitest, and the web build on the rolldown its vite was released with.
//
// vitest declares vite as a peer, so pnpm makes one vitest snapshot per vite it resolves against.
// The docs site's astro brings a newer vite of its own; when the root's vitest takes that one, the
// web tests run on two vitest instances at once (snapshot state lost, errors arriving empty; #658).
// The root and apps/web share one vite through the pnpm catalog (pnpm-workspace.yaml), and apps/web
// declares rolldown, from the same catalog, so its build plugins get vite's rolldown rather than
// the newer one astro's vite brings. When vite moves, the catalog's rolldown must follow it.
//
// Fails when the lockfile has more than one vitest snapshot, or when the rolldown apps/web declares
// is not the one its vite depends on. Read as text, the lockfile's own layout (v9): no YAML parser
// at the root.
//
// Usage: node scripts/check-one-vitest.mjs   (part of `pnpm lint`)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const unquote = (s) => s.trim().replace(/^'(.*)'$/, '$1');

/** The lines of a top-level section (`importers:`, `snapshots:`), up to the next one. */
function section(lines, name) {
  const start = lines.indexOf(`${name}:`);
  if (start === -1) return [];
  const end = lines.findIndex((l, i) => i > start && /^\S/.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

/** Entries `indent` deep, keyed by name (quotes removed), each with the lines below it. */
function entries(lines, indent) {
  const out = new Map();
  const pad = ' '.repeat(indent);
  let current = null;
  for (const line of lines) {
    if (line.trim() === '') continue;
    if (line.startsWith(pad) && line[indent] !== ' ' && line.endsWith(':')) {
      current = [];
      out.set(unquote(line.slice(indent, -1)), current);
    } else if (current && line.startsWith(`${pad} `)) {
      current.push(line);
    } else {
      current = null;
    }
  }
  return out;
}

/** `name: value` pairs `indent` deep. */
function values(lines, indent) {
  const out = new Map();
  const pad = ' '.repeat(indent);
  for (const line of lines) {
    if (!line.startsWith(pad) || line[indent] === ' ') continue;
    const m = /^(.+?):\s+(.+)$/.exec(line.slice(indent));
    if (m) out.set(unquote(m[1]), unquote(m[2]));
  }
  return out;
}

const bare = (version) => version.replace(/\(.*$/, '');

/** Every vitest snapshot key in the lockfile. */
export function vitestSnapshots(text) {
  const snapshots = entries(section(text.split(/\r?\n/), 'snapshots'), 2);
  return [...snapshots.keys()].filter((k) => k.startsWith('vitest@'));
}

/** apps/web's declared rolldown, its vite (as resolved) and the rolldown that vite depends on. */
export function webRolldown(text) {
  const lines = text.split(/\r?\n/);
  const web = entries(section(lines, 'importers'), 2).get('apps/web') ?? [];
  const deps = new Map();
  for (const [, block] of entries(web, 4)) for (const [k, v] of entries(block, 6)) deps.set(k, v);
  const version = (name) => (deps.has(name) ? values(deps.get(name), 8).get('version') : undefined);
  const declared = version('rolldown');
  const vite = version('vite');
  const snapshot = vite && entries(section(lines, 'snapshots'), 2).get(`vite@${vite}`);
  const viteDeps = snapshot ? entries(snapshot, 4).get('dependencies') : undefined;
  const viteDepends = viteDeps ? values(viteDeps, 6).get('rolldown') : undefined;
  return { declared, vite, viteDepends: viteDepends && bare(viteDepends) };
}

/** Every problem, one line each; empty when all is well. */
export function problems(text) {
  const out = [];
  const vitests = vitestSnapshots(text);
  if (vitests.length > 1) {
    out.push(
      `${vitests.length} vitest snapshots, so the web tests run on more than one vitest: ${vitests.join(', ')}. ` +
        'The root and apps/web must share one vite (the catalog in pnpm-workspace.yaml)',
    );
  }
  const { declared, vite, viteDepends } = webRolldown(text);
  if (vite === undefined) {
    out.push('apps/web declares no vite');
  } else if (declared === undefined) {
    out.push(
      'apps/web declares no rolldown: its build plugins would take whichever rolldown pnpm hoists, not its vite’s',
    );
  } else if (viteDepends === undefined) {
    out.push(`no rolldown found for apps/web's vite ${bare(vite)} in the lockfile's snapshots`);
  } else if (bare(declared) !== viteDepends) {
    out.push(
      `apps/web declares rolldown ${bare(declared)}, but its vite ${bare(vite)} depends on rolldown ${viteDepends}: ` +
        `set the catalog’s rolldown to ${viteDepends}`,
    );
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const found = problems(readFileSync(path.join(repo, 'pnpm-lock.yaml'), 'utf8'));
  if (found.length > 0) {
    console.error('vite, rolldown and vitest out of step (scripts/check-one-vitest.mjs):');
    for (const p of found) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('check-one-vitest: one vitest, and apps/web builds on its vite’s own rolldown');
}

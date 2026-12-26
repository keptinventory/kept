import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const dockerfile = read('Dockerfile').toString();

/** The versions the Dockerfile's `pattern` finds, each once. */
const versions = (pattern) => [...new Set([...dockerfile.matchAll(pattern)].map((m) => m[1]))];

// Node's and restic's own LICENSE, copied from their release tags. A new version of either brings
// a new text: download it from the tag, name it after the version, and record its SHA-256 here.
describe("the image's licence texts for Node and restic", () => {
  it.each([
    {
      name: 'node',
      shipped: /^ARG NODE_IMAGE=node:([\d.]+)-/gm,
      sha256: '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace',
    },
    {
      name: 'restic',
      shipped: /restic\/releases\/download\/v([\d.]+)\//g,
      sha256: '6f08a01a9fab5b24e139a09f15cc24a73087c7bc09e3bacf099fdf2d767bf897',
    },
  ])('$name: the text is the one of the version in the image', ({ name, shipped, sha256 }) => {
    const [version, ...others] = versions(shipped);
    expect(others).toEqual([]);
    expect(versions(new RegExp(`docker/licence-texts/${name}-([\\d.]+)-LICENSE`, 'g'))).toEqual([
      version,
    ]);
    const text = read(`docker/licence-texts/${name}-${version}-LICENSE`);
    expect(createHash('sha256').update(text).digest('hex')).toBe(sha256);
  });

  it('come from the repository: a build downloads nothing from raw.githubusercontent.com', () => {
    expect(dockerfile).not.toMatch(/^\s*https:\/\/raw\.githubusercontent\.com/m);
  });
});

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const sha256 = (path) => createHash('sha256').update(read(path)).digest('hex');
/** The Dockerfile without its comments. */
const dockerfile = read('Dockerfile').toString().replace(/^#.*$/gm, '');

// Files the image needs from elsewhere, kept here so a build doesn't download them.
describe("the image's files from other projects", () => {
  // A new restic brings its own LICENSE: download it from the release's tag, then change the
  // version and the SHA-256 here together.
  it("restic's licence is the one of the restic in the image", () => {
    const text = {
      version: '0.19.1',
      sha256: '6f08a01a9fab5b24e139a09f15cc24a73087c7bc09e3bacf099fdf2d767bf897',
    };
    const shipped = dockerfile.matchAll(/restic\/releases\/download\/v([\d.]+)\//g);
    expect([...new Set([...shipped].map((match) => match[1]))]).toEqual([text.version]);
    const path = `docker/licence-texts/restic-${text.version}-LICENSE`;
    expect(dockerfile).toContain(`COPY ${path} /usr/share/doc/restic/LICENSE`);
    expect(sha256(path)).toBe(text.sha256);
  });

  // apt trusts whatever this key signs. Fingerprint B97B 0AFC AA1A 47F0 44F2 44A0 7FCC 7D46 ACCC
  // 4CF8; https://www.postgresql.org/media/keys/ACCC4CF8.asc
  it("the key of Postgres's packages is the one that was checked", () => {
    const path = 'docker/pgdg-ACCC4CF8.asc';
    expect(dockerfile).toContain(`COPY --chmod=0644 ${path} /usr/share/keyrings/pgdg.asc`);
    expect(sha256(path)).toBe('0144068502a1eddd2a0280ede10ef607d1ec592ce819940991203941564e8e76');
  });

  it('a build downloads only restic by address, by its checksum', () => {
    expect(dockerfile).not.toContain('raw.githubusercontent.com');
    const added = [...dockerfile.matchAll(/^ADD ([\s\S]*?[^\\])$/gm)].map((match) => match[1]);
    expect(added).toHaveLength(2);
    for (const add of added) {
      expect(add).toMatch(/^--checksum=sha256:[0-9a-f]{64} /);
      expect(add).toContain('https://github.com/restic/restic/releases/download/');
    }
  });
});

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { parsePo } from './check-i18n-extract.mjs';
import { mergePo } from './po-merge.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const HEAD = 'msgid ""\nmsgstr ""\n"Language: fr\\n"\n';
const entry = (id, str, ref = 'src/a.tsx') => `\n#: ${ref}\nmsgid "${id}"\nmsgstr "${str}"\n`;
const po = (...entries) => HEAD + entries.join('');
const merged = (base, ours, theirs) => {
  const r = mergePo(base, ours, theirs);
  return { ...r, entries: parsePo(r.text), keys: r.conflicts.map((c) => c.key) };
};

describe('mergePo', () => {
  const base = po(entry('Save', 'Enregistrer'), entry('Undo', 'Annuler'));

  it('takes ours when only ours changed a translation', () => {
    const m = merged(base, po(entry('Save', 'Sauver'), entry('Undo', 'Annuler')), base);
    expect(m.conflicts).toEqual([]);
    expect(m.entries.get('Save')).toBe('Sauver');
  });

  it('takes theirs when only theirs changed a translation', () => {
    const m = merged(base, base, po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')));
    expect(m.conflicts).toEqual([]);
    expect(m.entries.get('Undo')).toBe('Défaire');
  });

  it('keeps one side change each when both changed different messages', () => {
    const m = merged(
      base,
      po(entry('Save', 'Sauver'), entry('Undo', 'Annuler')),
      po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')),
    );
    expect(m.conflicts).toEqual([]);
    expect(Object.fromEntries(m.entries)).toEqual({ Save: 'Sauver', Undo: 'Défaire' });
  });

  it('accepts the same change on both sides', () => {
    const same = po(entry('Save', 'Sauver'), entry('Undo', 'Annuler'));
    const m = merged(base, same, same.replace('src/a.tsx', 'src/z.tsx'));
    expect(m.conflicts).toEqual([]);
    expect(m.entries.get('Save')).toBe('Sauver');
  });

  it('fails on a message both sides changed differently, keeping ours in the file', () => {
    const m = merged(
      base,
      po(entry('Save', 'Sauver'), entry('Undo', 'Annuler')),
      po(entry('Save', 'Garder'), entry('Undo', 'Annuler')),
    );
    expect(m.keys).toEqual(['Save']);
    expect(m.conflicts[0].theirs.msgstr).toEqual(['Garder']);
    expect(m.entries.get('Save')).toBe('Sauver');
  });

  it('keeps the messages both sides added, each after the one it follows (the lost-translation case)', () => {
    const m = merged(
      base,
      po(entry('Save', 'Enregistrer'), entry('Share', 'Partager'), entry('Undo', 'Annuler')),
      po(entry('Save', 'Enregistrer'), entry('Sort', 'Trier'), entry('Undo', 'Annuler')),
    );
    expect(m.conflicts).toEqual([]);
    expect([...m.entries]).toEqual([
      ['Save', 'Enregistrer'],
      ['Sort', 'Trier'],
      ['Share', 'Partager'],
      ['Undo', 'Annuler'],
    ]);
  });

  it('accepts the same message added on both sides with one translation, and fails on two', () => {
    const add = (str) =>
      po(entry('Save', 'Enregistrer'), entry('New', str), entry('Undo', 'Annuler'));
    expect(merged(base, add('Nouveau'), add('Nouveau')).conflicts).toEqual([]);
    expect(merged(base, add('Nouveau'), add('Neuf')).keys).toEqual(['New']);
  });

  it('removes a message one side removed and the other left alone', () => {
    const m = merged(base, po(entry('Save', 'Enregistrer')), base);
    expect(m.conflicts).toEqual([]);
    expect([...m.entries.keys()]).toEqual(['Save']);
    expect([...merged(base, base, po(entry('Undo', 'Annuler'))).entries.keys()]).toEqual(['Undo']);
  });

  it('fails when one side removed a message the other changed', () => {
    const m = merged(
      base,
      po(entry('Save', 'Enregistrer')),
      po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')),
    );
    expect(m.keys).toEqual(['Undo']);
    expect(m.entries.get('Undo')).toBe('Défaire');
  });

  it('merges gettext plurals by every msgstr[n]', () => {
    const plural = (one, other) =>
      `${HEAD}\nmsgid "# file"\nmsgid_plural "# files"\nmsgstr[0] "${one}"\nmsgstr[1] "${other}"\n`;
    const b = plural('# fichier', '# fichiers');
    const ours = plural('# fichier', '# documents');
    const ok = mergePo(b, ours, b);
    expect(ok.conflicts).toEqual([]);
    expect(ok.text).toContain('msgstr[1] "# documents"');
    expect(ok.text).toContain('msgstr[0] "# fichier"');
    const clash = mergePo(b, ours, plural('# fichier', '# pièces'));
    expect(clash.conflicts.map((c) => c.key)).toEqual(['# file']);
  });

  it('keeps entries with the same msgid and different contexts apart', () => {
    const ctx = (c, str) => `\nmsgctxt "${c}"\nmsgid "Open"\nmsgstr "${str}"\n`;
    const b = po(ctx('door', 'Ouvrir'), ctx('state', 'Ouvert'), entry('Open', 'Ouvrir'));
    const m = merged(
      b,
      po(ctx('door', 'Ouvrir la porte'), ctx('state', 'Ouvert'), entry('Open', 'Ouvrir')),
      po(ctx('door', 'Ouvrir'), ctx('state', 'Ouverte'), entry('Open', 'Ouvrir')),
    );
    expect(m.conflicts).toEqual([]);
    expect(Object.fromEntries(m.entries)).toEqual({
      'door\u0004Open': 'Ouvrir la porte',
      'state\u0004Open': 'Ouverte',
      Open: 'Ouvrir',
    });
  });

  it('refuses a catalogue that holds the same message twice', () => {
    expect(() => mergePo(base, po(entry('Save', 'A'), entry('Save', 'B')), base)).toThrow(/twice/);
  });

  it('writes a catalogue Lingui reads back with every entry and the header', () => {
    const m = merged(base, base, base);
    expect(m.text.startsWith(HEAD)).toBe(true);
    expect(Object.fromEntries(m.entries)).toEqual({ Save: 'Enregistrer', Undo: 'Annuler' });
  });
});

// The command, and git running it as the merge driver .gitattributes names.
describe('po-merge as a command and a git merge driver', () => {
  const scratch = (() => {
    mkdirSync(join(repo, '.tmp'), { recursive: true });
    return mkdtempSync(join(repo, '.tmp/po-merge-test-'));
  })();
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  const script = join(repo, 'scripts/po-merge.mjs');
  const base = po(entry('Save', 'Enregistrer'), entry('Undo', 'Annuler'));

  it('writes the merge into OURS and exits 0, or 1 on a conflict', () => {
    const [b, o, t] = ['base.po', 'ours.po', 'theirs.po'].map((n) => join(scratch, n));
    writeFileSync(b, base);
    writeFileSync(o, po(entry('Save', 'Sauver'), entry('Undo', 'Annuler')));
    writeFileSync(t, po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')));
    const ok = spawnSync(process.execPath, [script, b, o, t], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(Object.fromEntries(parsePo(readFileSync(o, 'utf8')))).toEqual({
      Save: 'Sauver',
      Undo: 'Défaire',
    });
    writeFileSync(o, po(entry('Save', 'Sauver'), entry('Undo', 'Annuler')));
    writeFileSync(t, po(entry('Save', 'Garder'), entry('Undo', 'Annuler')));
    const clash = spawnSync(process.execPath, [script, b, o, t], { encoding: 'utf8' });
    expect(clash.status).toBe(1);
    expect(clash.stderr).toContain('"Save"');
    expect(clash.stderr).toContain('Garder');
  });

  it('merges two branches that each added a translated message, with no conflict', () => {
    const dir = join(scratch, 'repo');
    mkdirSync(dir);
    const git = (...args) => {
      const r = spawnSync(
        'git',
        ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
        { cwd: dir, encoding: 'utf8' },
      );
      return r;
    };
    git('init', '-q', '-b', 'main');
    git('config', 'merge.kept-po.driver', `node ${JSON.stringify(script)} %O %A %B`);
    writeFileSync(join(dir, '.gitattributes'), readFileSync(join(repo, '.gitattributes')));
    const file = 'apps/web/src/locales/fr/messages.po';
    mkdirSync(join(dir, 'apps/web/src/locales/fr'), { recursive: true });
    const write = (text) => writeFileSync(join(dir, file), text);
    write(base);
    git('add', '.');
    git('commit', '-qm', 'base');
    git('checkout', '-qb', 'share');
    write(po(entry('Save', 'Enregistrer'), entry('Share', 'Partager'), entry('Undo', 'Annuler')));
    git('commit', '-qam', 'share');
    git('checkout', '-q', 'main');
    write(po(entry('Save', 'Enregistrer'), entry('Sort', 'Trier'), entry('Undo', 'Annuler')));
    git('commit', '-qam', 'sort');
    const merge = git('merge', '--no-edit', 'share');
    expect(merge.status).toBe(0);
    expect(Object.fromEntries(parsePo(readFileSync(join(dir, file), 'utf8')))).toEqual({
      Save: 'Enregistrer',
      Sort: 'Trier',
      Share: 'Partager',
      Undo: 'Annuler',
    });
  });
});

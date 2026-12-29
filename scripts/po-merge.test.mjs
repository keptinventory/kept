import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

  it('keeps the changed side when the other removed the message (the extract settles it)', () => {
    const m = merged(
      base,
      po(entry('Save', 'Enregistrer')),
      po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')),
    );
    expect(m.conflicts).toEqual([]);
    expect(m.kept).toEqual(['Undo']);
    expect(m.entries.get('Undo')).toBe('Défaire');
    const mirrored = merged(
      base,
      po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')),
      po(entry('Save', 'Enregistrer')),
    );
    expect(mirrored.conflicts).toEqual([]);
    expect(mirrored.entries.get('Undo')).toBe('Défaire');
  });

  it("takes the other side's flags and translator comments, and fails when both changed them", () => {
    const flagged = (flag, comment) =>
      po(
        `\n${comment ? `# ${comment}\n` : ''}#: src/a.tsx\n${flag ? `#, ${flag}\n` : ''}msgid "Save"\nmsgstr "Enregistrer"\n`,
        entry('Undo', 'Annuler'),
      );
    const fuzzy = merged(base, base, flagged('fuzzy'));
    expect(fuzzy.conflicts).toEqual([]);
    expect(fuzzy.text).toContain('#, fuzzy\nmsgid "Save"');
    const noted = merged(base, base, flagged(null, 'Verb, on a button'));
    expect(noted.conflicts).toEqual([]);
    expect(noted.text).toContain('# Verb, on a button\n');
    expect(merged(base, flagged(null, 'A verb'), flagged(null, 'A noun')).keys).toEqual(['Save']);
  });

  it('merges the header field by field: ours where ours changed it, else theirs', () => {
    const head = (lang, team) =>
      `msgid ""\nmsgstr ""\n"Language: ${lang}\\n"\n${team ? `"Language-Team: ${team}\\n"\n` : ''}${entry('Save', 'Enregistrer')}`;
    const b = head('fr');
    const m = mergePo(b, head('fr', 'French'), head('fr-FR'));
    expect(m.text).toContain('"Language: fr-FR\\n"');
    expect(m.text).toContain('"Language-Team: French\\n"');
    expect(mergePo(b, b, head('fr', 'Weblate')).text).toContain('"Language-Team: Weblate\\n"');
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

  it('refuses a catalogue that holds the same message twice, or text that is no catalogue', () => {
    expect(() => mergePo(base, po(entry('Save', 'A'), entry('Save', 'B')), base)).toThrow(/twice/);
    expect(() => mergePo(base, base, '<<<<<<< HEAD\n=======\n>>>>>>> x\n')).toThrow(
      /not a readable catalogue/,
    );
    expect(mergePo('', base, base).conflicts).toEqual([]); // an empty base: both added the file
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

  it('runs through a symlinked path (as a linked driver path does)', () => {
    const link = join(scratch, 'po-merge-link.mjs');
    symlinkSync(script, link);
    const [b, o, t] = ['lb.po', 'lo.po', 'lt.po'].map((n) => join(scratch, n));
    writeFileSync(b, base);
    writeFileSync(o, base);
    writeFileSync(t, po(entry('Save', 'Enregistrer'), entry('Undo', 'Défaire')));
    const run = spawnSync(process.execPath, [link, b, o, t], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    expect(parsePo(readFileSync(o, 'utf8')).get('Undo')).toBe('Défaire');
    // Wrong arguments reach main() too, so the link doesn't exit 0 doing nothing.
    expect(spawnSync(process.execPath, [link], { encoding: 'utf8' }).status).toBe(2);
  });

  it('falls back to a line merge with conflict markers, exit 1, when a side holds a key twice', () => {
    const [b, o, t] = ['db.po', 'do.po', 'dt.po'].map((n) => join(scratch, n));
    writeFileSync(b, base);
    writeFileSync(o, po(entry('Save', 'A'), entry('Save', 'B'), entry('Undo', 'Annuler')));
    writeFileSync(t, po(entry('Save', 'C'), entry('Undo', 'Annuler')));
    const run = spawnSync(process.execPath, [script, b, o, t], { encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('twice');
    expect(readFileSync(o, 'utf8')).toMatch(/^<<<<<<< ours$/m);
  });

  it('merges two branches that each added a translated message, with no conflict', () => {
    const dir = join(scratch, 'repo');
    mkdirSync(dir);
    const git = (...args) => {
      const r = spawnSync(
        'git',
        [
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.invalid',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...args,
        ],
        { cwd: dir, encoding: 'utf8' },
      );
      expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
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
    git('merge', '--no-edit', 'share');
    expect(Object.fromEntries(parsePo(readFileSync(join(dir, file), 'utf8')))).toEqual({
      Save: 'Enregistrer',
      Sort: 'Trier',
      Share: 'Partager',
      Undo: 'Annuler',
    });
  });
});

/**
 * Notes in Markdown (#613), as they render: each element the notes support, and the security
 * set: nothing a note says becomes HTML, a script, an event handler, a link to anything but
 * http, https or mailto, or an image that loads.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { Markdown } from './markdown';

async function show(text: string, locale: 'en' | 'ar' = 'en') {
  const view = await renderUI(
    <div data-testid="note">
      <Markdown text={text} />
    </div>,
    { locale },
  );
  return { ...view, note: screen.getByTestId('note') };
}

/** Everything in the note that could run or load something. */
function hostile(root: HTMLElement) {
  const handlers = [...root.querySelectorAll('*')].flatMap((el) =>
    [...el.attributes].filter((a) => a.name.toLowerCase().startsWith('on')).map((a) => a.name),
  );
  return {
    elements: root.querySelectorAll('script, style, iframe, object, embed, img, svg, form, input')
      .length,
    handlers,
    hrefs: [...root.querySelectorAll('[href], [src]')].map(
      (el) => el.getAttribute('href') ?? el.getAttribute('src'),
    ),
  };
}

describe('<Markdown> renders', () => {
  it('headings below the page’s own, by level', async () => {
    await show('# One\n## Two\n### Three');
    expect(screen.getByRole('heading', { name: 'One', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Two', level: 4 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Three', level: 5 })).toBeInTheDocument();
  });

  it('paragraphs with their line breaks', async () => {
    const { note } = await show('Serial: 1234\nWarranty: 2 years\n\nStill works');
    const paragraphs = note.querySelectorAll('p');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.querySelectorAll('br')).toHaveLength(1);
    expect(paragraphs[0]).toHaveAttribute('dir', 'auto');
  });

  it('bold, italic, struck-through text and code', async () => {
    const { note } = await show('**bold** *italic* ~~gone~~ `code`');
    expect(note.querySelector('strong')).toHaveTextContent('bold');
    expect(note.querySelector('em')).toHaveTextContent('italic');
    expect(note.querySelector('del')).toHaveTextContent('gone');
    expect(note.querySelector('code')).toHaveTextContent('code');
  });

  it('bulleted, numbered and nested lists', async () => {
    const { note } = await show('- one\n- two\n  1. inner\n\n5. five');
    const [outer, numbered] = screen
      .getAllByRole('list')
      .filter((l) => l.parentElement === note.firstElementChild);
    expect(outer?.tagName).toBe('UL');
    expect(within(outer as HTMLElement).getAllByRole('listitem')).toHaveLength(3);
    expect(outer?.querySelector('ol li')).toHaveTextContent('inner');
    expect(numbered).toHaveAttribute('start', '5');
  });

  it('a table, with its header and alignment in logical terms', async () => {
    const { note } = await show('| Bit | Size |\n|:--|--:|\n| Wood | 6 mm |');
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Bit', 'Size']);
    expect(screen.getAllByRole('cell').map((c) => c.textContent)).toEqual(['Wood', '6 mm']);
    expect(screen.getAllByRole('cell')[1]?.className).toContain('text-end');
    expectLogicalOnly(note);
  });

  it('a quote, a code block and a rule', async () => {
    const { note } = await show('> quoted\n\n```\nline 1\n  line 2\n```\n\n---');
    expect(note.querySelector('blockquote')).toHaveTextContent('quoted');
    expect(note.querySelector('pre')?.textContent).toBe('line 1\n  line 2');
    expect(note.querySelector('pre')).toHaveAttribute('dir', 'ltr');
    expect(note.querySelector('hr')).not.toBeNull();
  });

  it('web links open in a new tab, without the page knowing where from, and not followed', async () => {
    await show('[Manual](https://example.com/m.pdf) and https://example.com/b');
    const manual = screen.getByRole('link', { name: 'Manual' });
    expect(manual).toHaveAttribute('href', 'https://example.com/m.pdf');
    expect(manual).toHaveAttribute('target', '_blank');
    expect(manual).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(screen.getByRole('link', { name: 'https://example.com/b' })).toHaveAttribute(
      'href',
      'https://example.com/b',
    );
  });

  it('an email link opens the mail app, in the same tab', async () => {
    await show('[Write to Bruce](mailto:bruce@example.com)');
    const link = screen.getByRole('link', { name: 'Write to Bruce' });
    expect(link).toHaveAttribute('href', 'mailto:bruce@example.com');
    expect(link).not.toHaveAttribute('target');
  });

  it('in Arabic each block takes its own direction, with logical CSS only', async () => {
    const { note } = await show('# ملاحظات\n\n- بطارية\n- شاحن\n\nEnglish line', 'ar');
    for (const el of note.querySelectorAll('h3, p, ul')) expect(el).toHaveAttribute('dir', 'auto');
    expectLogicalOnly(note);
  });

  it('long words wrap instead of being cut', async () => {
    const { note } = await show(`${'a'.repeat(300)}`);
    expect(note.firstElementChild?.className).toContain('[overflow-wrap:anywhere]');
    expect(note.innerHTML).not.toMatch(/truncate|text-ellipsis|line-clamp/);
  });
});

describe('<Markdown> security', () => {
  it('shows a script tag as text', async () => {
    const { note } = await show('<script>alert(1)</script>');
    expect(note).toHaveTextContent('<script>alert(1)</script>');
    expect(hostile(note)).toEqual({ elements: 0, handlers: [], hrefs: [] });
  });

  it('shows event-handler attributes as text', async () => {
    const { note } = await show(
      '<img src=x onerror="alert(1)"> <a href="#" onclick="alert(1)">x</a>',
    );
    expect(note).toHaveTextContent('<img src=x onerror="alert(1)">');
    expect(hostile(note)).toEqual({ elements: 0, handlers: [], hrefs: [] });
  });

  it('shows a raw HTML block as text', async () => {
    const { note } = await show(
      '<div style="position:fixed" onmouseover="alert(1)">\n<iframe src="//evil.example/x"></iframe>\n</div>',
    );
    expect(note).toHaveTextContent('<iframe src="//evil.example/x"></iframe>');
    expect(hostile(note)).toEqual({ elements: 0, handlers: [], hrefs: [] });
  });

  it.each([
    '[click](javascript:alert(1))',
    '[click](JAVASCRIPT:alert(1))',
    '[click](javascript&#58;alert(1))',
    '<javascript:alert(1)>',
    '[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '[click](vbscript:msgbox(1))',
    '[click](file:///etc/passwd)',
    '[click](//evil.example)',
    '[click](/settings)',
  ])('shows %s as the text it was written as, not a link', async (src) => {
    const { note } = await show(src);
    expect(screen.queryByRole('link')).toBeNull();
    expect(note).toHaveTextContent(src);
    expect(hostile(note).hrefs).toEqual([]);
  });

  it('names where a link goes when its words do not, so a label cannot hide the address (D416)', async () => {
    const { note } = await show('[Open warranty](https://evil.example/claim?d=1)');
    expect(screen.getByRole('link', { name: 'Open warranty' })).toHaveAttribute(
      'href',
      'https://evil.example/claim?d=1',
    );
    expect(note).toHaveTextContent('Open warranty (evil.example)');
  });

  it('adds nothing when the words already say where the link goes', async () => {
    const { note } = await show(
      '[The example.com manual](https://example.com/m.pdf), https://www.example.org/b and <https://example.net/c>',
    );
    expect(note.textContent).not.toMatch(/\((www\.)?example\.(com|org|net)\)/);
  });

  it.each([
    ['[mybank.com/login](https://mybank.co/login)', 'mybank.co'],
    ['[support.apple.com](https://le.com/x)', 'le.com'],
    ['[evil.com.example.org](https://evil.com)', 'evil.com'],
    ['[x@evil.com](https://evil.com)', 'evil.com'],
    ['[See example.com:8443](https://example.com:8080/a)', 'example.com:8080'],
    ['[Write to xbruce@example.com](mailto:bruce@example.com)', 'bruce@example.com'],
    ['[mybank.com/evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com@evil.co](https://evil.co)', 'evil.co'],
    ['[https://mybank.com@evil.co/x](https://evil.co/x)', 'evil.co'],
    ['[mybank.com?u=evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com#evil.co](https://evil.co)', 'evil.co'],
    // The security review of #742: a piece the reader sees as part of one address.
    ['[mybank.com/\u200Bevil.co](https://evil.co)', 'evil.co'],
    ['[support.app\u200Ble.com](https://le.com/x)', 'le.com'],
    ['[\u0430mazon.com/orders](https://mazon.com/orders)', 'mazon.com'],
    ['[pay\u0440al.com](https://al.com)', 'al.com'],
    ['[evil.co\u200B.mybank.com/login](https://evil.co/login)', 'evil.co'],
    ['[mybank.com/\u202Eevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/\u2060evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/\u00ADevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/login;evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/login,evil.co](https://evil.co)', 'evil.co'],
    ["[mybank.com/a'evil.co](https://evil.co)", 'evil.co'],
    ['[mybank.com/*evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com\\\\evil.co](https://evil.co)', 'evil.co'],
    ['[en.wikipedia.org/wiki/Foo_(evil.co)](https://evil.co)', 'evil.co'],
    ['[evil.co\u2024mybank.com](https://evil.co)', 'evil.co'],
    ['[mybank.com\uFF0Fevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com\u4E00evil.co](https://evil.co)', 'evil.co'],
    ['![mybank.com/\u200Bevil.co](https://evil.co/p.png)', 'evil.co'],
    ['[请看example.com说明](https://example.com/m)', 'example.com'],
    // The second review: spaces a reader can't see, and anything shaped like a scheme.
    ['[mybank.com/\uFEFFevil.co](https://evil.co)', 'evil.co'],
    ['[support.app\uFEFFle.com](https://le.com/x)', 'le.com'],
    ['[evil.co\uFEFF.mybank.com/login](https://evil.co/login)', 'evil.co'],
    ['[mybank.com/\u200Aevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/\u2009evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/\u202Fevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com/\u205Fevil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com://evil.co](https://evil.co)', 'evil.co'],
    ['[mybank.com-login://evil.co/x](https://evil.co/x)', 'evil.co'],
  ])('names the host when the words only contain it inside another name: %s', async (src, host) => {
    const { note } = await show(src);
    expect(note.textContent).toMatch(new RegExp(`\\(${host.replace(/\./g, '\\.')}\\)$`));
  });

  it.each([
    ['[Go to Example.COM now](https://example.com/a)', 'Go to Example.COM now'],
    ['[example.com](https://www.example.com)', 'example.com'],
    ['[www.example.com](https://example.com)', 'www.example.com'],
    ['[Write to bruce@example.com](mailto:Bruce@Example.com)', 'Write to bruce@example.com'],
    ['[example.com:8443/admin](https://example.com:8443/admin)', 'example.com:8443/admin'],
    ['[(example.com)](https://example.com)', '(example.com)'],
    ['[https://example.com/m](https://example.com/m)', 'https://example.com/m'],
    ['[Manual: example.com.](https://example.com/m)', 'Manual: example.com.'],
    ['[See "example.com".](https://example.com/m)', 'See "example.com".'],
    ['[<example.com>](https://example.com/m)', '<example.com>'],
  ])('adds nothing when the words name the host on its own: %s', async (src, words) => {
    const { note } = await show(src);
    expect(note.textContent).toBe(words);
  });

  it('shows nothing after an email link with no address, which is not a link at all', async () => {
    const { note } = await show('[Email support](mailto:?to=x@evil.example)');
    expect(screen.queryByRole('link')).toBeNull();
    expect(note).toHaveTextContent('[Email support](mailto:?to=x@evil.example)');
  });

  it.each([
    '[Email support](mailto:%20?to=x@evil.example)',
    '[Email support](mailto:%E2%80%8B?to=x@evil.example)',
    '[Email support](mailto:,?to=x@evil.example)',
    '[help@mybank.com](mailto:help@mybank.com?to=x@evil.example)',
    '[help@mybank.com](mailto:help@mybank.com?cc=x@evil.example)',
    '[help@mybank.com](mailto:help@mybank.com?BCC=x@evil.example)',
    '[Two of us](mailto:a@example.com,b@evil.example)',
    '[help@mybank.com](mailto:help@myb%D0%B0nk.com)',
  ])('an email link to anything but one address in plain sight is not a link: %s', async (src) => {
    await show(src);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('keeps an email link with a subject', async () => {
    await show('[Write to Bruce](mailto:bruce@example.com?subject=Drill)');
    expect(screen.getByRole('link', { name: 'Write to Bruce' })).toBeInTheDocument();
  });

  it('names an email address that does not decode as it was written', async () => {
    const { note } = await show('[Email support](mailto:x%ZZ@evil.example)');
    expect(screen.getByRole('link', { name: 'Email support' })).toBeInTheDocument();
    expect(note).toHaveTextContent('Email support (x%ZZ@evil.example)');
  });

  it('names the address of an email link whose words hide it', async () => {
    const { note } = await show('[Write to Bruce](mailto:bruce@example.com)');
    expect(note).toHaveTextContent('Write to Bruce (bruce@example.com)');
  });

  it('names where an image link goes', async () => {
    const { note } = await show('![Serial plate](https://tracker.example/pixel.gif)');
    expect(note).toHaveTextContent('(tracker.example)');
  });

  it('never loads a remote image: its alt text links to it, opened only by a click', async () => {
    const { note } = await show('![Serial plate](https://tracker.example/pixel.gif)');
    expect(hostile(note).elements).toBe(0);
    const link = screen.getByRole('link', { name: /Serial plate/ });
    expect(link).toHaveAttribute('href', 'https://tracker.example/pixel.gif');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });

  it('shows an image with a data: address as its alt text only', async () => {
    const { note } = await show('![tiny](data:image/gif;base64,R0lGODlhAQABAAAAACw=)');
    expect(hostile(note)).toEqual({ elements: 0, handlers: [], hrefs: [] });
    expect(note).toHaveTextContent('tiny');
  });
});

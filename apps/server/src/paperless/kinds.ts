import type { PaperlessKind } from '../db/schema/paperless.js';

// What a Paperless document is, in Kept's paperwork roles (D248): its document type's name says
// so first, then its tags; a name that says nothing makes it a plain document. Paperless's types
// and tags are the person's own words, so the match is on whole words in every language Kept
// speaks, case- and accent-blind. A Vietnamese word is several syllables, so an entry can be a
// phrase ("hóa đơn"): its words in a row, never one of them alone. "Copy into Kept" attaches the
// copy in this role.

const WORDS: readonly [PaperlessKind, readonly string[]][] = [
  [
    'warranty_doc',
    [
      'warranty',
      'warranties',
      'guarantee',
      'garantie',
      'garanzia',
      'ضمان',
      'garantía',
      'garantías',
      'гарантія',
      'гарантії',
      'гарантійний',
      'bảo hành',
      '保修',
      '质保',
      'gwarancja',
      'gwarancje',
      'gwarancji',
      'gwarancyjna',
      'gwarancyjne',
      'gwarancyjny',
    ],
  ],
  [
    'manual',
    [
      'manual',
      'manuals',
      'handbuch',
      'anleitung',
      'bedienungsanleitung',
      'manuel',
      'manuale',
      'دليل',
      'manuales',
      'instructivo',
      'instructivos',
      'instrucciones',
      'інструкція',
      'інструкції',
      'посібник',
      'посібники',
      'hướng dẫn',
      '说明书',
      '使用手册',
      '用户手册',
      '操作指南',
      'instrukcja',
      'instrukcje',
      'podręcznik',
      'podręczniki',
    ],
  ],
  [
    'invoice',
    [
      'invoice',
      'invoices',
      'rechnung',
      'facture',
      'fattura',
      'فاتورة',
      'factura',
      'facturas',
      'рахунок',
      'рахунки',
      'hóa đơn',
      '发票',
      'faktura',
      'faktury',
      'rachunek',
      'rachunki',
    ],
  ],
  [
    'receipt',
    [
      'receipt',
      'receipts',
      'quittung',
      'kassenbon',
      'beleg',
      'reçu',
      'ticket',
      'ricevuta',
      'scontrino',
      'إيصال',
      'recibo',
      'recibos',
      'comprobante',
      'comprobantes',
      'чек',
      'чеки',
      'квитанція',
      'квитанції',
      'biên lai',
      'phiếu thu',
      '收据',
      '小票',
      'paragon',
      'paragony',
      'pokwitowanie',
      'pokwitowania',
      'dowód zakupu',
      'dowody zakupu',
    ],
  ],
];

// Vietnamese's đ is a letter of its own to Unicode, so it needs saying.
const fold = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');

const wordsOf = (s: string) =>
  fold(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ');

const HAN = /\p{Script=Han}/u;

const FOLDED = WORDS.map(
  ([kind, words]) =>
    [kind, words.map((w) => (HAN.test(w) ? wordsOf(w) : ` ${wordsOf(w)} `))] as const,
);

/** Names that hold a kind's word and mean something else: a checklist, proof of address, a bank
 * account. They're taken out before matching. */
const NOT_KINDS = [
  'чек-лист',
  'comprobante de domicilio',
  'банківський рахунок',
  'rachunek bankowy',
  'rachunki bankowe',
].map((phrase) => ` ${wordsOf(phrase)} `);

function kindOfName(name: string | null | undefined): PaperlessKind | null {
  if (!name) return null;
  const padded = NOT_KINDS.reduce((s, phrase) => s.replaceAll(phrase, ' '), ` ${wordsOf(name)} `);
  for (const [kind, entries] of FOLDED) if (entries.some((e) => padded.includes(e))) return kind;
  return null;
}

/** The document type's name decides; failing that the first tag that names a kind. */
export function kindOf(
  typeName: string | null | undefined,
  tagNames: readonly string[],
): PaperlessKind {
  return kindOfName(typeName) ?? tagNames.map(kindOfName).find((k) => k !== null) ?? 'document';
}

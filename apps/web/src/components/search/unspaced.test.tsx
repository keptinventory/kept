/**
 * #861: Chinese, Japanese, Thai, Lao, Khmer and Burmese put no space between words, so wherever
 * the app matches a name itself (the places of a picker, ⌘K, a filter's values, the mark on what
 * matched) any part of such a name matches, as in the server's search.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { searchMatches, snippetOf } from '@/api/inventory/mock/search';
import { ownerScenario } from '@/api/mock/fixtures';
import { fuzzyScore } from '@/components/filters/fuzzy';
import { placeMatches } from '@/components/places/move-picker';
import { renderApp } from '@/test/app';
import { renderUI } from '@/test/render';
import { Marked, queryForms } from './results';

describe('a name in a script written without spaces', () => {
  it.each([
    ['主卧室衣柜', '卧室', true],
    ['主卧室衣柜', '柜', true],
    ['主卧室衣柜2', '衣柜2', true],
    ['主卧室衣柜', '室卧', false],
    ['ห้องนอนใหญ่', 'นอน', true],
    ['Bedroom wardrobe', 'ward bed', true],
    ['Bedroom wardrobe', 'robe', false],
  ])("a picker's places: %s ~ %s: %s", (name, q, hit) => {
    expect(placeMatches(name, q)).toBe(hit);
    expect(searchMatches(name, q)).toBe(hit);
  });

  it("a filter's values: the number may stand apart from the word", () => {
    expect(fuzzyScore('充电宝5000', '小米充电宝 5000')).not.toBeNull();
    expect(fuzzyScore('ชาร์จ', 'เครื่องชาร์จ')).not.toBeNull();
    expect(fuzzyScore('充电器', '小米充电宝')).toBeNull();
  });

  it.each([
    ['小米磁吸充电宝5000 7.5W', '充电宝', ['充电宝']],
    ['小米磁吸充电宝5000 7.5W', '充电宝 7.5W', ['充电宝', '7.5W']],
    ['小米磁吸充电宝5000', '小米 5000', ['小米', '5000']],
    ['小米磁吸充电宝5000', '电器', []],
    ['HDMI cable, 2 m', 'cab', ['cable,']],
    ['الكابل الطويل', 'كابل', ['الكابل']],
  ])('marks what matched: %s ~ %s', async (text, q, marked) => {
    const { container } = await renderUI(<Marked text={text} forms={queryForms(q)} />);
    expect([...container.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(marked);
    expect(container.textContent).toContain(text);
  });

  it("the demo's excerpt starts near the match, not with the document", () => {
    const text = `${'本说明书介绍产品的安装与使用方法。'.repeat(20)}请勿将设备放入水中。`;
    expect(snippetOf(text, '放入水中')).toContain('请勿将设备放入水中');
    expect(snippetOf(text, '放入水中').length).toBeLessThan(250);
  });

  it('⌘K jumps to a place by a word in the middle of its name', async () => {
    const state = ownerScenario();
    const bedroom = state.inventory.places.find((p) => p.name === 'Bedroom');
    if (!bedroom) throw new Error('no Bedroom in the fixtures');
    bedroom.name = '主卧室衣柜';
    const { user } = await renderApp('/', { state });
    await user.click(await screen.findByRole('button', { name: /Search or jump to/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Search or jump to' });
    await user.type(within(dialog).getByRole('combobox'), '卧室');
    expect(await within(dialog).findByRole('option', { name: /主卧室衣柜/ })).toBeInTheDocument();
  });
});

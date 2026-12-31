import { describe, expect, it } from 'vitest';
import { languageList } from './common.js';

describe('languageList()', () => {
  it('names every language Kept ships, and passes others as their code', () => {
    expect(
      languageList(['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh', 'xx']),
    ).toBe(
      'ar (Arabic), de (German), en (English), es (Spanish), fr (French), it (Italian), pl (Polish), ru (Russian), uk (Ukrainian), vi (Vietnamese), zh (Simplified Chinese), xx (xx)',
    );
  });
});

import {
  BUILTIN_TYPES,
  estimateTextTokens,
  PROVIDER_KINDS,
  ROOM_PROMPT_TOKENS,
} from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { roomPrompt } from './room.js';

describe('roomPrompt()', () => {
  it('stays inside what the capture screen says a photo costs, the types of the account included', () => {
    const builtin = BUILTIN_TYPES.filter((t) => !t.isFieldGroup).map((t) => t.names.en);
    const own = Array.from({ length: 20 }, (_, i) => `Garden tool ${i + 1}`);
    const { system, text } = roomPrompt({ languages: ['en', 'ar'], types: [...builtin, ...own] });
    for (const kind of PROVIDER_KINDS)
      expect(estimateTextTokens(`${system}\n${text}`, kind), kind).toBeLessThanOrEqual(
        ROOM_PROMPT_TOKENS,
      );
  });
});

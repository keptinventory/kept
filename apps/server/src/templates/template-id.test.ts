import { describe, expect, it } from 'vitest';
import { templateIdOfLayout } from './template-picture.js';

describe('templateIdOfLayout', () => {
  it('reads a well-formed template id from a layout', () => {
    expect(
      templateIdOfLayout({ kind: 'grid', templateId: 'A2B8F1C0-1D2E-4F3A-8B9C-0D1E2F3A4B5C' }),
    ).toBe('a2b8f1c0-1d2e-4f3a-8b9c-0d1e2f3a4b5c');
  });

  it('ignores an imported id that only looks the right length, so a list never fails on it', () => {
    expect(templateIdOfLayout({ templateId: 'a'.repeat(36) })).toBeNull();
    expect(templateIdOfLayout({ templateId: '-'.repeat(36) })).toBeNull();
    expect(templateIdOfLayout({ templateId: 'a2b8f1c01d2e4f3a8b9c0d1e2f3a4b5c----' })).toBeNull();
  });

  it('ignores anything that is not a layout with a string id', () => {
    expect(templateIdOfLayout(null)).toBeNull();
    expect(templateIdOfLayout('x')).toBeNull();
    expect(templateIdOfLayout({ templateId: 42 })).toBeNull();
  });
});

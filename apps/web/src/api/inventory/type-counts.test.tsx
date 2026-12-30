/** How many things a type or a tag has is read again after a thing changes, moves or is trashed (#865). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useInvalidateBrowse } from '@/components/places/api';
import { useInvalidateAfterTrash } from '@/components/search/api';
import { inventoryKeys } from './queries';
import { useInvalidateThing } from './thing-api';

it.each([
  ['changes', useInvalidateThing],
  ['moves', useInvalidateBrowse],
  ['goes to the trash', useInvalidateAfterTrash],
] as const)('after a thing %s', async (_, useRefresh) => {
  const qc = new QueryClient();
  const counts = [
    inventoryKeys.types.list('account'),
    [...inventoryKeys.registry.all('tags'), 'x'],
  ];
  for (const key of counts) qc.setQueryData(key, {});
  const { result } = renderHook(() => useRefresh(), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
  await result.current();
  for (const key of counts) expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
});

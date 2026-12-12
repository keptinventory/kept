/**
 * Four messages count and show their numbers the reader's way: the thing page's "N more fields
 * are empty" takes the language's plural forms (never "1 more fields"), "Between 1 and N." shows
 * both numbers in the reader's digits (the 1 was written into the message), the mailbox's
 * security choices show their ports in the Port field's digits, and a draft waiting its turn says
 * its seconds in them too. Arabic here is the default Eastern digits.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import type { ResolvedField } from '@/api/inventory/types';
import { seedMailbox } from '@/api/mailin/mock';
import type { Mailbox } from '@/api/mailin/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 30_000 });

const T = INV_IDS.thing;
const TV_NAME = 'Samsung TV, 55″';

let fieldSort = 0;
function field(key: string): ResolvedField {
  fieldSort += 1;
  return {
    id: `f-${key}`,
    key,
    label: key,
    labelKey: null,
    kind: 'text',
    unit: null,
    options: null,
    repeatable: false,
    required: false,
    secret: false,
    sort: fieldSort,
    archivedAt: null,
    source: { typeId: 't-test', via: 'own' },
    rowVersion: 1,
  };
}

/** The owner's demo with the TV's type carrying `empty` text fields, none filled. */
function tvWithEmptyFields(empty: number): MockState {
  const state = ownerScenario();
  const tv = state.inventory.things.find((x) => x.id === T.tv) as StoredThing;
  tv.fields = [field('serial_label'), ...Array.from({ length: empty }, (_, i) => field(`f${i}`))];
  tv.custom = { serial_label: 'A1' };
  return state;
}

describe('the empty type fields line', () => {
  it('in English says "1 more field … is empty", never "1 more fields"', async () => {
    await renderApp(`/t/${T.tv}`, { state: tvWithEmptyFields(1) });
    await findHeading(TV_NAME);
    expect(
      await screen.findByText('1 more field for this type is empty. Edit to fill it in.'),
    ).toBeInTheDocument();
  });

  it('in English keeps the plural for 3', async () => {
    await renderApp(`/t/${T.tv}`, { state: tvWithEmptyFields(3) });
    await findHeading(TV_NAME);
    expect(
      await screen.findByText('3 more fields for this type are empty. Edit to fill them in.'),
    ).toBeInTheDocument();
  });

  it("in Arabic takes the language's own forms, with Eastern digits", async () => {
    await renderApp(`/t/${T.tv}`, { state: tvWithEmptyFields(1), locale: 'ar' });
    await findHeading(TV_NAME);
    expect(await screen.findByText('حقل آخر لهذا النوع فارغ. عدّل لتملأه.')).toBeInTheDocument();
  });

  it('in Arabic shows 3 as ٣ in the few form', async () => {
    await renderApp(`/t/${T.tv}`, { state: tvWithEmptyFields(3), locale: 'ar' });
    await findHeading(TV_NAME);
    expect(
      await screen.findByText('٣ حقول أخرى لهذا النوع فارغة. عدّل لتملأها.'),
    ).toBeInTheDocument();
  });
});

describe('"Between 1 and N." shows both numbers in the reader\'s digits', () => {
  it('splitting in Arabic', async () => {
    const { user } = await renderApp(`/t/${T.hdmiCable}?sheet=split`, { locale: 'ar' });
    const dialog = within(await screen.findByRole('dialog', { name: /^تقسيم/ }));
    const count = dialog.getByLabelText('كم قطعة تفصلها');
    await user.clear(count);
    await user.type(count, '٩');
    await user.click(dialog.getByRole('button', { name: 'تقسيم' }));
    expect(await dialog.findByText('بين ١ و٢.')).toBeInTheDocument();
  });

  it('splitting in English', async () => {
    const { user } = await renderApp(`/t/${T.hdmiCable}?sheet=split`);
    const dialog = within(await screen.findByRole('dialog', { name: /^Split/ }));
    const count = dialog.getByLabelText('How many to take off');
    await user.clear(count);
    await user.type(count, '9');
    await user.click(dialog.getByRole('button', { name: 'Split' }));
    expect(await dialog.findByText('Between 1 and 2.')).toBeInTheDocument();
  });

  it('splitting in Arabic with Western digits shows no Eastern 1', async () => {
    const { user } = await renderApp(`/t/${T.hdmiCable}?sheet=split`, {
      locale: 'ar',
      digits: 'western',
    });
    const dialog = within(await screen.findByRole('dialog', { name: /^تقسيم/ }));
    const count = dialog.getByLabelText('كم قطعة تفصلها');
    await user.clear(count);
    await user.type(count, '9');
    await user.click(dialog.getByRole('button', { name: 'تقسيم' }));
    expect(await dialog.findByText('بين 1 و2.')).toBeInTheDocument();
  });

  it('lending in Arabic', async () => {
    const { user } = await renderApp(`/t/${T.hdmiCable}?sheet=lend`, { locale: 'ar' });
    const dialog = within(await screen.findByRole('dialog', { name: /^أعِر/ }));
    await user.type(dialog.getByRole('combobox', { name: 'أعِر إلى' }), 'Louis K');
    const count = dialog.getByLabelText('كم عددها');
    await user.clear(count);
    await user.type(count, '٩');
    await user.click(dialog.getByRole('button', { name: 'أعِر' }));
    expect(await dialog.findByText('بين ١ و٣.')).toBeInTheDocument();
  });

  it('lending in English', async () => {
    const { user } = await renderApp(`/t/${T.hdmiCable}?sheet=lend`);
    const dialog = within(await screen.findByRole('dialog', { name: /^Lend/ }));
    await user.type(dialog.getByRole('combobox', { name: 'Lend to' }), 'Louis K');
    const count = dialog.getByLabelText('How many');
    await user.clear(count);
    await user.type(count, '9');
    await user.click(dialog.getByRole('button', { name: 'Lend' }));
    expect(await dialog.findByText('Between 1 and 3.')).toBeInTheDocument();
  });
});

describe('the mailbox settings', () => {
  const PATH = `/settings/location/${IDS.home}/email-in`;
  function withMailbox(): MockState {
    const state = ownerScenario();
    const mailbox: Mailbox = {
      id: '01926f00-0000-7000-8000-0000000ma002',
      host: 'imap.home.example',
      port: 993,
      security: 'tls',
      username: 'receipts@home.example',
      folder: 'Kept',
      allowedSenders: [],
      active: true,
      disabledReason: null,
      lastPolledAt: null,
      lastError: null,
      createdBy: { id: IDS.ibrahim, displayName: 'Ibrahim' },
    };
    seedMailbox(state, IDS.home, { password: 'x', mailbox, recent: [] });
    return state;
  }

  it('in Arabic shows the ports and the port range in Eastern digits, as the Port field does', async () => {
    const { user } = await renderApp(PATH, { state: withMailbox(), locale: 'ar' });
    const port = await screen.findByRole('textbox', { name: 'المنفذ' });
    expect(port).toHaveValue('٩٩٣');
    expect(screen.getByRole('radio', { name: 'TLS (٩٩٣)' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'STARTTLS (١٤٣)' }));
    expect(port).toHaveValue('١٤٣');
    await user.clear(port);
    await user.type(port, '٧٠٠٠٠');
    expect(await screen.findByText('بين ١ و٦٥٬٥٣٥.')).toBeInTheDocument();
  });

  it('in English shows them in Western digits', async () => {
    const { user } = await renderApp(PATH, { state: withMailbox() });
    const port = await screen.findByRole('textbox', { name: 'Port' });
    expect(screen.getByRole('radio', { name: 'TLS (993)' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'STARTTLS (143)' })).toBeInTheDocument();
    await user.clear(port);
    await user.type(port, '70000');
    expect(await screen.findByText('Between 1 and 65,535.')).toBeInTheDocument();
  });
});

describe('a draft waiting for the provider', () => {
  /** The draft's card whose line starts with `start`, once the inbox has it. */
  const waitingCard = async (start: RegExp) => {
    let found: HTMLElement | undefined;
    await waitFor(
      () => {
        found = screen.getAllByRole('article').find((a) => start.test(a.textContent ?? ''));
        expect(found).toBeDefined();
      },
      { timeout: 5000 },
    );
    return found as HTMLElement;
  };

  it('in Arabic says its seconds in Eastern digits', async () => {
    await renderApp('/inbox?f.kind=draft', { locale: 'ar' });
    await findHeading('الوارد');
    const card = await waitingCard(/بانتظار Groq، نحو/);
    expect(card.textContent).toMatch(/بانتظار Groq، نحو [٠-٩]+ ث/);
    expect(card.textContent).not.toMatch(/نحو [0-9]+ ث/);
  });

  it('in English says them in Western digits', async () => {
    await renderApp('/inbox?f.kind=draft');
    await findHeading('Inbox');
    const card = await waitingCard(/Waiting for Groq, about/);
    expect(card.textContent).toMatch(/Waiting for Groq, about [0-9]+ s/);
  });
});

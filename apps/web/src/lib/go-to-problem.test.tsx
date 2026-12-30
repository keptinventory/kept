/** Where a refused Save takes you (#866): the first field with a problem, whatever kind it is. */
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { DatePicker } from '@/components/ui/date-picker';
import { TextField } from '@/components/ui/text-field';
import { renderUI } from '@/test/render';
import { useGoToProblem } from './go-to-problem';

function Form({ wrong }: { wrong: Record<string, string> }) {
  const [problems, setProblems] = useState<Record<string, string>>({});
  const form = useGoToProblem(problems);
  const [date, setDate] = useState<string | null>(null);
  const [model, setModel] = useState('');
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        setProblems({ ...wrong });
      }}
    >
      <DatePicker
        label="Bought"
        value={date}
        onChange={setDate}
        {...(problems.date ? { errorMessage: problems.date } : {})}
      />
      <TextField
        label="Model"
        value={model}
        onChange={setModel}
        {...(problems.model ? { errorMessage: problems.model, isInvalid: true } : {})}
      />
      <button type="submit">Save</button>
    </form>
  );
}

it.each([
  ['a date', { date: 'This needs a value.' }],
  ['a date before a text field', { date: 'This needs a value.', model: 'This needs a value.' }],
])('goes to %s', async (_, wrong) => {
  const { user } = await renderUI(<Form wrong={wrong} />);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getAllByRole('spinbutton')[0]).toHaveFocus();
});

it('goes there again when Save is refused again', async () => {
  const { user } = await renderUI(<Form wrong={{ model: 'This needs a value.' }} />);
  const save = screen.getByRole('button', { name: 'Save' });
  await user.click(save);
  expect(screen.getByRole('textbox', { name: 'Model' })).toHaveFocus();
  await user.click(save);
  expect(screen.getByRole('textbox', { name: 'Model' })).toHaveFocus();
});

it('stays on Save when nothing is wrong', async () => {
  const { user } = await renderUI(<Form wrong={{}} />);
  const save = screen.getByRole('button', { name: 'Save' });
  await user.click(save);
  expect(save).toHaveFocus();
});

/**
 * A note's field (#613): Write is the text area, Preview the note as it will show, rendered by
 * the same <Markdown> the page uses. The text area keeps the note's raw text; nothing is
 * converted on the way to the server, which stores what was typed. A Save that refuses the note
 * goes back to Write: `problems` is the form's, a new object for each Save.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { TextArea, TextField as TextFieldPrimitive } from 'react-aria-components';
import { Description, FieldError, inputClass, Label } from '@/components/ui/field';
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/tabs';
import { Markdown } from './markdown';

type Mode = 'write' | 'preview';

export function MarkdownField({
  id,
  label,
  value,
  onChange,
  errorMessage,
  problems,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  errorMessage?: string;
  problems?: object;
}) {
  const { t } = useLingui();
  const [mode, setMode] = useState<Mode>('write');
  const [seen, setSeen] = useState(problems);
  if (seen !== problems) {
    setSeen(problems);
    if (errorMessage) setMode('write');
  }
  return (
    <TextFieldPrimitive
      id={id}
      value={value}
      onChange={onChange}
      isInvalid={!!errorMessage}
      className="grid gap-1"
    >
      <Label>{label}</Label>
      <Tabs selectedKey={mode} onSelectionChange={(k) => setMode(k as Mode)} className="gap-2">
        <TabList aria-label={t`${label}: write or preview`}>
          <Tab id="write">
            <Trans>Write</Trans>
          </Tab>
          <Tab id="preview">
            <Trans>Preview</Trans>
          </Tab>
        </TabList>
        <TabPanel id="write">
          <TextArea dir="auto" rows={6} className={inputClass} />
        </TabPanel>
        <TabPanel id="preview">
          <div className="min-h-[9.5rem] rounded-lg border border-line bg-surface px-3 py-2.5 text-[15px] text-ink">
            {value.trim() ? (
              <Markdown text={value} />
            ) : (
              <p className="m-0 text-ink-3">
                <Trans>Nothing to preview yet.</Trans>
              </p>
            )}
          </div>
        </TabPanel>
      </Tabs>
      <Description>
        <Trans>Markdown works here: headings, lists, tables, links, bold and italic.</Trans>
      </Description>
      <FieldError>{errorMessage}</FieldError>
    </TextFieldPrimitive>
  );
}

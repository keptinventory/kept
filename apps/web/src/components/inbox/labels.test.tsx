import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderUI } from '@/test/render';
import { useFailureText } from './labels';

function Failure({ reason }: { reason: string }) {
  const failure = useFailureText();
  return <p>{failure(reason)}</p>;
}

describe('useFailureText', () => {
  it('says an answer that kept no thing (no_object, #649) could not be used', async () => {
    await renderUI(<Failure reason="no_object" />);
    expect(
      screen.getByText("Couldn't read this photo (nothing in the answer could be used)"),
    ).toBeInTheDocument();
  });

  it('in Arabic too', async () => {
    await renderUI(<Failure reason="no_object" />, { locale: 'ar' });
    expect(
      screen.getByText('تعذّرت قراءة هذه الصورة (لم يكن في الإجابة ما يمكن استخدامه)'),
    ).toBeInTheDocument();
  });
});

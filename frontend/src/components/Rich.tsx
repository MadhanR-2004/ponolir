import { Fragment } from 'react';

/** Titles written by the admin: *stars* are shown in italics, and a new line starts a new line. */
export function Rich({ text }: { text: string }) {
  return text.split('\n').map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line.split(/\*([^*]+)\*/).map((part, n) => (n % 2 ? <em key={n}>{part}</em> : part))}
    </Fragment>
  ));
}

export const plain = (text: string) => text.replaceAll('*', '').replaceAll('\n', ' ');

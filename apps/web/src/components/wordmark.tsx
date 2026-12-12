/** The brand as a text wordmark: first word large and spaced, the rest small beneath. */
export function Wordmark({ name }: { name: string }) {
  const [first, ...rest] = name.split(/\s+/);
  return (
    <>
      <b>{first.toUpperCase()}</b>
      {rest.length ? <span>{rest.join(' ').toUpperCase()}</span> : null}
    </>
  );
}

/** The brand: its logo picture, or its name as text (first word large, the rest small beneath). */
export function Wordmark({ name, logo, caps = true }: { name: string; logo?: string; caps?: boolean }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt={name} />;
  }
  const [first, ...rest] = name.split(/\s+/);
  return (
    <>
      <b>{caps ? first.toUpperCase() : first}</b>
      {rest.length ? <span>{caps ? rest.join(' ').toUpperCase() : rest.join(' ')}</span> : null}
    </>
  );
}

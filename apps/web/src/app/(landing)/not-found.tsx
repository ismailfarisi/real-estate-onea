/** A landing domain's address that doesn't exist, or a page that isn't live (yet). */
export default function LandingNotFound() {
  return (
    <main className="lp-empty">
      <h1>This page isn’t available.</h1>
      <p>It may not be live yet, or the address may be wrong.</p>
    </main>
  );
}

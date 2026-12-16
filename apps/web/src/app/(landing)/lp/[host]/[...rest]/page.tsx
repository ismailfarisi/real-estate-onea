import { notFound } from 'next/navigation';

/** A landing page is one page: any other address on its domain is "not found". */
export default function LandingMissing() {
  notFound();
}

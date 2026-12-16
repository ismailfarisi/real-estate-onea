import { notFound } from 'next/navigation';

/**
 * The site has two root layouts (the main site and landing pages), so Next has no shared 404 page.
 * Any address the main site doesn't have lands here and shows the main site's own "not found".
 */
export default function Missing() {
  notFound();
}

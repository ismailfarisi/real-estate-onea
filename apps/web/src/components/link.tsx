'use client';

import NextLink from 'next/link';
import { useI18n } from '@/lib/i18n/client';

/** A link inside the site, kept in the page's language: "/buy" goes to /ar/buy on an Arabic page. */
export default function Link({ href, ...rest }: Omit<React.ComponentProps<typeof NextLink>, 'href'> & { href: string }) {
  const i = useI18n();
  return <NextLink href={i.href(href)} {...rest} />;
}

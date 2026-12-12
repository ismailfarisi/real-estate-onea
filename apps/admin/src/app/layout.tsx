import type { Metadata } from 'next';
import { Hanken_Grotesk } from 'next/font/google';
import '@re/ui/tokens.css';
import '@re/ui/base.css';
import './admin.css';

const sans = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

export const metadata: Metadata = { title: { default: 'Brokerage admin', template: '%s · Brokerage admin' }, robots: { index: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}

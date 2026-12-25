import { Cairo, Cormorant_Garamond, Inter, Lora, Montserrat, Playfair_Display, Plus_Jakarta_Sans, Tajawal } from 'next/font/google';
import '@re/ui/tokens.css';
import '@re/ui/theme-onea.css';
import '@re/ui/base.css';
import '../(site)/site.css';
import './landing.css';

// Every font a page can pick. preload is off, so a visitor downloads only the one their page uses.
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['300', '400', '600', '700'], variable: '--lp-font-jakarta', display: 'swap', preload: false });
const inter = Inter({ subsets: ['latin'], variable: '--lp-font-inter', display: 'swap', preload: false });
const montserrat = Montserrat({ subsets: ['latin'], variable: '--lp-font-montserrat', display: 'swap', preload: false });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--lp-font-playfair', display: 'swap', preload: false });
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--lp-font-cormorant', display: 'swap', preload: false });
const lora = Lora({ subsets: ['latin'], variable: '--lp-font-lora', display: 'swap', preload: false });
const tajawal = Tajawal({ subsets: ['arabic', 'latin'], weight: ['400', '500', '700'], variable: '--lp-font-tajawal', display: 'swap', preload: false });
const cairo = Cairo({ subsets: ['arabic', 'latin'], variable: '--lp-font-cairo', display: 'swap', preload: false });

/** Landing pages: each in its own branding, with none of the main site's header, footer or tracking. */
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  const fonts = [jakarta, inter, montserrat, playfair, cormorant, lora, tajawal, cairo].map((f) => f.variable).join(' ');
  return (
    <html lang="en" className={fonts}>
      <body>{children}</body>
    </html>
  );
}

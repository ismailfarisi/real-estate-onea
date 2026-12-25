import type { Card } from '@/lib/api';
import { getI18n } from '@/lib/i18n/server';
import { HomeCard } from './home-card';

/** A grid of property cards, in the page's language. */
export async function Homes({ items, phone, whatsapp }: { items: Card[]; phone?: string; whatsapp?: string }) {
  const i = await getI18n();
  return (
    <div className="cards">
      {items.map((h, k) => <HomeCard key={h.id} h={h} priority={k < 3} phone={phone} whatsapp={whatsapp} i={i} />)}
    </div>
  );
}

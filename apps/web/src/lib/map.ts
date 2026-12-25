import 'server-only';
import type { Card } from './api';
import { EN, type I18n } from './i18n/core';

/**
 * Map tiles. OpenStreetMap's own tiles are fine for trying the site; for real traffic set
 * MAP_TILE_URL to a provider's address with its key (MapTiler, Stadia, Mapbox raster…) and
 * MAP_ATTRIBUTION to the credit that provider asks for.
 */
export const mapConfig = () => ({
  tileUrl: process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: process.env.MAP_ATTRIBUTION || '© OpenStreetMap contributors',
});

const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
export const shortPrice = (p: string | null, i: I18n = EN) => (p ? i.t('AED {n}', { n: short.format(Number(p)) }) : i.t('On request'));

/** A card's map pin: its own position, or the centre of its area when it has none. */
export function pinFor(c: Card, i: I18n = EN) {
  const lat = Number(c.latitude ?? c.areaLatitude);
  const lng = Number(c.longitude ?? c.areaLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!c.latitude && !c.areaLatitude)) return null;
  return { id: c.id, lat, lng, label: shortPrice(c.price, i), href: `/properties/${c.slug}`, title: c.title, image: c.images[0], sub: c.areaName ?? c.community ?? undefined };
}

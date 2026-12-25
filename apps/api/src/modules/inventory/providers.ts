import { BadRequestException } from '@nestjs/common';
import { parseCsv } from '@re/shared';
import { isPrivateAddress, realNet, type Net } from '../landing/domain-provider.js';

/**
 * One way of getting a developer's units. A provider only fetches and lays the answer out as a table;
 * reading, checking, comparing and approving are the same for all of them. To connect a data platform or
 * a developer's own system, add one here from its official documentation, with the brokerage's own key.
 * Nothing here reads web pages meant for people.
 */
export interface InventoryProvider {
  key: string;
  label: string;
  hint: string;
  fetchTable(src: { feedUrl: string; token: string | null }, net: Net): Promise<string[][]>;
}

const MAX_BYTES = 10 * 1024 * 1024;

/** Reads an https address on the public internet, following a few redirects, with limits on size and time. */
export async function download(address: string, token: string | null, net: Net, accept: string): Promise<string> {
  let url = safeUrl(address);
  const origin = url.origin;
  for (let hop = 0; hop < 4; hop++) {
    let ips: { address: string }[];
    try {
      ips = await net.lookup(url.hostname);
    } catch {
      throw new BadRequestException(`${url.hostname} can't be found`);
    }
    if (!ips.length || ips.some((a) => isPrivateAddress(a.address))) throw new BadRequestException(`${url.hostname} isn't a public address`);
    const headers: Record<string, string> = { accept };
    // The key only ever goes to the address it was given for.
    if (token && url.origin === origin) headers.authorization = `Bearer ${token}`;
    let res: Response;
    try {
      res = await net.fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000), headers });
    } catch {
      throw new BadRequestException(`${url.hostname} didn't answer in time`);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = safeUrl(new URL(res.headers.get('location')!, url).toString());
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new BadRequestException(`${url.hostname} refused the key`);
    if (!res.ok) throw new BadRequestException(`${url.hostname} answered with an error (${res.status})`);
    return readLimited(res);
  }
  throw new BadRequestException('That address redirects too many times');
}

function safeUrl(v: string): URL {
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    throw new BadRequestException('The feed needs a full https:// address');
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new BadRequestException('The feed needs a plain https:// address');
  return url;
}

async function readLimited(res: Response): Promise<string> {
  if (!res.body) return res.text();
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new BadRequestException('The feed is over 10 MB');
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString('utf8');
}

const cell = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');

/** A list of objects to a table, using their field names as the header. One level of nesting is flattened. */
export function objectsToTable(json: unknown): string[][] {
  const list = Array.isArray(json) ? json : ['units', 'data', 'items', 'results'].map((k) => (json as Record<string, unknown> | null)?.[k]).find(Array.isArray);
  if (!list) throw new BadRequestException('The feed has no list of units');
  const flat = (list as unknown[]).filter((o): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o)).map((o) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k2, v2] of Object.entries(v)) if (cell(v2) && !(k in out)) out[/^(amount|value|name)$/i.test(k2) ? k : `${k}_${k2}`] = cell(v2);
      } else out[k] = cell(v);
    }
    return out;
  });
  const keys = [...new Set(flat.flatMap((o) => Object.keys(o)))].slice(0, 60);
  return [keys, ...flat.map((o) => keys.map((k) => o[k] ?? ''))];
}

export const PROVIDERS: InventoryProvider[] = [
  {
    key: 'csv', label: 'Spreadsheet link (CSV)', hint: 'A link that gives the price list as CSV, such as a Google Sheet published as CSV.',
    fetchTable: async ({ feedUrl, token }, net) => parseCsv(await download(feedUrl, token, net, 'text/csv, text/plain;q=0.9')),
  },
  {
    key: 'json', label: 'JSON feed', hint: 'A developer’s or data provider’s feed: a list of units, each with its number, price and status. A key, if it needs one, is sent as a bearer token.',
    fetchTable: async ({ feedUrl, token }, net) => {
      const text = await download(feedUrl, token, net, 'application/json');
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new BadRequestException('The feed isn’t valid JSON');
      }
      return objectsToTable(json);
    },
  },
];

export const providerOf = (key: string) => PROVIDERS.find((p) => p.key === key);
export const net: { current: Net } = { current: realNet };

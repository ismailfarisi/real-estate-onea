import { createHash } from 'node:crypto';
import { abs } from './seo';

/**
 * What the site offers AI agents beyond its pages: a read-only listing search (/api/listings),
 * described in OpenAPI and listed in the API catalog (RFC 9727), plus an agent skill explaining how
 * to use the site.
 */
export const SEARCH_PARAMS = [
  { name: 'purpose', description: 'sale, rent or off_plan', schema: { type: 'string', enum: ['sale', 'rent', 'off_plan'], default: 'sale' } },
  { name: 'type', description: 'Property types, comma-separated: apartment, villa, townhouse, penthouse, duplex, land, office, retail, warehouse', schema: { type: 'string' } },
  { name: 'area', description: 'Area slugs, comma-separated (for example dubai-marina). The list is in /llms.txt.', schema: { type: 'string' } },
  { name: 'minBeds', description: 'Fewest bedrooms; 0 is a studio', schema: { type: 'integer', minimum: 0 } },
  { name: 'maxBeds', description: 'Most bedrooms', schema: { type: 'integer', minimum: 0 } },
  { name: 'minBaths', description: 'Fewest bathrooms', schema: { type: 'integer', minimum: 1 } },
  { name: 'minPrice', description: 'Lowest price in AED (yearly rent for rentals unless rentFrequency says otherwise)', schema: { type: 'integer', minimum: 0 } },
  { name: 'maxPrice', description: 'Highest price in AED', schema: { type: 'integer', minimum: 0 } },
  { name: 'minSize', description: 'Smallest size in square feet', schema: { type: 'integer', minimum: 0 } },
  { name: 'maxSize', description: 'Biggest size in square feet', schema: { type: 'integer', minimum: 0 } },
  { name: 'furnished', description: 'furnished, unfurnished or partly (comma-separated); not for off-plan', schema: { type: 'string' } },
  { name: 'completion', description: 'ready or off_plan (sale only)', schema: { type: 'string', enum: ['ready', 'off_plan'] } },
  { name: 'handoverBy', description: 'Latest handover year (off-plan only)', schema: { type: 'integer', minimum: 2020, maximum: 2049 } },
  { name: 'rentFrequency', description: 'yearly, monthly, weekly or daily (rent only)', schema: { type: 'string', enum: ['yearly', 'monthly', 'weekly', 'daily'] } },
  { name: 'amenity', description: 'An amenity the home must have; repeat for more', schema: { type: 'string' } },
  { name: 'q', description: 'Words to look for in the title, building or community', schema: { type: 'string', maxLength: 100 } },
  { name: 'sort', description: 'newest (default), price_asc, price_desc or size_desc', schema: { type: 'string', enum: ['newest', 'price_asc', 'price_desc', 'size_desc'] } },
  { name: 'page', description: 'Page number, from 1', schema: { type: 'integer', minimum: 1, maximum: 500, default: 1 } },
  { name: 'pageSize', description: 'Homes per page, up to 24', schema: { type: 'integer', minimum: 1, maximum: 24, default: 12 } },
] as const;

export function openApi(siteName: string) {
  const listing = {
    type: 'object',
    properties: {
      reference: { type: 'string' }, title: { type: 'string' }, url: { type: 'string', format: 'uri' }, markdownUrl: { type: 'string', format: 'uri' },
      purpose: { type: 'string', enum: ['sale', 'rent', 'off_plan'] }, propertyType: { type: 'string' },
      price: { type: ['number', 'null'], description: 'AED' }, rentFrequency: { type: ['string', 'null'] },
      bedrooms: { type: ['integer', 'null'], description: '0 is a studio' }, bathrooms: { type: ['integer', 'null'] }, sizeSqft: { type: ['number', 'null'] },
      area: { type: ['string', 'null'] }, community: { type: ['string', 'null'] }, building: { type: ['string', 'null'] },
      latitude: { type: ['number', 'null'] }, longitude: { type: ['number', 'null'] }, image: { type: ['string', 'null'], format: 'uri' },
    },
  };
  return {
    openapi: '3.1.0',
    info: { title: `${siteName} listing search`, version: '1.0.0', description: 'Read-only search of the homes listed on this website. No sign-in. To enquire about a home, use the form on its page.' },
    servers: [{ url: abs('/') }],
    paths: {
      '/api/listings': {
        get: {
          operationId: 'searchListings',
          summary: 'Search homes for sale, for rent and off-plan',
          parameters: SEARCH_PARAMS.map((p) => ({ in: 'query', ...p })),
          responses: {
            200: {
              description: 'Homes matching the search, newest first unless sorted',
              content: { 'application/json': { schema: { type: 'object', properties: { total: { type: 'integer' }, page: { type: 'integer' }, pageSize: { type: 'integer' }, items: { type: 'array', items: listing } } } } },
            },
          },
        },
      },
    },
  };
}

export const SKILL_NAME = 'search-homes';

export function skillMd(siteName: string) {
  return `---
name: ${SKILL_NAME}
description: Find homes for sale, for rent and off-plan on ${siteName}'s website, read a listing's details, and point a person to the page where they can enquire.
---

# Search homes on ${siteName}

1. Search with \`GET ${abs('/api/listings')}\` and query values such as \`purpose=rent\`, \`area=dubai-marina\`, \`minBeds=2\`, \`maxPrice=150000\`. All values are in ${abs('/openapi.json')}. Area slugs are listed in ${abs('/llms.txt')}.
2. Read a home's full details from its \`markdownUrl\` (the page's address with ".md"), or ask for its \`url\` with \`Accept: text/markdown\`.
3. Prices are in AED. Rent is yearly unless \`rentFrequency\` says otherwise. Bedrooms 0 is a studio.
4. To enquire, book a viewing or ask for a valuation, give the person the page's \`url\`: the form is on the page, and the agent named there replies. Don't submit forms on their behalf without their say-so.
`;
}

export const sha256 = (s: string) => `sha256:${createHash('sha256').update(s, 'utf8').digest('hex')}`;

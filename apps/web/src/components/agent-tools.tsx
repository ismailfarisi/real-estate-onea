'use client';
import { useEffect } from 'react';

interface ModelContext {
  registerTool?: (tool: { name: string; description: string; inputSchema: object; annotations?: object; execute: (input: Record<string, unknown>) => Promise<unknown> }) => unknown;
}

/**
 * WebMCP: in browsers that support it, an AI assistant working in this tab can search the homes
 * directly instead of clicking through filters. Read-only; enquiries still go through the forms.
 */
export function AgentTools() {
  useEffect(() => {
    const mc = (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
    if (!mc?.registerTool) return;
    try {
      mc.registerTool({
        name: 'search_homes',
        description: 'Search homes listed on this website for sale, for rent or off-plan. Prices are in AED; bedrooms 0 is a studio.',
        inputSchema: {
          type: 'object',
          properties: {
            purpose: { type: 'string', enum: ['sale', 'rent', 'off_plan'] },
            area: { type: 'string', description: 'Area slug, for example dubai-marina' },
            type: { type: 'string', description: 'apartment, villa, townhouse, penthouse…' },
            minBeds: { type: 'integer' },
            maxPrice: { type: 'integer' },
            q: { type: 'string' },
          },
        },
        annotations: { readOnlyHint: true },
        async execute(input) {
          const u = new URLSearchParams();
          for (const [k, v] of Object.entries(input ?? {})) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
          const res = await fetch(`/api/listings?${u}`);
          return { content: [{ type: 'text', text: await res.text() }] };
        },
      });
    } catch {
      // An older or different version of the API: the site works the same without it.
    }
  }, []);
  return null;
}

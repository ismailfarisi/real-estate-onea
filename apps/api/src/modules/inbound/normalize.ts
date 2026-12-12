/**
 * Portals, ad lead forms and tools like Zapier all send leads in slightly different shapes. This reads
 * the usual ones: flat fields ({ "name": "...", "phone": "..." }), fields nested under lead / data /
 * contact / payload, and lists of question-answer pairs (Meta's field_data, TikTok and form tools:
 * [{ "name": "phone_number", "values": ["..."] }] or [{ "field_name": "...", "field_value": "..." }]).
 */
export interface InboundLead {
  name?: string;
  email?: string;
  phone?: string;
  message?: string;
  /** Our listing reference, as the portal got it from our feed. */
  listingRef?: string;
  /** The portal's or platform's own ID for this lead, to avoid creating it twice. */
  externalId?: string;
}

const FIELDS: Record<keyof InboundLead | 'firstName' | 'lastName', string[]> = {
  name: ['fullname', 'name', 'clientname', 'contactname', 'customername', 'leadname', 'yourname'],
  firstName: ['firstname', 'givenname'],
  lastName: ['lastname', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'clientemail', 'contactemail', 'workemail', 'youremail'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'mobileno', 'contactnumber', 'telephone', 'tel', 'whatsapp', 'whatsappnumber', 'cell', 'phoneno', 'clientphone', 'contactphone'],
  message: ['message', 'comments', 'comment', 'enquiry', 'inquiry', 'notes', 'note', 'question', 'details', 'requirements'],
  listingRef: ['reference', 'referencenumber', 'listingreference', 'propertyreference', 'propertyref', 'propertyrefno', 'listingref', 'refno', 'ref', 'listingreferencenumber', 'propertyreferencenumber'],
  externalId: ['leadid', 'leadgenid', 'enquiryid', 'inquiryid', 'id', 'leadguid'],
};
const NESTED = ['lead', 'data', 'payload', 'enquiry', 'inquiry', 'contact', 'customer', 'client', 'user', 'property', 'listing', 'fields', 'answers', 'form', 'formdata', 'fielddata', 'customfields', 'attributes', 'details', 'sender', 'contacts', 'buyer', 'enquirer', 'requester'];

const keyOf = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');

function text(v: unknown): string | undefined {
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'string') return v.trim() || undefined;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
}

/** Flattens a payload into normalised field name → first value. Nearer the top wins. */
function collect(node: unknown, into: Map<string, string>, depth = 0, refsOnly = false) {
  if (depth > 4 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node.slice(0, 100)) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const o = item as Record<string, unknown>;
        const label = text(o.name ?? o.field_name ?? o.fieldName ?? o.key ?? o.label ?? o.question ?? o.title ?? o.type);
        const value = text(o.values ?? o.value ?? o.field_value ?? o.fieldValue ?? o.answer);
        if (label && value !== undefined) {
          if (!into.has(keyOf(label)) && (!refsOnly || FIELDS.listingRef.includes(keyOf(label)))) into.set(keyOf(label), value);
          continue;
        }
      }
      collect(item, into, depth + 1, refsOnly);
    }
    return;
  }
  const entries = Object.entries(node as Record<string, unknown>);
  for (const [k, v] of entries) {
    const value = text(v);
    if (value !== undefined && !into.has(keyOf(k)) && (!refsOnly || FIELDS.listingRef.includes(keyOf(k)))) into.set(keyOf(k), value);
  }
  // A nested property or listing only tells us which listing it is, never who the person is.
  for (const [k, v] of entries) {
    if (!v || typeof v !== 'object') continue;
    const nk = keyOf(k);
    if (NESTED.includes(nk) || Array.isArray(v)) collect(v, into, depth + 1, refsOnly || nk === 'property' || nk === 'listing');
  }
}

export function normalizeInbound(body: unknown): InboundLead {
  const fields = new Map<string, string>();
  collect(body, fields);
  const pick = (names: string[]) => names.map((n) => fields.get(n)).find((v) => v !== undefined);
  const first = pick(FIELDS.firstName);
  const last = pick(FIELDS.lastName);
  const out: InboundLead = {
    name: pick(FIELDS.name) ?? ([first, last].filter(Boolean).join(' ') || undefined),
    email: pick(FIELDS.email)?.toLowerCase(),
    phone: pick(FIELDS.phone),
    message: pick(FIELDS.message),
    listingRef: pick(FIELDS.listingRef),
    externalId: pick(FIELDS.externalId),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as InboundLead;
}

import { LIMITS, PERMIT_PATTERN, PROPERTY_TYPES, PURPOSES } from '@re/shared';
import { Field } from '@/components/ui';
import type { Agent, Area } from '@/lib/data';
import { label } from '@/lib/format';

export interface ListingValues {
  id?: string; title?: string; description?: string | null; purpose?: string; propertyType?: string; price?: string | null; rentFrequency?: string | null;
  bedrooms?: number | null; bathrooms?: number | null; sizeSqft?: number | null; areaId?: string | null; community?: string | null; building?: string | null;
  furnished?: string | null; completionStatus?: string | null; developer?: string | null; handoverDate?: string | null; amenities?: string[]; images?: string[];
  permitNumber?: string | null; contract?: { type?: string; expiresAt?: string; ownerName?: string; exclusive?: boolean }; agentId?: string;
  portals?: { propertyFinder?: boolean; bayut?: boolean; dubizzle?: boolean }; featured?: boolean;
}

/** Fields shared by the new-listing and edit pages. Rendered inside an ActionForm. */
export function ListingFields({ v, areas, agents, showContract, pickAgent }: { v: ListingValues; areas: Area[]; agents: Agent[]; showContract: boolean; pickAgent: boolean }) {
  return (
    <>
      <Field label="Title" wide><input name="title" defaultValue={v.title} required minLength={3} maxLength={LIMITS.title} /></Field>
      <Field label="For">
        <select name="purpose" defaultValue={v.purpose ?? 'sale'}>{PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
      </Field>
      <Field label="Type">
        <select name="propertyType" defaultValue={v.propertyType ?? 'apartment'}>{PROPERTY_TYPES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
      </Field>
      <Field label="Price (AED)"><input name="price" type="number" min={1} max={LIMITS.price} step="any" defaultValue={v.price ? String(Number(v.price)) : ''} /></Field>
      <Field label="Rent paid" hint="Rentals only.">
        <select name="rentFrequency" defaultValue={v.rentFrequency ?? ''}><option value="">—</option><option value="yearly">Yearly</option><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="daily">Daily</option></select>
      </Field>
      <Field label="Bedrooms" hint="0 for a studio."><input name="bedrooms" type="number" min={0} max={LIMITS.rooms} defaultValue={v.bedrooms ?? ''} /></Field>
      <Field label="Bathrooms"><input name="bathrooms" type="number" min={0} max={LIMITS.rooms} defaultValue={v.bathrooms ?? ''} /></Field>
      <Field label="Size (sq ft)"><input name="sizeSqft" type="number" min={1} max={LIMITS.sizeSqft} defaultValue={v.sizeSqft ?? ''} /></Field>
      <Field label="Area">
        <select name="areaId" defaultValue={v.areaId ?? ''}><option value="">Pick an area</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </Field>
      <Field label="Community"><input name="community" maxLength={160} defaultValue={v.community ?? ''} /></Field>
      <Field label="Building"><input name="building" maxLength={160} defaultValue={v.building ?? ''} /></Field>
      <Field label="Furnishing">
        <select name="furnished" defaultValue={v.furnished ?? ''}><option value="">—</option><option value="furnished">Furnished</option><option value="unfurnished">Unfurnished</option><option value="partly">Partly furnished</option></select>
      </Field>
      <Field label="Completion">
        <select name="completionStatus" defaultValue={v.completionStatus ?? 'ready'}><option value="ready">Ready</option><option value="off_plan">Off-plan</option></select>
      </Field>
      <Field label="Developer"><input name="developer" maxLength={160} defaultValue={v.developer ?? ''} /></Field>
      <Field label="Handover" hint="For example 2028-Q2."><input name="handoverDate" minLength={4} maxLength={20} defaultValue={v.handoverDate ?? ''} /></Field>
      {pickAgent ? (
        <Field label="Agent">
          <select name="agentId" defaultValue={v.agentId ?? ''}><option value="">Me</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </Field>
      ) : null}
      <Field label="Description" wide><textarea name="description" rows={6} maxLength={LIMITS.description} defaultValue={v.description ?? ''} /></Field>
      <Field label="Amenities" hint="One per line or separated by commas." wide><textarea name="amenities" rows={3} defaultValue={(v.amenities ?? []).join('\n')} /></Field>
      <Field label="Photo links" hint="One link per line, first one is the cover. Photo upload comes in the next version." wide>
        <textarea name="images" rows={3} defaultValue={(v.images ?? []).join('\n')} />
      </Field>

      {showContract ? (
        <fieldset className="wide form cols">
          <legend>Contract and permit (needed before approval)</legend>
          <Field label="Advertising permit"><input name="permitNumber" pattern={PERMIT_PATTERN} title="3 to 60 letters, digits, dashes or slashes" defaultValue={v.permitNumber ?? ''} /></Field>
          <Field label="Contract type"><input name="contract.type" placeholder="Form A" maxLength={80} defaultValue={v.contract?.type ?? ''} /></Field>
          <Field label="Contract ends"><input name="contract.expiresAt" type="date" defaultValue={v.contract?.expiresAt ?? ''} /></Field>
          <Field label="Owner"><input name="contract.ownerName" maxLength={LIMITS.personName} defaultValue={v.contract?.ownerName ?? ''} /></Field>
          <label className="check"><input type="checkbox" name="contract.exclusive" defaultChecked={v.contract?.exclusive} /> Exclusive</label>
        </fieldset>
      ) : (
        <input type="hidden" name="permitNumber" defaultValue={v.permitNumber ?? ''} />
      )}

      <fieldset className="wide">
        <legend>Where to advertise once approved</legend>
        <div className="actions">
          <label className="check"><input type="checkbox" name="portals.propertyFinder" defaultChecked={v.portals?.propertyFinder ?? true} /> Property Finder</label>
          <label className="check"><input type="checkbox" name="portals.bayut" defaultChecked={v.portals?.bayut ?? true} /> Bayut</label>
          <label className="check"><input type="checkbox" name="portals.dubizzle" defaultChecked={v.portals?.dubizzle ?? false} /> Dubizzle</label>
          <label className="check"><input type="checkbox" name="featured" defaultChecked={v.featured} /> Feature on our homepage</label>
        </div>
      </fieldset>
    </>
  );
}

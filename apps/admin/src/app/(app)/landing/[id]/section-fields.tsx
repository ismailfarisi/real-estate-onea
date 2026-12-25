'use client';

import { HERO_ACTIONS, LANDING_ICONS, LANDING_LIMITS, LIMITS, PURPOSES, type LandingSection } from '@re/shared';
import { Check, Choice, DateTime, Rows, Segmented, Text, Upload, UploadMany, type Data } from './fields';

export const ACTION_LABEL: Record<string, string> = { enquiry: 'Go to the enquiry form', brochure: 'Go to the brochure form', whatsapp: 'Open WhatsApp', call: 'Call', link: 'Open a link' };
const ACTIONS = HERO_ACTIONS.map((a) => [a, ACTION_LABEL[a]] as [string, string]);
const ICON_LABEL: Record<string, string> = {
  home: 'Home', key: 'Key', chart: 'Growth', shield: 'Shield', visa: 'Passport', tax: 'Percent', sea: 'Sea', view: 'View', park: 'Tree', school: 'School', metro: 'Metro', plane: 'Plane',
  shop: 'Shopping', pool: 'Pool', gym: 'Gym', kids: 'Children', parking: 'Parking', dining: 'Dining', spa: 'Spa', star: 'Star',
};
const PURPOSE_LABEL: Record<string, string> = { sale: 'For sale', rent: 'For rent', off_plan: 'Off-plan' };

/** What the section editors can choose from: the brokerage's areas and advisors. */
export interface Options { areas: { slug: string; name: string }[]; agents: { slug: string; name: string }[] }

/** A button's label, what it does and, for a link, where it goes. */
function ButtonFields({ d, put, err, placeholder }: { d: Data; put: (k: string) => (v: unknown) => void; err: (f: string) => string | undefined; placeholder: string }) {
  return (
    <>
      <Text label="Button" value={d.buttonLabel} onChange={put('buttonLabel')} max={LANDING_LIMITS.buttonLabel} wide={false} error={err('buttonLabel')} placeholder={placeholder} />
      <Choice label="Button does" value={d.buttonAction ?? 'enquiry'} options={ACTIONS} onChange={put('buttonAction')} />
      {d.buttonAction === 'link' ? <Text label="Link" value={d.buttonLink} onChange={put('buttonLink')} max={1000} error={err('buttonLink')} placeholder="https://…" /> : null}
    </>
  );
}

/** Up to a few figures, each with what it is. */
function Figures({ items, onChange, max, add, err, at }: { items?: Data[]; onChange: (v: unknown) => void; max: number; add: string; err: (f: string) => string | undefined; at: string }) {
  return (
    <Rows items={items ?? []} onChange={(v) => onChange(v.length ? v : undefined)} blank={{ value: '', label: '' }} max={max} add={add} render={(it: Data, setIt, i) => (
      <>
        <Text label="Figure" value={it.value} onChange={(v) => setIt({ ...it, value: v })} max={LANDING_LIMITS.highlightText} wide={false} error={err(`${at}.${i}.value`)} placeholder="AED 1.2M" />
        <Text label="What it is" value={it.label} onChange={(v) => setIt({ ...it, label: v })} max={LANDING_LIMITS.highlightText} wide={false} error={err(`${at}.${i}.label`)} placeholder="Starting price" />
      </>
    )} />
  );
}

/** The fields of one section, by its type. */
export function SectionFields({ s, set, err, options }: { s: LandingSection; set: (d: Data) => void; err: (f: string) => string | undefined; options: Options }) {
  const d = s.data as Data;
  const put = (k: string) => (v: unknown) => set({ ...d, [k]: v === '' ? undefined : v });
  const L = LANDING_LIMITS;
  const heading = <Text label="Heading" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} />;
  const text = (label = 'Text') => <Text label={label} area rows={3} value={d.text} onChange={put('text')} max={L.subheading} error={err('text')} />;
  const listError = (k: string) => (err(k) ? <small className="field-error wide">{err(k)}</small> : null);
  switch (s.type) {
    case 'hero':
      return (
        <>
          <Text label="Small line above the headline" value={d.eyebrow} onChange={put('eyebrow')} max={80} error={err('eyebrow')} placeholder="New launch · Dubai Marina" />
          <Text label="Headline" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} />
          <Text label="Line under the headline" area rows={2} value={d.subheading} onChange={put('subheading')} max={L.subheading} error={err('subheading')} />
          <Segmented label="Layout" value={d.layout ?? 'full'} options={[['full', 'Photo behind'], ['form', 'With a form'], ['split', 'Photo beside']]} onChange={put('layout')} />
          <Segmented label="Height" value={d.height ?? 'tall'} options={[['medium', 'Medium'], ['tall', 'Tall']]} onChange={put('height')} />
          <Upload label="Photo" value={d.image} onChange={put('image')} error={err('image')} />
          {d.layout !== 'split' ? <Upload label="Background video (optional)" kind="video" value={d.video} onChange={put('video')} hint="An uploaded .mp4 plays silently behind the headline. YouTube links can’t play as a background: use the Video section for those." error={err('video')} /> : null}
          <h4 className="wide">Key figures</h4>
          <Figures items={d.facts} onChange={put('facts')} max={L.heroFacts} add="Add a figure" err={err} at="facts" />
          <h4 className="wide">{d.layout === 'form' ? 'Form and buttons' : 'Buttons'}</h4>
          {d.layout === 'form' ? <Text label="Form heading" value={d.formHeading} onChange={put('formHeading')} max={L.heading} error={err('formHeading')} hint="The form asks for a name, phone and email. The button label below goes on it." placeholder="Get prices and floor plans" /> : null}
          <ButtonFields d={d} put={put} err={err} placeholder="Register your interest" />
          <Text label="Second button (optional)" value={d.button2Label} onChange={put('button2Label')} max={L.buttonLabel} wide={false} error={err('button2Label')} placeholder="Download brochure" />
          {d.button2Label ? <Choice label="Second button does" value={d.button2Action ?? 'enquiry'} options={ACTIONS} onChange={put('button2Action')} /> : null}
          {d.button2Label && d.button2Action === 'link' ? <Text label="Second link" value={d.button2Link} onChange={put('button2Link')} max={1000} error={err('button2Link')} placeholder="https://…" /> : null}
        </>
      );
    case 'highlights':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ value: '', label: '' }} max={L.highlights} add="Add a highlight" render={(it: Data, setIt, i) => (
            <>
              <Text label="Figure" value={it.value} onChange={(v) => setIt({ ...it, value: v })} max={L.highlightText} wide={false} error={err(`items.${i}.value`)} placeholder="AED 1.2M" />
              <Text label="What it is" value={it.label} onChange={(v) => setIt({ ...it, label: v })} max={L.highlightText} wide={false} error={err(`items.${i}.label`)} placeholder="Starting price" />
            </>
          )} />
        </>
      );
    case 'about':
      return (
        <>
          {heading}
          <Text label="Text" area value={d.body} onChange={put('body')} max={L.body} hint="Leave an empty line between paragraphs." error={err('body')} />
          <Upload label="Photo" value={d.image} onChange={put('image')} error={err('image')} />
          <Segmented label="Photo on the" value={d.imageSide ?? 'right'} options={[['left', 'Left'], ['right', 'Right']]} onChange={put('imageSide')} />
        </>
      );
    case 'gallery':
      return (
        <>
          {heading}
          <Segmented label="Show as" value={d.layout ?? 'carousel'} options={[['carousel', 'Slideshow'], ['grid', 'Grid']]} onChange={put('layout')} />
          <Rows items={d.images ?? []} onChange={put('images')} blank={{ url: '' }} max={L.galleryImages} add="Add a photo" render={(it: Data, setIt, i) => (
            <>
              <Upload label={`Photo ${i + 1}`} value={it.url} onChange={(v) => setIt({ ...it, url: v })} error={err(`images.${i}.url`)} />
              <Text label="Caption" value={it.caption} onChange={(v) => setIt({ ...it, caption: v || undefined })} max={L.caption} error={err(`images.${i}.caption`)} />
            </>
          )} />
          <UploadMany room={L.galleryImages - (d.images ?? []).filter((x: Data) => x.url).length} onDone={(urls) => set({ ...d, images: [...(d.images ?? []).filter((x: Data) => x.url), ...urls.map((url) => ({ url }))] })} />
          {listError('images')}
        </>
      );
    case 'video':
      return (
        <>
          {heading}
          <Upload label="Video" kind="video" value={d.url} onChange={(v) => set({ ...d, url: v })} hint="A YouTube or Vimeo link, or upload an .mp4 (up to 200 MB)." error={err('url')} />
          <Text label="Text under the video" area value={d.text} onChange={put('text')} max={L.body} error={err('text')} />
        </>
      );
    case 'payment_plan': {
      const total = (d.steps ?? []).reduce((sum: number, st: Data) => sum + (Number(st.percent) || 0), 0);
      return (
        <>
          {heading}
          <Text label="Text" value={d.text} onChange={put('text')} max={L.subheading} error={err('text')} />
          <Rows items={d.steps ?? []} onChange={put('steps')} blank={{ label: '', percent: 0 }} max={12} add="Add a step" render={(it: Data, setIt, i) => (
            <>
              <Text label="Step" value={it.label} onChange={(v) => setIt({ ...it, label: v })} max={80} wide={false} error={err(`steps.${i}.label`)} />
              <Text label="%" type="number" value={it.percent} onChange={(v) => setIt({ ...it, percent: v === '' ? 0 : Number(v) })} max={6} wide={false} error={err(`steps.${i}.percent`)} />
              <Text label="When" value={it.milestone} onChange={(v) => setIt({ ...it, milestone: v || undefined })} max={120} wide={false} error={err(`steps.${i}.milestone`)} placeholder="On handover" />
            </>
          )} />
          <small className={`wide ${total === 100 ? 'muted' : 'field-error'}`}>Adds up to {total}%{total === 100 ? '' : ' (must be 100%)'}.</small>
          {listError('steps')}
        </>
      );
    }
    case 'amenities':
      return (
        <>
          {heading}
          <Segmented label="Show as" value={d.layout ?? 'list'} options={[['list', 'List'], ['icons', 'Icons']]} onChange={put('layout')} />
          <Text label="Amenities, one per line" area rows={8} value={(d.items ?? []).join('\n')} onChange={(v) => set({ ...d, items: v.split('\n') })} hint="Empty lines are left out when you save. Icons are chosen from the words, like pool or gym." max={L.amenities * (L.amenity + 1)} error={err('items')} />
        </>
      );
    case 'map':
      return (
        <>
          {heading}
          <Text label="Latitude" type="number" value={d.latitude} onChange={(v) => set({ ...d, latitude: v === '' ? undefined : Number(v) })} max={20} wide={false} error={err('latitude')} placeholder="25.0800" />
          <Text label="Longitude" type="number" value={d.longitude} onChange={(v) => set({ ...d, longitude: v === '' ? undefined : Number(v) })} max={20} wide={false} error={err('longitude')} placeholder="55.1400" />
          <Text label="Zoom (3 to 18)" type="number" value={d.zoom} onChange={(v) => set({ ...d, zoom: v === '' ? undefined : Number(v) })} max={2} wide={false} error={err('zoom')} />
          <small className="muted wide">In Google Maps, right-click the spot and click the numbers at the top to copy them.</small>
          <Text label="Address" value={d.address} onChange={put('address')} max={200} error={err('address')} />
          <Rows items={d.nearby ?? []} onChange={put('nearby')} blank={{ place: '', time: '' }} max={L.nearby} add="Add a place nearby" render={(it: Data, setIt, i) => (
            <>
              <Text label="Place" value={it.place} onChange={(v) => setIt({ ...it, place: v })} max={80} wide={false} error={err(`nearby.${i}.place`)} placeholder="Dubai Marina Mall" />
              <Text label="Distance" value={it.time} onChange={(v) => setIt({ ...it, time: v })} max={40} wide={false} error={err(`nearby.${i}.time`)} placeholder="5 min drive" />
            </>
          )} />
        </>
      );
    case 'faq':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ question: '', answer: '' }} max={L.faq} add="Add a question" render={(it: Data, setIt, i) => (
            <>
              <Text label="Question" value={it.question} onChange={(v) => setIt({ ...it, question: v })} max={L.question} error={err(`items.${i}.question`)} />
              <Text label="Answer" area rows={3} value={it.answer} onChange={(v) => setIt({ ...it, answer: v })} max={L.answer} error={err(`items.${i}.answer`)} />
            </>
          )} />
        </>
      );
    case 'enquiry':
      return (
        <>
          {heading}
          {text()}
          <Text label="Button" value={d.buttonLabel} onChange={put('buttonLabel')} max={L.buttonLabel} wide={false} error={err('buttonLabel')} placeholder="Send" />
          <Check label="Ask for a message" checked={!d.hideMessage} onChange={(v) => set({ ...d, hideMessage: v ? undefined : true })} />
          <h4 className="wide">Quick questions</h4>
          <small className="muted wide">Drop-down lists such as unit type or budget. Answering is optional, and the answers come with the lead.</small>
          <Rows<Data> items={d.questions ?? []} onChange={(v) => set({ ...d, questions: v.length ? v : undefined })} blank={{ label: '', options: [] as string[] }} max={L.questions} add="Add a question" render={(q: Data, setQ, i) => (
            <>
              <Text label="Question" value={q.label} onChange={(v) => setQ({ ...q, label: v })} max={L.option} error={err(`questions.${i}.label`)} placeholder="Budget" />
              <Text label="Choices, one per line" area rows={4} value={(q.options ?? []).join('\n')} onChange={(v) => setQ({ ...q, options: v.split('\n') })} max={L.questionOptions * (L.option + 1)} error={err(`questions.${i}.options`)} placeholder={'Under AED 1M\nAED 1M – 2M\nOver AED 2M'} />
            </>
          )} />
          <h4 className="wide">Beside the form</h4>
          <Check label="Show a Call button (uses the phone in Design)" checked={!!d.showCall} onChange={(v) => set({ ...d, showCall: v })} />
          <Check label="Show a WhatsApp button" checked={!!d.showWhatsapp} onChange={(v) => set({ ...d, showWhatsapp: v })} />
        </>
      );
    case 'testimonials':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ quote: '', name: '' }} max={L.testimonials} add="Add a testimonial" render={(it: Data, setIt, i) => (
            <>
              <Text label="What they said" area rows={3} value={it.quote} onChange={(v) => setIt({ ...it, quote: v })} max={L.quote} error={err(`items.${i}.quote`)} />
              <Text label="Name" value={it.name} onChange={(v) => setIt({ ...it, name: v })} max={LIMITS.personName} wide={false} error={err(`items.${i}.name`)} placeholder="Aisha K." />
              <Text label="Who they are" value={it.detail} onChange={(v) => setIt({ ...it, detail: v || undefined })} max={80} wide={false} error={err(`items.${i}.detail`)} placeholder="Owner, Tower A" />
              <Upload label="Photo (optional)" value={it.photo} onChange={(v) => setIt({ ...it, photo: v || undefined })} error={err(`items.${i}.photo`)} />
            </>
          )} />
          {listError('items')}
        </>
      );
    case 'cta':
      return (
        <>
          <Text label="Heading" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} />
          {text()}
          <ButtonFields d={d} put={put} err={err} placeholder="Book a viewing" />
        </>
      );
    case 'floor_plans':
      return (
        <>
          {heading}
          {text()}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ name: '' }} max={L.floorPlans} add="Add a floor plan" render={(it: Data, setIt, i) => (
            <>
              <Text label="Name" value={it.name} onChange={(v) => setIt({ ...it, name: v })} max={80} wide={false} error={err(`items.${i}.name`)} placeholder="2 Bedroom" />
              <Text label="Size" value={it.size} onChange={(v) => setIt({ ...it, size: v || undefined })} max={40} wide={false} error={err(`items.${i}.size`)} placeholder="1,250 sq ft" />
              <Text label="Price" value={it.price} onChange={(v) => setIt({ ...it, price: v || undefined })} max={60} wide={false} error={err(`items.${i}.price`)} placeholder="From AED 2.1M" />
              <Upload label="Plan" value={it.image} onChange={(v) => setIt({ ...it, image: v || undefined })} error={err(`items.${i}.image`)} />
              <Text label="Details" value={it.details} onChange={(v) => setIt({ ...it, details: v || undefined })} max={L.caption} error={err(`items.${i}.details`)} placeholder="Sea view, balcony" />
            </>
          )} />
          {listError('items')}
        </>
      );
    case 'listings':
      return (
        <>
          {heading}
          <Choice label="Listings" value={d.purpose ?? ''} options={[['', 'Any'], ...PURPOSES.map((p) => [p, PURPOSE_LABEL[p] ?? p] as [string, string])]} onChange={put('purpose')} />
          <Choice label="Area" value={d.areaSlug ?? ''} options={[['', 'Any area'], ...options.areas.map((a) => [a.slug, a.name] as [string, string])]} onChange={put('areaSlug')} />
          <Text label={`How many (${L.listingsMin} to ${L.listingsMax})`} type="number" value={d.limit ?? 6} onChange={(v) => set({ ...d, limit: v === '' ? undefined : Number(v) })} max={2} wide={false} error={err('limit')} />
          <small className="muted wide">The newest live listings that match. They open on your main website. With none to show, visitors don’t see the section.</small>
        </>
      );
    case 'brochure':
      return (
        <>
          {heading}
          {text()}
          <Upload label="Brochure (PDF)" kind="document" value={d.file} onChange={(v) => set({ ...d, file: v })} hint="Visitors get it after they leave their details; each download is a lead." error={err('file')} />
          <Upload label="Cover image" value={d.image} onChange={put('image')} error={err('image')} />
          <Text label="Button" value={d.buttonLabel} onChange={put('buttonLabel')} max={L.buttonLabel} wide={false} error={err('buttonLabel')} placeholder="Download the brochure" />
        </>
      );
    case 'countdown':
      return (
        <>
          {heading}
          {text()}
          <DateTime label="Counts down to" value={d.endsAt} onChange={(v) => set({ ...d, endsAt: v })} hint="In your computer’s time zone." error={err('endsAt')} />
          <Text label="Shown when it ends" value={d.endedText} onChange={put('endedText')} max={L.subheading} wide={false} error={err('endedText')} placeholder="This offer has ended." />
        </>
      );
    case 'text':
      return (
        <>
          {heading}
          <Text label="Text" area rows={8} value={d.body} onChange={(v) => set({ ...d, body: v })} max={L.body} hint="Leave an empty line between paragraphs. Lines starting with “- ” become a list." error={err('body')} />
        </>
      );
    case 'logos':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ image: '', name: '' }} max={L.logos} add="Add a logo" render={(it: Data, setIt, i) => (
            <>
              <Upload label="Logo" value={it.image} onChange={(v) => setIt({ ...it, image: v })} error={err(`items.${i}.image`)} />
              <Text label="Name" value={it.name} onChange={(v) => setIt({ ...it, name: v })} max={80} wide={false} error={err(`items.${i}.name`)} placeholder="Emaar" />
              <Text label="Link (optional)" value={it.link} onChange={(v) => setIt({ ...it, link: v || undefined })} max={1000} wide={false} error={err(`items.${i}.link`)} placeholder="https://…" />
            </>
          )} />
          {listError('items')}
        </>
      );
    case 'team': {
      const chosen: string[] = d.agents ?? [];
      const toggle = (slug: string, on: boolean) => set({ ...d, agents: on ? [...chosen, slug] : chosen.filter((x) => x !== slug) });
      return (
        <>
          {heading}
          {text()}
          <div className="field wide">
            <span>Advisors, in the order you tick them</span>
            <div className="lp-agents">
              {options.agents.map((a) => (
                <label key={a.slug} className="check">
                  <input type="checkbox" checked={chosen.includes(a.slug)} disabled={!chosen.includes(a.slug) && chosen.length >= L.team} onChange={(e) => toggle(a.slug, e.target.checked)} />
                  {a.name}{chosen.includes(a.slug) ? <span className="chip">{chosen.indexOf(a.slug) + 1}</span> : null}
                </label>
              ))}
            </div>
            {options.agents.length ? null : <small>No advisors are on the website yet.</small>}
            {err('agents') ? <small className="field-error">{err('agents')}</small> : null}
          </div>
        </>
      );
    }
    case 'units':
      return (
        <>
          {heading}
          {text()}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ name: '' }} max={L.units} add="Add a type" render={(it: Data, setIt, i) => (
            <>
              <Text label="Type" value={it.name} onChange={(v) => setIt({ ...it, name: v })} max={80} wide={false} error={err(`items.${i}.name`)} placeholder="2 Bedroom" />
              <Text label="Size" value={it.size} onChange={(v) => setIt({ ...it, size: v || undefined })} max={60} wide={false} error={err(`items.${i}.size`)} placeholder="1,100 – 1,300 sq ft" />
              <Text label="Starting price" value={it.price} onChange={(v) => setIt({ ...it, price: v || undefined })} max={60} wide={false} error={err(`items.${i}.price`)} placeholder="AED 1.9M" />
              <Text label="Note (optional)" value={it.note} onChange={(v) => setIt({ ...it, note: v || undefined })} max={60} wide={false} error={err(`items.${i}.note`)} placeholder="Last 3 units" />
            </>
          )} />
          {listError('items')}
          <Text label="Button on each row" value={d.buttonLabel} onChange={put('buttonLabel')} max={L.buttonLabel} wide={false} error={err('buttonLabel')} placeholder="Check availability" />
        </>
      );
    case 'features':
      return (
        <>
          {heading}
          {text()}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ title: '' }} max={L.features} add="Add a card" render={(it: Data, setIt, i) => (
            <>
              <Text label="Title" value={it.title} onChange={(v) => setIt({ ...it, title: v })} max={80} wide={false} error={err(`items.${i}.title`)} placeholder="Golden Visa" />
              <Choice label="Icon" value={it.icon ?? ''} options={[['', 'None'], ...LANDING_ICONS.map((x) => [x, ICON_LABEL[x]] as [string, string])]} onChange={(v) => setIt({ ...it, icon: v || undefined })} />
              <Text label="Text" area rows={2} value={it.text} onChange={(v) => setIt({ ...it, text: v || undefined })} max={L.featureText} error={err(`items.${i}.text`)} />
              <Upload label="Photo (instead of the icon)" value={it.image} onChange={(v) => setIt({ ...it, image: v || undefined })} error={err(`items.${i}.image`)} />
            </>
          )} />
          {listError('items')}
        </>
      );
    case 'developer':
      return (
        <>
          <Text label="Small line above the name" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} placeholder="The developer" />
          <Text label="Developer" value={d.name} onChange={(v) => set({ ...d, name: v })} max={160} error={err('name')} />
          <Text label="Text" area value={d.body} onChange={put('body')} max={L.body} hint="Leave an empty line between paragraphs." error={err('body')} />
          <Upload label="Logo" value={d.logo} onChange={put('logo')} error={err('logo')} />
          <Upload label="Photo" value={d.image} onChange={put('image')} error={err('image')} />
          <Figures items={d.stats} onChange={put('stats')} max={L.stats} add="Add a figure" err={err} at="stats" />
        </>
      );
  }
}

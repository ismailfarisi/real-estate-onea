/**
 * Starting wording for the privacy notice and the website terms, used until the brokerage publishes its
 * own as Website content pages with the slugs "privacy" and "terms". The [Placeholder] paragraphs show
 * in dashed boxes: details only the brokerage can give (its licensed name, licence numbers, a contact for
 * privacy requests). Plain text with ## headings, the same format editors use.
 */
export interface LegalContact {
  /** The name on the website. */
  name: string;
  email?: string; phone?: string; address?: string; reraOrn?: string;
  /** The licensed company behind it, for the legal pages. */
  legalName?: string; tradeLicence?: string; registeredAddress?: string;
  /** Who answers privacy requests; the main email when it's empty. */
  privacyEmail?: string;
  /** How long an enquiry with no deal is kept, e.g. "two years". */
  retention?: string;
}
type Contact = LegalContact;

/** The legal pages' details from the brokerage's website profile. */
export function legalContact(name: string, p: Record<string, string>): LegalContact {
  const v = (k: string) => p[k]?.trim() || undefined;
  return {
    name, email: v('email'), phone: v('phone'), address: v('address'), reraOrn: v('reraOrn'),
    legalName: v('legalName'), tradeLicence: v('tradeLicence'), registeredAddress: v('registeredAddress'), privacyEmail: v('privacyEmail'), retention: v('retention'),
  };
}

/** "Example Homes Real Estate LLC, trade licence 123456, registered at …", or a marked placeholder until it's filled in. */
const company = (c: Contact, extra = '') =>
  c.legalName && c.tradeLicence
    ? `${c.name} is a trading name of ${c.legalName}, trade licence ${c.tradeLicence}${c.registeredAddress ? `, registered at ${c.registeredAddress}` : ''}.${extra && c.privacyEmail ? ` ${extra} ${c.privacyEmail}.` : ''}`
    : null;

const reach = (c: Contact) => [c.email ? `email ${c.email}` : '', c.phone ? `call ${c.phone}` : '', c.address ? `write to us at ${c.address}` : ''].filter(Boolean).join(', ') || 'use the contact page';

export function defaultPrivacy(c: Contact, assistant = false, voice = false) {
  return `This notice explains what ${c.name} collects through this website, why, and the choices you have. It follows the UAE's Personal Data Protection Law (Federal Decree-Law No. 45 of 2021).

${company(c, 'For anything about privacy, write to') ?? "[Placeholder] The company's full licensed name, trade licence number and registered address, and who to contact about privacy."}

## What we collect
When you send an enquiry, ask for a valuation, download a brochure or book a viewing, we keep what you type: your name, phone or WhatsApp number, email and message, and the property or area you asked about.
${assistant ? "If you use the chat, we keep the conversation and what you tell us you're looking for. An automated assistant writes the replies, using an AI service that receives your messages in order to answer them. Our staff can read the chat and join it, and you can ask for a person or ask us to stop at any time.\n" : ''}${voice ? "If you call the assistant from this website, speech services working for us turn your voice into text and the replies into speech. We keep the written conversation, not the sound.\n" : ''}We also keep basic technical records (the page you came from, the time, your browser) to keep the site working and safe from abuse.
With your permission only, advertising and analytics tools from Meta, TikTok, Google and Snap measure which adverts bring visitors. You choose this in the cookie banner, and you can change your mind at any time with Cookie settings at the bottom of every page.

## Why we use it
To answer you, arrange viewings and valuations, and follow up on the property you asked about.
To pass your enquiry to the advisor who handles that home or area. Your details stay inside ${c.name}.
To meet our legal duties as a licensed real estate brokerage, including anti-money-laundering checks if a deal goes ahead.

## Who sees it
Our advisors and the staff who manage enquiries. Service providers who run our systems on our behalf (hosting, email) under contract.
We don't sell your details. If you allowed advertising cookies, the ad platforms above receive an encoded (hashed) form of your contact details to measure adverts.

## How long we keep it
${c.retention ? `Enquiries that don't lead to a deal are deleted after ${c.retention}.` : "[Placeholder] How long enquiries that don't lead to a deal are kept before they are deleted (two years is common)."} Records of completed deals are kept as long as the law requires.

## Your choices
You can ask to see the details we hold about you, correct them, or have them deleted, and you can tell us to stop contacting you. To do any of these, ${reach({ ...c, email: c.privacyEmail ?? c.email })}. We reply within 30 days.

## Changes
We will update this page if the way we use your details changes.`;
}

export function defaultTerms(c: Contact) {
  return `These terms cover your use of this website, run by ${c.name}${c.reraOrn ? ` (RERA ORN ${c.reraOrn})` : ''}. By using the site you accept them.

${company(c) ?? "[Placeholder] The company's full licensed name, trade licence number and registered address."}

## Property information
Listings, prices, sizes, payment plans and photos come from owners and developers and are shown in good faith. They can change or be withdrawn at any time and are not an offer. Check every detail with your advisor before you rely on it.
Mortgage, yield and price comparisons on this site are estimates to help you plan, not financial advice.

## Your enquiries
When you send us a form, you confirm the details are yours and accurate. How we use them is in our privacy notice.

## Using the site
Please don't copy listings or photos in bulk, try to break into the site or its systems, or use it to send spam. We may block anyone who does.
Brand names, photos and text on this site belong to ${c.name} or to the owners who gave us permission to use them.

## Links
Links to other websites are for your convenience. We are not responsible for their content.

## Liability
We work to keep the site accurate and available, but we can't promise it will always be either. To the extent the law allows, we are not liable for losses caused by relying on the site's information without checking it with us.

## Law
These terms are governed by the laws of the Emirate of Dubai and the UAE, and the Dubai courts decide any dispute.

## Contact
Questions about these terms: ${reach(c)}.`;
}

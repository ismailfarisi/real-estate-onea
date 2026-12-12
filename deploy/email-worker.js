/**
 * Cloudflare Email Worker: passes portal lead emails (Property Finder, Bayut, Dubizzle) to the CRM.
 *
 * 1. In Cloudflare, add the brokerage's mail domain to Email Routing and create an address such as
 *    leads@yourbrokerage.ae. Route it to this worker ("Send to a Worker").
 * 2. Set two worker variables: CRM_URL = https://api.yourbrokerage.ae/inbound/<brokerage-code>/email
 *    and CRM_KEY = the inbound key from Settings → Lead sources (as a secret).
 * 3. In each portal, add leads@yourbrokerage.ae as a lead notification email (or forward the agents'
 *    portal emails there). Optional: FORWARD_TO = an inbox that should still get a copy.
 *
 * Emails that aren't portal leads are acknowledged by the CRM and dropped.
 */
export default {
  async email(message, env) {
    const raw = await new Response(message.raw).text();
    const { text, html } = splitMime(raw);
    const res = await fetch(env.CRM_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.CRM_KEY },
      body: JSON.stringify({
        from: message.from,
        subject: message.headers.get('subject') ?? '',
        messageId: message.headers.get('message-id') ?? '',
        text,
        html,
      }),
    });
    // A failure makes the sender retry later instead of losing the lead.
    if (res.status >= 500) message.setReject(`CRM unavailable (${res.status})`);
    if (env.FORWARD_TO) await message.forward(env.FORWARD_TO);
  },
};

/** The plain text and HTML parts of a MIME message (quoted-printable and base64 decoded). */
function splitMime(raw) {
  const parts = { text: '', html: '' };
  const walk = (chunk) => {
    const [head, ...rest] = chunk.split(/\r?\n\r?\n/);
    const body = rest.join('\n\n');
    const type = /content-type:\s*([^;\s]+)/i.exec(head)?.[1]?.toLowerCase() ?? 'text/plain';
    const boundary = /boundary="?([^";\r\n]+)"?/i.exec(head)?.[1];
    if (type.startsWith('multipart/') && boundary) {
      for (const p of body.split(`--${boundary}`).slice(1)) if (!p.startsWith('--')) walk(p.replace(/^\r?\n/, ''));
      return;
    }
    const enc = /content-transfer-encoding:\s*([^\s;]+)/i.exec(head)?.[1]?.toLowerCase();
    const charset = /charset="?([^";\s]+)"?/i.exec(head)?.[1] ?? 'utf-8';
    let bytes;
    if (enc === 'base64') bytes = Uint8Array.from(atob(body.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    else if (enc === 'quoted-printable') {
      const s = body.replace(/=\r?\n/g, '');
      const out = [];
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
        else out.push(...new TextEncoder().encode(s[i]));
      }
      bytes = Uint8Array.from(out);
    } else bytes = new TextEncoder().encode(body);
    let decoded;
    try { decoded = new TextDecoder(charset).decode(bytes); } catch { decoded = new TextDecoder().decode(bytes); }
    if (type === 'text/plain' && !parts.text) parts.text = decoded.slice(0, 200000);
    if (type === 'text/html' && !parts.html) parts.html = decoded.slice(0, 400000);
  };
  walk(raw);
  return parts;
}

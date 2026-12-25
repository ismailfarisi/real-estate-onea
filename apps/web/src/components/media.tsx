import { videoEmbed } from '@/lib/format';
import { EN, type I18n } from '@/lib/i18n/core';

export function Video({ url, title, i = EN }: { url: string | null | undefined; title: string; i?: I18n }) {
  const v = videoEmbed(url);
  if (!v) return null;
  return (
    <div className="video">
      {v.kind === 'file' ? (
        <video src={v.src} controls preload="metadata" playsInline aria-label={i.t('{title}: video', { title })} />
      ) : (
        <iframe src={v.src} title={i.t('{title}: video', { title })} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
      )}
    </div>
  );
}

/** Floor plans: pictures shown small (open full size), PDFs as a download tile. */
export function FloorPlans({ plans, i = EN }: { plans: string[]; i?: I18n }) {
  if (!plans.length) return null;
  return (
    <div className="plans">
      {plans.map((src, k) => (
        <a key={src + k} href={src} target="_blank" rel="noopener">
          {/\.pdf($|\?)/i.test(src) ? <span className="doc">PDF</span> : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={i.t('Floor plan {n}', { n: k + 1 })} loading="lazy" />
          )}
          <span>{plans.length > 1 ? i.t('Floor plan {n}', { n: k + 1 }) : i.t('Floor plan')}</span>
        </a>
      ))}
    </div>
  );
}

import { videoEmbed } from '@/lib/format';

export function Video({ url, title }: { url: string | null | undefined; title: string }) {
  const v = videoEmbed(url);
  if (!v) return null;
  return (
    <div className="video">
      {v.kind === 'file' ? (
        <video src={v.src} controls preload="metadata" playsInline aria-label={`${title}: video`} />
      ) : (
        <iframe src={v.src} title={`${title}: video`} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
      )}
    </div>
  );
}

/** Floor plans: pictures shown small (open full size), PDFs as a download tile. */
export function FloorPlans({ plans }: { plans: string[] }) {
  if (!plans.length) return null;
  return (
    <div className="plans">
      {plans.map((src, i) => (
        <a key={src + i} href={src} target="_blank" rel="noopener">
          {/\.pdf($|\?)/i.test(src) ? <span className="doc">PDF</span> : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={`Floor plan ${i + 1}`} loading="lazy" />
          )}
          <span>Floor plan {plans.length > 1 ? i + 1 : ''}</span>
        </a>
      ))}
    </div>
  );
}

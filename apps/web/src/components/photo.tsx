import { DEVICE_SIZES, pic, type Pic } from '@/lib/images';

/** A photo with a srcset, so phones download a small copy and large screens a sharp one. */
export function Photo({ src, widths = DEVICE_SIZES, sizes = '100vw', alt = '', given, ...rest }: { src: string; widths?: number[]; sizes?: string; alt?: string; given?: Pic } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes' | 'alt'>) {
  const p = given ?? pic(src, widths);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={p.src} srcSet={p.srcSet} sizes={p.srcSet ? sizes : undefined} alt={alt} {...rest} />;
}

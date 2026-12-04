import { useCallback, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { imageSrcSet, mediaUrl } from '@/services/api';
import type { ProjectImage } from '@/types';
import { cn } from '@/utils';

interface Props {
  image: ProjectImage;
  alt: string;
  eager?: boolean;
  className?: string;
  imgClassName?: string;
  /** CSS width of the slot, so the browser can pick a smaller file. */
  sizes?: string;
  /** Fill the parent and crop instead of keeping the natural ratio. */
  cover?: boolean;
}

/** Paints the dominant colour, then fades the picture in. */
export function Img({ image, alt, eager, className, imgClassName, cover, sizes }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const ref = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth) setStatus('ready');
  }, []);
  return (
    <span
      className={cn('block overflow-hidden', cover ? 'absolute inset-0' : 'relative', className)}
      style={{ backgroundColor: status === 'ready' ? undefined : image.color, ...(!cover && { aspectRatio: `${image.width} / ${image.height}` }) }}
    >
      {status === 'failed' ? (
        <span className="absolute inset-0 grid place-items-center bg-fill text-muted" role="img" aria-label={`${alt} (image unavailable)`}>
          <ImageOff />
        </span>
      ) : (
        <img
          ref={ref}
          srcSet={sizes && imageSrcSet(image)}
          sizes={sizes}
          src={mediaUrl(image.url)}
          alt={alt}
          width={image.width}
          height={image.height}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('failed')}
          className={cn(
            'block size-full transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
            cover && 'object-cover',
            status === 'ready' ? 'opacity-100' : 'opacity-0',
            imgClassName,
          )}
        />
      )}
    </span>
  );
}

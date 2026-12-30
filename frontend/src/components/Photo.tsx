import NextImage from 'next/image';
import type { CSSProperties, ReactNode } from 'react';
import type { Image } from '@/api/types.gen';

interface Props {
  image: Image | null | undefined;
  sizes: string;
  first?: boolean;
  /** In view as soon as the page opens */
  soon?: boolean;
  alt?: string;
}

/** Fills the box around it. Next.js sends each screen a photo of the right size. */
export function Fill({ image, sizes, first, soon, alt }: Props) {
  if (!image) return null;
  return <NextImage src={image.url} alt={alt ?? image.alt ?? ''} fill sizes={sizes} preload={first} loading={soon ? 'eager' : undefined} />;
}

/** A cropped photo box. Without a photo it is an empty tinted box, never a broken picture. */
export function Photo({ className = '', style, children, ...props }: Props & { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className={`photo ${className}`} style={style}>
      <Fill {...props} />
      {children}
    </div>
  );
}

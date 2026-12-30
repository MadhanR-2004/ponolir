'use client';
import { type CSSProperties, useState } from 'react';
import type { ProductImageOut } from '@/api/types.gen';
import { Fill, Photo } from './Photo';

export function Gallery({ images, name }: { images: ProductImageOut[]; name: string }) {
  const [shown, setShown] = useState(0);
  const main = images[shown] ?? images[0];
  const shape = main?.aspectRatio; // empty: the shop's usual 4:5
  return (
    <div className={`gallery ${images.length < 2 ? 'single' : ''}`}>
      {images.length > 1 && (
        <div className="thumbs">
          {images.map((image, i) => (
            <button key={image.key} aria-label={`Photo ${i + 1}`} aria-current={i === shown} onClick={() => setShown(i)}>
              <Fill image={image} sizes="96px" alt="" />
            </button>
          ))}
        </div>
      )}
      <Photo
        key={main?.key}
        image={main}
        alt={main?.alt || name}
        sizes="(max-width: 900px) 100vw, 600px"
        first
        className={`main ${shape && shape < 0.8 ? 'tall' : ''}`}
        style={shape ? { aspectRatio: shape, '--shape': shape } as CSSProperties : undefined}
      />
    </div>
  );
}

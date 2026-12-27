import { useState, useEffect } from 'react';

const FALLBACK_COVERS = [
  '/src/assets/images/cover_vinyl_warm_1798388109645.jpg',
  '/src/assets/images/cover_tape_deck_1798388110980.jpg',
];

function pickFallback(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) {
    sum = (sum + seed.charCodeAt(i)) % 1000;
  }
  return FALLBACK_COVERS[sum % FALLBACK_COVERS.length];
}

interface ArtworkProps {
  src?: string;
  alt: string;
  seed?: string;
  className?: string;
}

export function Artwork({ src, alt, seed = 'track', className = 'w-12 h-12 rounded-md' }: ArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const fallback = pickFallback(seed || alt);
  const resolved = !src || failed ? fallback : src;

  return (
    <div className={`relative overflow-hidden bg-slate-200 dark:bg-[#1A1F2A] shrink-0 ${className}`}>
      <img
        src={resolved}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => {
          if (!failed) setFailed(true);
        }}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

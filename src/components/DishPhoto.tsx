import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface DishPhotoProps {
  src?: string;
  alt: string;
  className?: string;
}

export function DishPhoto({ src, alt, className = '' }: DishPhotoProps) {
  const [failed, setFailed] = useState(false);

  const isSafeSrc =
    typeof src === 'string' &&
    (src.startsWith('/src/assets/images/') ||
      src.startsWith('https://') ||
      src.startsWith('http://'));

  if (!isSafeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EAF3EE] text-[#1F6F4E] px-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-7 h-7 opacity-60 mb-2" strokeWidth={1.6} />
        <span className="text-xs font-medium text-[#1F6F4E]/80 line-clamp-2 max-w-[180px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}

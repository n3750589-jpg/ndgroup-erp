import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Award } from 'lucide-react';
import { PartnerBrand } from '../../types';

interface PartnerBrandsCarouselProps {
  brands: PartnerBrand[];
  onSelectBrand?: (brandName: string) => void;
}

export const PartnerBrandsCarousel: React.FC<PartnerBrandsCarouselProps> = ({
  brands,
  onSelectBrand,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const activeBrands = brands.filter((b) => b.active !== false);

  const [isPaused, setIsPaused] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  if (activeBrands.length === 0) {
    return null;
  }

  // Repeat items enough times so the infinite marquee never shows empty trailing space
  const trackUnit =
    activeBrands.length === 1
      ? [activeBrands[0], activeBrands[0], activeBrands[0], activeBrands[0]]
      : activeBrands.length === 2
      ? [...activeBrands, ...activeBrands, ...activeBrands]
      : activeBrands.length === 3
      ? [...activeBrands, ...activeBrands]
      : activeBrands;

  const marqueeItems = [...trackUnit, ...trackUnit];

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      aria-label="Hamkor brendlar karuseli"
      className="relative overflow-hidden py-1"
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#F5F6F8] to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#F5F6F8] to-transparent z-10" />

      <motion.div
        className="flex items-center gap-2.5 w-max"
        animate={
          prefersReducedMotion || isPaused
            ? undefined
            : { x: ['0%', '-50%'] }
        }
        transition={{
          repeat: Infinity,
          ease: 'linear',
          duration: Math.max(14, trackUnit.length * 4),
        }}
      >
        {marqueeItems.map((b, idx) => (
          <motion.button
            key={`${b.id}_${idx}`}
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => onSelectBrand?.(b.name)}
            className="bg-white border border-neutral-200/90 hover:border-red-500/70 rounded-2xl px-3 py-2 min-h-[52px] flex items-center gap-2.5 shadow-xs transition-colors shrink-0 cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-[#F7F8FA] border border-neutral-100 p-1 flex items-center justify-center overflow-hidden shrink-0">
              {!failedLogos[b.id] ? (
                <img
                  src={b.logoUrl}
                  alt={b.name}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedLogos((prev) => ({ ...prev, [b.id]: true }))}
                  className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                />
              ) : (
                <Award className="w-4 h-4 text-red-600" />
              )}
            </div>
            <span className="text-xs font-extrabold text-neutral-900 whitespace-nowrap tracking-tight">
              {b.name}
            </span>
          </motion.button>
        ))}
      </motion.div>
    </section>
  );
};

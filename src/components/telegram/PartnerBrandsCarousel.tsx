import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Award } from 'lucide-react';
import { PartnerBrand } from '../../types';

interface PartnerBrandsCarouselProps {
  brands: PartnerBrand[];
  selectedBrandId?: string | null;
  onSelectBrand?: (brandId: string | null) => void;
}

/**
 * Hamkor brendlar qatori.
 * Avvalgi versiya o'zi aylanib turar edi va mijoz bosmoqchi bo'lgan brend qochib ketardi.
 * Endi qator qimirlamaydi: barmoq bilan suriladi, bosilgan brend belgilanib turadi,
 * qayta bosilsa filtr bekor qilinadi.
 */
export const PartnerBrandsCarousel: React.FC<PartnerBrandsCarouselProps> = ({
  brands,
  selectedBrandId = null,
  onSelectBrand,
}) => {
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const activeBrands = brands.filter((b) => b.active !== false);

  if (activeBrands.length === 0) {
    return null;
  }

  return (
    <section aria-label="Hamkor brendlar" className="-mx-3 sm:mx-0">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 sm:px-0 py-1 snap-x">
        {activeBrands.map((b) => {
          const isActive = selectedBrandId === b.id;
          return (
            <motion.button
              key={b.id}
              type="button"
              whileTap={{ scale: 0.96 }}
              aria-pressed={isActive}
              onClick={() => onSelectBrand?.(isActive ? null : b.id)}
              className={`snap-start shrink-0 min-h-[52px] rounded-2xl pl-2 pr-3.5 py-2 flex items-center gap-2.5 border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#1E1E1E] border-[#1E1E1E] text-white shadow-md'
                  : 'bg-white border-neutral-200 text-neutral-900 hover:border-[#C8102E]/60'
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-white border border-neutral-100 p-1 flex items-center justify-center overflow-hidden shrink-0">
                {b.logoUrl && !failedLogos[b.id] ? (
                  <img
                    src={b.logoUrl}
                    alt={b.name}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedLogos((prev) => ({ ...prev, [b.id]: true }))}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Award className="w-4 h-4 text-[#C8102E]" />
                )}
              </div>
              <span className="text-xs font-extrabold whitespace-nowrap tracking-tight">{b.name}</span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
};

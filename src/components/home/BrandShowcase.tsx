import React, { useState } from 'react';
import { motion } from 'motion/react';
import { BadgeCheck, ChevronRight, X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Button } from '@/components/ui';
import { optimizeImageUrl } from '@/lib/imageUtils';

interface BrandShowcaseProps {
  onBrandClick: (brand: string) => void;
  selectedBrand?: string;
}

export default function BrandShowcase({ onBrandClick, selectedBrand }: BrandShowcaseProps) {
  const { language } = useLanguage();
  const { brands } = useStoreData();
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});

  if (brands.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10" id="brands">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-[#2563EB] text-xs font-bold mb-2 border border-[#38BDF8]/30">
            <BadgeCheck size={14} className="shrink-0" aria-hidden="true" />
            <span>{language === 'en' ? 'Authorized Partner Hub' : 'অথরাইজড ব্র্যান্ড পার্টনার'}</span>
          </div>
          <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
            {language === 'en' ? 'Official Hardware Brands' : 'টপ টেকনোলজি ও হার্ডওয়্যার ব্র্যান্ডস'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {language === 'en'
              ? 'Direct official warranties and factory-sealed packages from leading global manufacturers.'
              : 'অফিসিয়াল ব্র্যান্ড ওয়ারেন্টি এবং বিশ্বমানের প্রযুক্তি প্রস্তুতকারকদের আসল পণ্য।'}
          </p>
        </div>

        {selectedBrand && selectedBrand !== 'All' && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onBrandClick('All')}
            rightIcon={<X size={14} />}
            className="self-start sm:self-auto"
          >
            {language === 'en' ? `Clear Filter (${selectedBrand})` : `ফিল্টার মুছুন (${selectedBrand})`}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4">
        {brands.map((brand, index) => {
          const isSelected = selectedBrand?.toLowerCase() === brand.name.toLowerCase();
          const brandKey = brand.id || brand.name;
          const showLogo = Boolean(brand.logo) && !brokenLogos[brandKey];
          return (
            <motion.button
              type="button"
              key={brandKey}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-20px' }}
              transition={{ duration: 0.35, delay: Math.min(index * 0.03, 0.25) }}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onBrandClick(brand.name)}
              className={`bg-white rounded-2xl border p-4 flex flex-col items-center justify-between text-center transition-all duration-200 cursor-pointer shadow-xs hover:shadow-md relative overflow-hidden group ${
                isSelected
                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30 bg-blue-50/40'
                  : 'border-slate-200/80 hover:border-[#2563EB]/50'
              }`}
            >
              <div
                className="absolute top-0 left-0 right-0 h-1"
                style={{ backgroundColor: brand.color || '#2563EB' }}
              />

              <div className="w-12 h-12 rounded-xl bg-[#F8FAFC] p-2 flex items-center justify-center my-2 border border-slate-100 group-hover:bg-white group-hover:shadow-sm transition-all">
                {showLogo ? (
                  <img
                    src={optimizeImageUrl(brand.logo, 120)}
                    alt={brand.name}
                    width={48}
                    height={48}
                    decoding="async"
                    className="w-full h-full object-contain rounded-md group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenLogos((prev) => ({ ...prev, [brandKey]: true }))}
                  />
                ) : (
                  <span className="font-black text-sm text-[#2563EB]">
                    {brand.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="w-full mt-1">
                <h4 className="font-display font-extrabold text-sm text-[#0F172A] group-hover:text-[#2563EB] transition-colors leading-tight truncate">
                  {language === 'en' ? brand.name : brand.name_bn || brand.name}
                </h4>
                <p className="text-[10px] text-slate-400 truncate mt-0.5 font-medium">
                  {language === 'en'
                    ? brand.popularItem || brand.category || 'Official'
                    : brand.popularItem_bn || brand.popularItem || brand.category || 'অফিসিয়াল'}
                </p>
              </div>

              <div className="mt-3 w-full pt-2 border-t border-slate-100 flex items-center justify-center gap-0.5 text-[10px] font-bold text-[#1E3A8A] group-hover:text-[#2563EB]">
                <span>{language === 'en' ? 'View' : 'দেখুন'}</span>
                <ChevronRight size={13} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}

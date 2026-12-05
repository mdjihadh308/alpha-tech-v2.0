import React from 'react';
import { motion } from 'motion/react';
import {
  BadgeCheck,
  Truck,
  Headset,
  ShieldCheck,
  Wrench,
  CreditCard,
  Zap,
  Award,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';

import { DynamicLucideIcon } from '@/lib/lucideIconMap';

function renderPillarIcon(iconName?: string) {
  const normalized = (iconName || 'verified').trim().toLowerCase();
  switch (normalized) {
    case 'verified':
    case 'verified_user':
      return <BadgeCheck size={24} />;
    case 'local_shipping':
    case 'shipping':
    case 'truck':
      return <Truck size={24} />;
    case 'support_agent':
    case 'headset':
      return <Headset size={24} />;
    case 'security':
    case 'shield':
      return <ShieldCheck size={24} />;
    case 'build':
    case 'wrench':
    case 'handyman':
      return <Wrench size={24} />;
    case 'payments':
    case 'credit_card':
      return <CreditCard size={24} />;
    case 'bolt':
    case 'flash_on':
      return <Zap size={24} />;
    case 'workspace_premium':
    case 'award':
      return <Award size={24} />;
    default:
      return <DynamicLucideIcon name={iconName || 'verified'} size={24} />;
  }
}

export default function WhyChooseUs() {
  const { language } = useLanguage();
  const { siteConfig } = useStoreData();
  const benefits = siteConfig.whyChooseUs || [];

  if (benefits.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10" id="why-choose-us">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {benefits.map((b, i) => (
          <motion.div
            key={b.id || `pillar-${i}`}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-20px' }}
            transition={{ duration: 0.4, delay: Math.min(i * 0.08, 0.25) }}
            whileHover={{ y: -4 }}
            className="bg-white p-6 rounded-2xl border border-slate-200/80 text-center flex flex-col items-center hover:shadow-lg transition-all hover:border-[#2563EB]/50 group cursor-default"
          >
            <div className="w-14 h-14 rounded-2xl bg-[#F8FAFC] text-[#2563EB] group-hover:bg-[#2563EB] group-hover:text-white flex items-center justify-center mb-4 shadow-2xs transition-colors duration-200 border border-slate-100">
              {renderPillarIcon(b.icon)}
            </div>
            <h4 className="font-display font-extrabold text-base text-[#0F172A] mb-1.5 group-hover:text-[#2563EB] transition-colors">
              {language === 'en' ? b.title : b.title_bn || b.title}
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              {language === 'en' ? b.desc : b.desc_bn || b.desc}
            </p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

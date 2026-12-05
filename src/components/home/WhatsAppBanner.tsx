import React from 'react';
import { motion } from 'motion/react';
import { MessageCircle, Phone } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { buttonClasses } from '@/components/ui';

export default function WhatsAppBanner() {
  const { language } = useLanguage();
  const { siteConfig } = useStoreData();
  const cfg = siteConfig.whatsappBanner;

  if (cfg?.enabled === false) return null;

  const phone = cfg?.phone || siteConfig.topBar?.whatsapp || '01996321472';
  const digits = phone.replace(/[^0-9]/g, '');
  const waHref = `https://wa.me/${digits.startsWith('88') ? digits : `88${digits}`}`;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6" id="contact">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-30px' }}
        transition={{ duration: 0.45 }}
        className="w-full bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#0F172A] rounded-3xl p-6 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl border border-[#38BDF8]/25 relative overflow-hidden group"
      >
        <div className="absolute -right-20 -top-20 w-64 h-64 bg-[#38BDF8]/15 rounded-full blur-3xl pointer-events-none group-hover:bg-[#38BDF8]/25 transition-all duration-700" />

        <div className="space-y-2 text-center md:text-left relative z-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-[#38BDF8] text-xs font-bold shadow-xs">
            <MessageCircle size={13} aria-hidden="true" />
            <span>
              {language === 'en'
                ? cfg?.badgeText || 'Instant WhatsApp Support Line'
                : cfg?.badgeText_bn || 'তাত্ক্ষণিক হোয়াটসঅ্যাপ হেল্পলাইন'}
            </span>
          </div>

          <h3 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
            {language === 'en'
              ? cfg?.title || 'Have a Damaged Device or Need Quick Price Quote?'
              : cfg?.title_bn || 'ডিভাইসে সমস্যা বা তাৎক্ষণিক পণ্যের দাম জানতে চান?'}
          </h3>

          <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
            {language === 'en'
              ? cfg?.description ||
                'Message our certified engineering team with photos or specs for prompt advice & genuine part replacement.'
              : cfg?.description_bn ||
                'ছবি বা স্পেক্স পাঠিয়ে আমাদের সার্টিফায়েড ইঞ্জিনিয়ারিং টিমের সাথে কথা বলুন আসল পার্টস ও সাশ্রয়ী মূল্যে মেরামতের জন্য।'}
          </p>

          <div className="text-[#38BDF8] font-bold text-lg pt-1 flex items-center justify-center md:justify-start gap-1.5">
            <Phone size={17} aria-hidden="true" />
            <span className="font-mono tracking-wide tabular-nums">{phone}</span>
          </div>
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-3 relative z-10">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonClasses({ variant: 'primary', size: 'lg' })} hover:bg-[#38BDF8] hover:text-[#0F172A] shadow-xl shadow-[#2563EB]/30`}
          >
            <MessageCircle size={18} aria-hidden="true" />
            <span>{language === 'en' ? cfg?.buttonText || 'Chat on WhatsApp' : cfg?.buttonText_bn || 'হোয়াটসঅ্যাপে চ্যাট করুন'}</span>
          </a>
        </div>
      </motion.div>
    </section>
  );
}

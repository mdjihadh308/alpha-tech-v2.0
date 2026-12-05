import { useState } from 'react';
import {
  ThumbsUp,
  Play,
  Camera,
  Globe,
  MessageCircle,
  Headset,
  Phone,
  Mail,
  Shield,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useLogo, BrandLogoMark } from '@/context/LogoContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Button, Modal } from '@/components/ui';

interface FooterProps {
  onCategoryClick?: (categoryName: string) => void;
  onHomeClick?: () => void;
  onPageSelect?: (page: 'home' | 'all-products' | 'about-us' | 'contact-us') => void;
  onAdminClick?: () => void;
}

export default function Footer({ onCategoryClick, onHomeClick, onPageSelect, onAdminClick }: FooterProps) {
  const { categories, siteConfig } = useStoreData();
  const [activePolicy, setActivePolicy] = useState<'privacy' | 'terms' | 'warranty' | null>(null);
  const { language, t } = useLanguage();
  const { brandName } = useLogo();

  const addressBn =
    siteConfig.address_bn ||
    'খান্দকার ছামির উদ্দিন মার্কেট, দোকান নং ০৮, ১০০ ফিট মাদানী অ্যাভিনিউ রোড, নতুন বাজার, ভাটারা, ঢাকা।';
  const addressEn =
    siteConfig.address ||
    'Khandakar Shamir Uddin Market, Shop No 08, 100 Feet Madani Avenue Road, Natun Bazar, Vatara, Dhaka.';
  const phone = siteConfig.topBar?.phone || '01996321472';
  const email = siteConfig.footer?.email || 'alphatechaaj@gmail.com';
  const whatsappDigits = (siteConfig.topBar?.whatsapp || phone).replace(/[^0-9]/g, '');
  const whatsappHref = `https://wa.me/${whatsappDigits.startsWith('88') ? whatsappDigits : `88${whatsappDigits}`}`;
  const footerDesc =
    language === 'en'
      ? siteConfig.footer?.description ||
        'Your premier tech hub in Dhaka for authentic electronics, computer hardware components, and certified chip-level repair solutions.'
      : siteConfig.footer?.description_bn ||
        'ঢাকায় আসল কম্পিউটার হার্ডওয়্যার, গেমিং সামগ্রী এবং চিপ-লেভেল মাদারবোর্ড ও আইসি মেরামতের বিশ্বস্ত প্রতিষ্ঠান।';
  const socials = siteConfig.footer?.socials;
  const policies = siteConfig.footer?.policies;

  const policyContent = {
    privacy: {
      title:
        language === 'en'
          ? policies?.privacy?.title || 'Privacy Policy'
          : policies?.privacy?.title_bn || 'গোপনীয়তা নীতি',
      body:
        language === 'en'
          ? policies?.privacy?.body ||
            'Alpha Tech collects only essential order, warranty, and delivery details needed to fulfill purchases.'
          : policies?.privacy?.body_bn ||
            'আলফা টেক শুধুমাত্র আপনার অর্ডার ডেলিভারি ও অফিসিয়াল ওয়ারেন্টি সেবার জন্য প্রয়োজনীয় তথ্য সংরক্ষণ করে।',
    },
    terms: {
      title:
        language === 'en'
          ? policies?.terms?.title || 'Terms of Service'
          : policies?.terms?.title_bn || 'সার্ভিস শর্তাবলী',
      body:
        language === 'en'
          ? policies?.terms?.body || 'All hardware prices are listed in BDT and confirmed upon inventory check.'
          : policies?.terms?.body_bn || 'সব পণ্যের মূল্য বাংলাদেশি টাকায় প্রদর্শিত।',
    },
    warranty: {
      title:
        language === 'en'
          ? policies?.warranty?.title || 'Warranty & Replacement Policy'
          : policies?.warranty?.title_bn || 'ওয়ারেন্টি ও রিপ্লেসমেন্ট নীতি',
      body:
        language === 'en'
          ? policies?.warranty?.body ||
            'Every product includes its official distributor warranty.'
          : policies?.warranty?.body_bn ||
            'প্রতিটি পণ্যে অফিসিয়াল ব্র্যান্ড ওয়ারেন্টি রয়েছে।',
    },
  };

  return (
    <footer className="w-full bg-[#0F172A] text-slate-400 text-xs pt-12 pb-8 border-t border-[#1E3A8A]/40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 border-b border-slate-800">
        {/* Brand info */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <BrandLogoMark
              variant="responsive"
              containerClassName="h-9 min-w-9 max-w-[140px] rounded-lg bg-white/95 p-1 flex items-center justify-center shadow-md shadow-[#2563EB]/20 shrink-0 overflow-hidden"
              fallbackClassName="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white font-bold shadow-md shadow-[#2563EB]/25 shrink-0"
              fallbackIcon="devices"
              fallbackIconSize={18}
            />
            <span className="font-display font-extrabold text-lg text-white">{brandName}</span>
          </div>
          <p className="text-slate-400 leading-relaxed text-xs">{footerDesc}</p>
          <div className="flex items-center gap-2 pt-2 flex-wrap">
            {socials?.facebook && socials.facebook !== '#' && (
              <a
                href={socials.facebook}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook Page"
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-[#2563EB] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <ThumbsUp size={15} />
              </a>
            )}
            {socials?.youtube && socials.youtube !== '#' && (
              <a
                href={socials.youtube}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="YouTube Channel"
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <Play size={15} />
              </a>
            )}
            {socials?.instagram && socials.instagram !== '#' && (
              <a
                href={socials.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-pink-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <Camera size={15} />
              </a>
            )}
            <button
              type="button"
              onClick={() => (onPageSelect ? onPageSelect('all-products') : onHomeClick?.())}
              aria-label="Browse store catalog"
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-[#2563EB] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Globe size={15} />
            </button>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat on WhatsApp"
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-[#1E3A8A] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
            >
              <MessageCircle size={15} />
            </a>
            <button
              type="button"
              onClick={() => (onPageSelect ? onPageSelect('contact-us') : onHomeClick?.())}
              aria-label="Contact Store"
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-[#38BDF8] text-slate-300 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Headset size={15} />
            </button>
          </div>
        </div>

        {/* Quick Links */}
        <div>
          <h4 className="text-white font-bold text-sm mb-3 font-display">
            {language === 'en' ? 'Quick Links' : 'দ্রুত লিঙ্ক'}
          </h4>
          <ul className="space-y-2.5 text-xs">
            <li>
              <button
                type="button"
                onClick={onHomeClick}
                className="hover:text-[#38BDF8] transition-colors text-left cursor-pointer py-0.5"
              >
                {t('home')}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => (onPageSelect ? onPageSelect('all-products') : onHomeClick?.())}
                className="hover:text-[#38BDF8] transition-colors text-left cursor-pointer py-0.5"
              >
                {language === 'en' ? 'Shop Hardware' : 'হার্ডওয়্যার শপ'}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => (onPageSelect ? onPageSelect('about-us') : onHomeClick?.())}
                className="hover:text-[#38BDF8] transition-colors text-left cursor-pointer py-0.5"
              >
                {language === 'en' ? 'About Us' : 'আমাদের সম্পর্কে'}
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => (onPageSelect ? onPageSelect('contact-us') : onHomeClick?.())}
                className="hover:text-[#38BDF8] transition-colors text-left cursor-pointer py-0.5"
              >
                {language === 'en' ? 'Contact Us' : 'যোগাযোগ'}
              </button>
            </li>
          </ul>
        </div>

        {/* Dynamic Hardware Categories */}
        <div>
          <h4 className="text-white font-bold text-sm mb-3 font-display">
            {language === 'en' ? 'Hardware Categories' : 'ক্যাটাগরি সমূহ'}
          </h4>
          <ul className="space-y-2.5 text-xs">
            {categories.slice(0, 5).map((cat) => (
              <li key={cat.id || cat.name}>
                <button
                  type="button"
                  onClick={() => onCategoryClick?.(cat.name)}
                  className="hover:text-[#38BDF8] transition-colors text-left cursor-pointer py-0.5"
                >
                  {language === 'en' ? cat.name : cat.name_bn || cat.name}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Contact & Physical Address */}
        <div className="space-y-2.5">
          <h4 className="text-white font-bold text-sm mb-3 font-display">
            {language === 'en' ? 'Physical Lab Address' : 'ল্যাব ও শোরুমের ঠিকানা'}
          </h4>
          <p className="text-slate-300 leading-relaxed text-xs">{language === 'en' ? addressEn : addressBn}</p>
          <div className="flex items-center gap-2 text-white font-semibold pt-1">
            <Phone size={14} className="text-[#38BDF8] shrink-0" aria-hidden="true" />
            <a href={`tel:${phone}`} className="hover:text-[#38BDF8] transition-colors tabular-nums">
              {phone}
            </a>
          </div>
          {email && (
            <div className="flex items-center gap-2 text-slate-300 text-xs">
              <Mail size={14} className="text-[#38BDF8] shrink-0" aria-hidden="true" />
              <a href={`mailto:${email}`} className="hover:text-white transition-colors truncate">
                {email}
              </a>
            </div>
          )}
          <a
            className="inline-flex items-center gap-1.5 bg-[#2563EB] hover:bg-[#1E3A8A] text-white h-9 px-3.5 rounded-xl text-xs font-bold transition-colors mt-2"
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={14} aria-hidden="true" />
            <span>WhatsApp Helpline</span>
          </a>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-slate-500 text-center sm:text-left">
        <p>
          {siteConfig.footer?.copyrightText ||
            `Copyright © ${new Date().getFullYear()} ${brandName}. All rights reserved.`}
        </p>
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={() => setActivePolicy('privacy')}
            className="hover:text-slate-300 cursor-pointer transition-colors py-0.5"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => setActivePolicy('terms')}
            className="hover:text-slate-300 cursor-pointer transition-colors py-0.5"
          >
            Terms of Service
          </button>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => setActivePolicy('warranty')}
            className="hover:text-slate-300 cursor-pointer transition-colors py-0.5"
          >
            Warranty Policy
          </button>
          {onAdminClick && (
            <>
              <span aria-hidden="true">•</span>
              <button
                type="button"
                onClick={onAdminClick}
                className="hover:text-slate-300 cursor-pointer transition-colors inline-flex items-center gap-1 py-0.5"
              >
                <Shield size={13} aria-hidden="true" />
                <span>{t('admin_panel')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(activePolicy)}
        onClose={() => setActivePolicy(null)}
        title={activePolicy ? policyContent[activePolicy].title : ''}
        size="md"
        zIndexClass="z-[150]"
        footer={
          <Button variant="primary" size="sm" onClick={() => setActivePolicy(null)}>
            {language === 'en' ? 'Close' : 'বন্ধ করুন'}
          </Button>
        }
      >
        {activePolicy && (
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {policyContent[activePolicy].body}
          </p>
        )}
      </Modal>
    </footer>
  );
}

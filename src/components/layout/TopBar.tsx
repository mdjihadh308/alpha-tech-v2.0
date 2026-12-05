import { MapPin, Phone, MessageCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';

export default function TopBar() {
  const { siteConfig } = useStoreData();
  const { language, setLanguage } = useLanguage();

  const addressBn = siteConfig?.topBarAddress_bn || 'নতুন বাজার, ঢাকা';
  const addressEn = siteConfig?.topBarAddress || 'Notun Bazar, Dhaka';
  const phone = siteConfig?.topBar?.phone || '01996321472';
  const whatsappRaw = (siteConfig?.topBar?.whatsapp || phone).replace(/[^0-9]/g, '');
  const whatsappHref = `https://wa.me/${whatsappRaw.startsWith('88') ? whatsappRaw : `88${whatsappRaw}`}`;

  return (
    <div className="w-full bg-[#0F172A] text-slate-300 text-xs py-1.5 sm:py-2 px-2.5 sm:px-6 lg:px-8 border-b border-white/10 z-50">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        {/* Left: Store location address */}
        <div className="flex items-center gap-1.5 text-slate-300 font-medium tracking-wide min-w-0 max-w-full">
          <MapPin size={13} strokeWidth={2.2} className="text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span className="text-[11px] sm:text-xs truncate">
            {language === 'en' ? addressEn : addressBn}
          </span>
        </div>

        {/* Right: Phone, WhatsApp & Language */}
        <div className="flex items-center gap-2.5 sm:gap-5 flex-wrap ml-auto">
          <a
            href={`tel:${phone}`}
            className="inline-flex items-center gap-1 hover:text-white transition-colors rounded-md px-1 py-0.5 text-[11px] sm:text-xs"
          >
            <Phone size={12} strokeWidth={2.2} className="text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span className="font-semibold text-slate-200 tabular-nums whitespace-nowrap">{phone}</span>
          </a>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden xs:inline-flex sm:inline-flex items-center gap-1 hover:text-[#38BDF8] transition-colors rounded-md px-1 py-0.5 text-[11px] sm:text-xs"
          >
            <MessageCircle size={12} strokeWidth={2.2} className="text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span className="font-medium text-slate-200 whitespace-nowrap">WhatsApp</span>
          </a>

          {/* Language Switch */}
          <div
            role="group"
            aria-label="Language switch"
            className="flex items-center bg-white/10 rounded-lg p-0.5 border border-white/10 shrink-0"
          >
            <button
              type="button"
              onClick={() => setLanguage('bn')}
              className={`px-2 py-1 rounded-md text-[10px] font-bold leading-none transition-all cursor-pointer ${
                language === 'bn'
                  ? 'bg-[#38BDF8] text-[#0F172A] shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-md text-[10px] font-bold leading-none transition-all cursor-pointer ${
                language === 'en'
                  ? 'bg-[#38BDF8] text-[#0F172A] shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

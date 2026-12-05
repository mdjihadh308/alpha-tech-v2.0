import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MessageCircle } from 'lucide-react';
import { WhatsAppSettings } from '@/types';
import { useStoreData } from '@/context/StoreDataContext';

export default function WhatsAppButton() {
  const { whatsappSettings, siteConfig } = useStoreData();
  const [showTooltip, setShowTooltip] = useState(false);

  const settings: WhatsAppSettings | null = whatsappSettings
    ? whatsappSettings
    : {
        id: 'global',
        button_status: true,
        button_position: 'bottom-right',
        whatsapp_number: siteConfig?.topBar?.whatsapp || siteConfig?.topBar?.phone || '01996321472',
        default_message: 'Hello Alpha Tech! I have a question about your products.',
        tooltip_text: 'Chat with us on WhatsApp',
        updated_at: null,
      };

  if (!settings || settings.button_status === false || !settings.whatsapp_number) return null;

  const handleClick = () => {
    if (!settings?.whatsapp_number) return;

    const message = encodeURIComponent(settings.default_message || 'Hello!');
    let cleanNumber = settings.whatsapp_number.replace(/[^0-9]/g, '');

    if (cleanNumber.length === 11 && cleanNumber.startsWith('0')) {
      cleanNumber = '88' + cleanNumber;
    } else if (cleanNumber.length === 10 && /^[1-9]/.test(cleanNumber)) {
      cleanNumber = '880' + cleanNumber;
    }

    const url = `https://wa.me/${cleanNumber}?text=${message}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const positionClasses =
    settings.button_position === 'bottom-left'
      ? 'bottom-20 left-3 md:bottom-8 md:left-8'
      : 'bottom-20 right-3 md:bottom-8 md:right-8';

  const tooltipClasses = settings.button_position === 'bottom-left' ? 'left-full ml-3' : 'right-full mr-3';

  return (
    <div className={`fixed z-[55] ${positionClasses}`}>
      <div className="relative group">
        <AnimatePresence>
          {showTooltip && (
            <motion.div
              initial={{ opacity: 0, x: settings.button_position === 'bottom-left' ? -10 : 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: settings.button_position === 'bottom-left' ? -10 : 10 }}
              className={`hidden md:block absolute top-1/2 -translate-y-1/2 whitespace-nowrap bg-white text-[#0F172A] px-3.5 py-2 rounded-xl text-xs font-bold shadow-lg border border-slate-200 ${tooltipClasses}`}
            >
              <div className="relative">
                {settings.tooltip_text || 'Chat on WhatsApp'}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          aria-label={settings.tooltip_text || 'Chat with us on WhatsApp'}
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          onClick={handleClick}
          initial={{ scale: 0, rotate: -45 }}
          animate={{ scale: 1, rotate: 0 }}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          className="relative w-12 h-12 md:w-14 md:h-14 bg-[#25D366] text-white rounded-full flex items-center justify-center shadow-lg shadow-emerald-600/30 border-2 border-white/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/60 focus-visible:ring-offset-2"
        >
          <MessageCircle size={24} fill="white" className="relative z-10" />
        </motion.button>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useStoreData } from '../../context/StoreDataContext';
import { Button, IconButton } from '@/components/ui';

export default function AppOpeningNotice() {
  const { siteConfig } = useStoreData();
  const [dismissed, setDismissed] = useState(false);
  const { language } = useLanguage();

  const notice = siteConfig?.openingNotice;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (notice?.enabled) {
      setDismissed(false);
      setImgFailed(false);
    }
  }, [notice?.enabled, notice?.title, notice?.description, notice?.image]);

  const handleClose = () => {
    setDismissed(true);
  };

  const isVisible = Boolean(
    notice?.enabled &&
      !dismissed &&
      (notice?.title || notice?.title_bn || notice?.description || notice?.description_bn)
  );

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDismissed(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible]);

  if (!notice || !isVisible) return null;

  const title = language === 'en' ? notice.title : notice.title_bn;
  const description = language === 'en' ? notice.description : notice.description_bn;
  const buttonText = language === 'en' ? notice.buttonText : notice.buttonText_bn;

  return (
    <AnimatePresence>
      {isVisible && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-4 overflow-hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <IconButton
              variant="outline"
              size="sm"
              pill
              onClick={handleClose}
              aria-label="Close announcement"
              className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-10 bg-white/95 shadow-sm"
            >
              <X size={18} />
            </IconButton>

            <div className="overflow-y-auto custom-scrollbar">
              {notice.image && !imgFailed && (
                <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
                  <img
                    src={notice.image}
                    alt="Notice banner"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                  />
                </div>
              )}

              <div className="p-6 sm:p-8 text-center">
                {title && (
                  <h2 className={`font-display text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight leading-snug mb-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                    {title}
                  </h2>
                )}

                {description && (
                  <p className={`text-slate-600 text-sm sm:text-base leading-relaxed mb-6 whitespace-pre-wrap ${language === 'bn' ? 'font-bn' : ''}`}>
                    {description}
                  </p>
                )}

                <div className="flex flex-col gap-2.5">
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={handleClose}
                    rightIcon={<ChevronRight size={18} />}
                  >
                    {buttonText || (language === 'en' ? 'Continue' : 'চালিয়ে যান')}
                  </Button>

                  <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                    {language === 'en' ? 'Official Announcement' : 'অফিসিয়াল ঘোষণা'}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

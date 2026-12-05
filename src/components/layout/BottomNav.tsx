import React from 'react';
import { Home, LayoutGrid, ClipboardList, User } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface BottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

export default function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  const { language, t } = useLanguage();

  const isCategoriesActive = activeTab === 'category-view' || activeTab === 'all-categories';

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center py-1.5 pb-safe z-50 shadow-lg">
      <button
        type="button"
        onClick={() => onTabChange('home')}
        className={`flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'home' ? 'text-[#2563EB] font-bold' : 'text-slate-500 hover:text-slate-800'
        } ${language === 'bn' ? 'font-bn' : ''}`}
      >
        <Home size={19} strokeWidth={activeTab === 'home' ? 2.4 : 2} />
        <span className="text-[10px] leading-none whitespace-nowrap">{t('home')}</span>
      </button>

      <button
        type="button"
        onClick={() => onTabChange('categories')}
        className={`flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-xl cursor-pointer transition-all ${
          isCategoriesActive ? 'text-[#2563EB] font-bold' : 'text-slate-500 hover:text-slate-800'
        } ${language === 'bn' ? 'font-bn' : ''}`}
      >
        <LayoutGrid size={19} strokeWidth={isCategoriesActive ? 2.4 : 2} />
        <span className="text-[10px] leading-none whitespace-nowrap">{t('categories')}</span>
      </button>

      <button
        type="button"
        onClick={() => onTabChange('profile')}
        className={`flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'profile' ? 'text-[#2563EB] font-bold' : 'text-slate-500 hover:text-slate-800'
        } ${language === 'bn' ? 'font-bn' : ''}`}
      >
        <User size={19} strokeWidth={activeTab === 'profile' ? 2.4 : 2} />
        <span className="text-[10px] leading-none whitespace-nowrap">{t('profile')}</span>
      </button>

      <button
        type="button"
        onClick={() => onTabChange('orders')}
        className={`flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-xl cursor-pointer transition-all ${
          activeTab === 'orders' ? 'text-[#2563EB] font-bold' : 'text-slate-500 hover:text-slate-800'
        } ${language === 'bn' ? 'font-bn' : ''}`}
      >
        <ClipboardList size={19} strokeWidth={activeTab === 'orders' ? 2.4 : 2} />
        <span className="text-[10px] leading-none whitespace-nowrap">{t('my_orders')}</span>
      </button>
    </div>
  );
}

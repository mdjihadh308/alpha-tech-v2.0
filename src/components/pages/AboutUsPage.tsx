import React from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { ShieldCheck, Cpu, Award, ArrowRight, ArrowLeft } from 'lucide-react';
import WhyChooseUs from '@/components/home/WhyChooseUs';
import { Button } from '@/components/ui';

interface AboutUsPageProps {
  onBack: () => void;
  onExploreProducts: () => void;
}

export default function AboutUsPage({ onBack, onExploreProducts }: AboutUsPageProps) {
  const { language } = useLanguage();
  const { siteConfig } = useStoreData();
  const about = siteConfig.aboutPage;

  const renderPillarIcon = (icon: string, idx: number) => {
    if (icon === 'cpu') return <Cpu size={24} />;
    if (icon === 'award') return <Award size={24} />;
    if (icon === 'shield') return <ShieldCheck size={24} />;
    return idx === 1 ? <Cpu size={24} /> : idx === 2 ? <Award size={24} /> : <ShieldCheck size={24} />;
  };

  const pillars = about?.pillars || [];

  return (
    <div className={`min-h-screen bg-[#F8FAFC] pb-20 ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Hero Banner */}
      <div className="bg-[#0F172A] text-white border-b border-[#1E3A8A]/50 py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_40%,rgba(56,189,248,0.18),transparent_50%)] pointer-events-none" />
        <div className="absolute right-0 top-0 w-1/2 h-full bg-[radial-gradient(circle_at_80%_30%,rgba(37,99,235,0.28),transparent_60%)] pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="mb-5">
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              leftIcon={<ArrowLeft size={15} />}
              className="text-[#38BDF8] hover:text-white hover:bg-white/10 -ml-2"
            >
              {language === 'en' ? 'Back to Home' : 'হোমে ফিরে যান'}
            </Button>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-[#38BDF8] text-xs font-bold tracking-wide mb-4">
            <Cpu size={14} className="shrink-0" />
            <span>
              {language === 'en'
                ? about?.badgeText || 'About Alpha Tech'
                : about?.badgeText_bn || 'আলফা টেক সম্পর্কে'}
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
            {language === 'en'
              ? about?.heroTitle || 'Dhaka’s Leading Tech Store & Hardware Repair Center'
              : about?.heroTitle_bn || 'ঢাকার শীর্ষ প্রযুক্তি পণ্য ও হার্ডওয়্যার ল্যাব'}
          </h1>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl leading-relaxed">
            {language === 'en' ? about?.heroSubtitle || '' : about?.heroSubtitle_bn || ''}
          </p>

          <div className="mt-8 flex flex-wrap gap-4">
            <Button
              variant="primary"
              size="lg"
              onClick={onExploreProducts}
              rightIcon={<ArrowRight size={16} />}
            >
              {language === 'en'
                ? about?.ctaText || 'Explore Hardware Catalog'
                : about?.ctaText_bn || 'পণ্য তালিকা দেখুন'}
            </Button>
          </div>
        </div>
      </div>

      {/* Core Pillars */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {pillars.map((pillar, idx) => (
            <div
              key={pillar.id || `about-pillar-${idx}`}
              className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col gap-3"
            >
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                  idx === 1
                    ? 'bg-[#0F172A] text-[#38BDF8]'
                    : idx === 2
                      ? 'bg-blue-50 text-[#1E3A8A] border border-blue-100'
                      : 'bg-sky-50 text-[#2563EB] border border-[#38BDF8]/30'
                }`}
              >
                {renderPillarIcon(pillar.icon, idx)}
              </div>
              <h3 className="font-bold text-base text-[#0F172A]">
                {language === 'en' ? pillar.title : pillar.title_bn || pillar.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {language === 'en' ? pillar.desc : pillar.desc_bn || pillar.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Story & Workshop Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-10 shadow-xs">
          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] bg-sky-50 border border-[#38BDF8]/30 px-3 py-1 rounded-full">
              {language === 'en'
                ? about?.storyBadge || 'Our Mission & Journey'
                : about?.storyBadge_bn || 'আমাদের মিশন ও পথচলা'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] mt-4 mb-4">
              {language === 'en'
                ? about?.storyTitle || 'Empowering Dhaka with Dependable Technology Solutions'
                : about?.storyTitle_bn || 'নিখুঁত প্রযুক্তি ও হার্ডওয়্যার সেবায় আপনার পাশে'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
              {language === 'en' ? about?.storyPara1 || '' : about?.storyPara1_bn || ''}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {language === 'en' ? about?.storyPara2 || '' : about?.storyPara2_bn || ''}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-8">
        <WhyChooseUs />
      </div>
    </div>
  );
}

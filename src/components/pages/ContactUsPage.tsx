import React, { useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { useStoreData } from '@/context/StoreDataContext';
import { MapPin, Phone, Clock, MessageSquare, Send, ArrowLeft } from 'lucide-react';
import { Button, FormInput, FormTextarea, buttonClasses } from '@/components/ui';

interface ContactUsPageProps {
  onBack: () => void;
}

export default function ContactUsPage({ onBack }: ContactUsPageProps) {
  const { language } = useLanguage();
  const { showToast } = useToast();
  const { siteConfig } = useStoreData();
  const contact = siteConfig.contactPage;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const rawWa = (contact?.whatsappPhone || siteConfig.topBar?.whatsapp || '01996321472').replace(/[^0-9]/g, '');
  const waHref = `https://wa.me/${rawWa.startsWith('88') ? rawWa : `88${rawWa}`}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPhone = phone.replace(/[\s-]/g, '');
    if (!cleanedPhone) {
      showToast(language === 'en' ? 'Please enter your phone number' : 'আপনার ফোন নম্বর লিখুন', 'error');
      return;
    }
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(cleanedPhone)) {
      showToast(
        language === 'en'
          ? 'Please enter a valid Bangladeshi phone number (01XXXXXXXXX)'
          : 'অনুগ্রহ করে সঠিক বাংলাদেশি ফোন নম্বর দিন (01XXXXXXXXX)',
        'error'
      );
      return;
    }

    const text = encodeURIComponent(
      `Hello ${siteConfig.siteName || 'Alpha Tech'}! Customer Message:\nName: ${name || 'Customer'}\nPhone: ${cleanedPhone}\nTopic: ${subject || 'General Inquiry'}\nMessage: ${message || '-'}`
    );
    const link = document.createElement('a');
    link.href = `${waHref}?text=${text}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast(
      language === 'en'
        ? 'Opening WhatsApp with your inquiry. Our team will respond shortly!'
        : 'হোয়াটসঅ্যাপে আপনার বার্তা পাঠানো হচ্ছে। আমাদের টিম দ্রুত যোগাযোগ করবে!',
      'success'
    );

    setName('');
    setPhone('');
    setSubject('');
    setMessage('');
  };

  return (
    <div className={`min-h-screen bg-[#F8FAFC] pb-20 ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Header Banner */}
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
            <Phone size={14} className="shrink-0" />
            <span>
              {language === 'en'
                ? contact?.badgeText || 'Direct Customer & Technical Helpline'
                : contact?.badgeText_bn || 'সরাসরি কাস্টমার ও টেকনিক্যাল হেল্পলাইন'}
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-4">
            {language === 'en'
              ? contact?.heroTitle || 'Contact Alpha Tech'
              : contact?.heroTitle_bn || 'যোগাযোগ ও সাপোর্ট'}
          </h1>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl leading-relaxed">
            {language === 'en' ? contact?.heroSubtitle || '' : contact?.heroSubtitle_bn || ''}
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
          {/* Left: Contact Info Cards */}
          <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-5">
            <div className="card-surface p-5 sm:p-7 flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-sky-50 text-[#2563EB] border border-[#38BDF8]/30 flex items-center justify-center shrink-0">
                <MapPin size={22} />
              </div>
              <div>
                <h4 className="font-bold text-sm sm:text-base text-[#0F172A] mb-1">
                  {language === 'en'
                    ? contact?.addressTitle || 'Physical Store & Repair Lab'
                    : contact?.addressTitle_bn || 'শোরুম ও সার্ভিসিং ল্যাব'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {language === 'en' ? siteConfig.address : siteConfig.address_bn || siteConfig.address}
                </p>
                <p className="text-[11px] text-[#2563EB] font-semibold mt-1">
                  {language === 'en'
                    ? contact?.addressNote || 'Near 100 Feet Natun Bazar Bridge'
                    : contact?.addressNote_bn || '১০০ ফিট নতুন বাজার ব্রিজ সংলগ্ন'}
                </p>
              </div>
            </div>

            <div className="card-surface p-5 sm:p-7 flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#0F172A] text-[#38BDF8] flex items-center justify-center shrink-0">
                <Phone size={22} />
              </div>
              <div>
                <h4 className="font-bold text-sm sm:text-base text-[#0F172A] mb-1">
                  {language === 'en' ? 'Direct Phone & Hotlines' : 'সরাসরি ফোন ও হটলাইন'}
                </h4>
                <div className="space-y-1 text-xs text-slate-700 tabular-nums">
                  {contact?.salesPhone && (
                    <p>
                      <a
                        href={`tel:${contact.salesPhone.replace(/[^0-9+]/g, '')}`}
                        className="hover:text-[#2563EB] font-bold"
                      >
                        {contact.salesPhone}
                      </a>{' '}
                      ({contact.salesLabel || 'Sales & Inquiries'})
                    </p>
                  )}
                  {contact?.labPhone && (
                    <p>
                      <a
                        href={`tel:${contact.labPhone.replace(/[^0-9+]/g, '')}`}
                        className="hover:text-[#2563EB] font-bold"
                      >
                        {contact.labPhone}
                      </a>{' '}
                      ({contact.labLabel || 'Technical Lab'})
                    </p>
                  )}
                  {contact?.carePhone && (
                    <p>
                      <a
                        href={`tel:${contact.carePhone.replace(/[^0-9+]/g, '')}`}
                        className="hover:text-[#2563EB] font-bold"
                      >
                        {contact.carePhone}
                      </a>{' '}
                      ({contact.careLabel || 'Customer Care'})
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="card-surface p-5 sm:p-7 flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#1E3A8A] border border-blue-100 flex items-center justify-center shrink-0">
                <MessageSquare size={22} />
              </div>
              <div>
                <h4 className="font-bold text-sm sm:text-base text-[#0F172A] mb-1">
                  {language === 'en' ? 'Instant WhatsApp Chat' : 'হোয়াটসঅ্যাপ হেল্পলাইন'}
                </h4>
                <p className="text-xs text-slate-600 mb-3 leading-relaxed">
                  {language === 'en'
                    ? 'Chat directly with certified engineers for quick diagnostic advice and quotes.'
                    : 'ছবি বা স্পেক্স পাঠিয়ে তাৎক্ষণিক পরামর্শ পেতে হোয়াটসঅ্যাপে মেসেজ দিন।'}
                </p>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({ variant: 'primary', size: 'sm' })}
                >
                  <MessageSquare size={14} />
                  <span>{language === 'en' ? 'Start WhatsApp Chat' : 'চ্যাট শুরু করুন'}</span>
                </a>
              </div>
            </div>

            <div className="card-surface p-5 sm:p-7 flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-sky-50 text-[#2563EB] border border-[#38BDF8]/30 flex items-center justify-center shrink-0">
                <Clock size={22} />
              </div>
              <div>
                <h4 className="font-bold text-sm sm:text-base text-[#0F172A] mb-1">
                  {language === 'en' ? 'Operating Hours' : 'কার্যকাল ও সময়সূচী'}
                </h4>
                <p className="text-xs text-slate-600">
                  <strong>{language === 'en' ? 'Open 7 Days a Week:' : 'সপ্তাহের ৭ দিন খোলা:'}</strong>{' '}
                  {language === 'en'
                    ? contact?.hoursMain || '10:00 AM - 10:00 PM'
                    : contact?.hoursMain_bn || 'সকাল ১০:০০ - রাত ১০:০০'}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {language === 'en'
                    ? contact?.hoursNote || 'Friday open after Juma prayers.'
                    : contact?.hoursNote_bn || 'শুক্রবার জুমার নামাজের পর শোরুম খোলা থাকে।'}
                </p>
              </div>
            </div>
          </div>

          {/* Right: Inquiry Form */}
          <div className="lg:col-span-7">
            <div className="card-surface p-5 sm:p-8 lg:p-10">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] bg-sky-50 border border-[#38BDF8]/30 px-3 py-1 rounded-full">
                {language === 'en' ? 'Send Us an Inquiry' : 'বার্তা পাঠান'}
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] mt-3 mb-2">
                {language === 'en' ? 'How Can We Assist Your Tech Needs?' : 'আমরা আপনাকে কীভাবে সহায়তা করতে পারি?'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mb-6">
                {language === 'en'
                  ? 'Fill out the form below and our team will get back to you with specs, price quotes, or diagnostic recommendations.'
                  : 'নিচের ফর্মটি পূরণ করে পাঠান, আমাদের প্রতিনিধি দ্রুত আপনার সাথে যোগাযোগ করবেন।'}
              </p>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormInput
                    id="contact-name"
                    name="name"
                    label={language === 'en' ? 'Your Full Name' : 'আপনার পূর্ণ নাম'}
                    placeholder="e.g. Tanvir Ahmed"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <FormInput
                    id="contact-phone"
                    name="phone"
                    type="tel"
                    required
                    label={language === 'en' ? 'Phone Number' : 'ফোন নম্বর'}
                    placeholder="017XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <FormInput
                  id="contact-subject"
                  name="subject"
                  label={language === 'en' ? 'Topic / Product / Repair Inquiry' : 'বিষয় বা পণ্যের নাম'}
                  placeholder="e.g. PC Build Consultation, RTX 4060 Stock, Laptop Motherboard Short Repair"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />

                <FormTextarea
                  id="contact-message"
                  name="message"
                  rows={4}
                  label={language === 'en' ? 'Your Message & Details' : 'বিস্তারিত বিবরণ'}
                  placeholder="Describe your requirement, budget, or device problem..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />

                <Button type="submit" variant="primary" size="lg" leftIcon={<Send size={16} />} className="w-full sm:w-auto">
                  {language === 'en' ? 'Send Message via WhatsApp' : 'মেসেজ পাঠান'}
                </Button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

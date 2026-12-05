import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Lock, User, Phone, MapPin, Eye, EyeOff, Mail, KeyRound, ArrowLeft, AlertCircle } from 'lucide-react';
import { useAuth, AuthModalMode } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { apiFetch } from '@/lib/apiClient';
import { Button, IconButton, FormInput } from '@/components/ui';

interface AuthModalProps {
  initialMode?: AuthModalMode;
  initialResetToken?: string;
}

export default function AuthModal({ initialMode, initialResetToken: propResetToken }: AuthModalProps) {
  const {
    isAuthModalOpen,
    authModalMode,
    initialResetToken: ctxResetToken,
    closeAuthModal,
    login: backendLogin,
    register: backendRegister,
  } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [authMode, setAuthMode] = useState<AuthModalMode>('auth');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { language, t } = useLanguage();
  const { showToast } = useToast();

  // form state
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const resolvedMode = initialMode ?? authModalMode;
    const resolvedToken = propResetToken ?? ctxResetToken;
    if (resolvedMode) {
      setAuthMode(resolvedMode);
    }
    if (resolvedToken) {
      setResetToken(resolvedToken);
    }
  }, [isAuthModalOpen, initialMode, authModalMode, propResetToken, ctxResetToken]);

  const validatePhone = (p: string) => /^01[3-9]\d{8}$/.test(p);
  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);

  const handleClose = () => {
    setAuthMode('auth');
    setIsLogin(true);
    setPassword('');
    setNewPassword('');
    setShowPassword(false);
    setResetToken('');
    setError('');
    closeAuthModal();
  };

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthModalOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedAddress = address.trim();

    if (!validateEmail(trimmedEmail)) {
      setError(
        language === 'en'
          ? 'Please enter a valid email address.'
          : 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।'
      );
      return;
    }

    if (!isLogin) {
      if (!validatePhone(trimmedPhone)) {
        setError(
          language === 'en'
            ? 'Enter a valid Bangladeshi phone number (e.g. 01712345678)'
            : 'একটি ভ্যালিড বাংলাদেশী ফোন নম্বর দিন (যেমন: 01712345678)'
        );
        return;
      }
      if (!trimmedAddress) {
        setError(
          language === 'en'
            ? 'Please enter your delivery address.'
            : 'অনুগ্রহ করে আপনার ঠিকানা লিখুন।'
        );
        return;
      }
    }

    setLoading(true);

    try {
      if (isLogin) {
        await backendLogin(trimmedEmail, password);
      } else {
        await backendRegister(name.trim(), trimmedEmail, password, trimmedPhone, trimmedAddress);
      }
      handleClose();
    } catch (err: any) {
      let msg = err?.message || 'Authentication failed';
      if (msg.includes('Invalid credentials')) {
        msg = language === 'en' ? 'Incorrect credentials. Please check and try again.' : 'ভুল তথ্য দেওয়া হয়েছে। আবার চেষ্টা করুন।';
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!validateEmail(trimmedEmail)) {
      setError(
        language === 'en'
          ? 'Please enter a valid registered email address.'
          : 'অনুগ্রহ করে আপনার নিবন্ধিত ইমেইল ঠিকানা দিন।'
      );
      return;
    }

    setLoading(true);
    try {
      await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedEmail }),
      });
      showToast(
        language === 'en'
          ? 'If an active account exists for this email, reset instructions have been sent.'
          : 'এই ইমেইলে সক্রিয় অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেট নির্দেশনা পাঠানো হয়েছে।',
        'success'
      );
      setAuthMode('reset');
    } catch (err: any) {
      setError(err?.message || 'Failed to request password reset');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!resetToken.trim() || newPassword.length < 8) {
      setError(
        language === 'en'
          ? 'Enter your reset token and a new password (min 8 characters).'
          : 'রিসেট টোকেন এবং কমপক্ষে ৮ অক্ষরের নতুন পাসওয়ার্ড দিন।'
      );
      return;
    }

    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      showToast(
        language === 'en'
          ? 'Password reset successful! You can now log in.'
          : 'পাসওয়ার্ড সফলভাবে রিসেট হয়েছে! এখন লগইন করুন।',
        'success'
      );
      setPassword('');
      setNewPassword('');
      setResetToken('');
      setAuthMode('auth');
      setIsLogin(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  const titleText =
    authMode === 'forgot'
      ? (language === 'en' ? 'Reset Password' : 'পাসওয়ার্ড রিসেট')
      : authMode === 'reset'
        ? (language === 'en' ? 'Set New Password' : 'নতুন পাসওয়ার্ড দিন')
        : isLogin
          ? t('welcome_back')
          : t('create_account');

  return (
    <AnimatePresence>
      {isAuthModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[250] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 bg-slate-900/65 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-md bg-white border border-slate-200/80 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden font-sans ${language === 'bn' ? 'font-bn' : ''}`}
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 bg-blue-50 border border-blue-100 rounded-xl text-[#2563EB] flex items-center justify-center shrink-0">
                  <Lock size={20} />
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] truncate">
                  {titleText}
                </h2>
              </div>
              <IconButton
                variant="ghost"
                size="sm"
                aria-label="Close authentication modal"
                onClick={handleClose}
              >
                <X size={18} />
              </IconButton>
            </div>

            {/* Content */}
            <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto custom-scrollbar">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold mb-5 flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {authMode === 'forgot' ? (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    {language === 'en'
                      ? 'Enter your account email to generate a password reset token.'
                      : 'পাসওয়ার্ড রিসেট টোকেন পেতে আপনার অ্যাকাউন্টের ইমেইল ঠিকানা দিন।'}
                  </p>
                  <FormInput
                    leftAdornment={<Mail size={16} />}
                    placeholder={language === 'en' ? 'Email address' : 'ইমেইল ঠিকানা'}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="primary" size="lg" fullWidth loading={loading}>
                    {language === 'en' ? 'Send Reset Token' : 'রিসেট টোকেন পাঠান'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    fullWidth
                    leftIcon={<ArrowLeft size={14} />}
                    onClick={() => { setAuthMode('auth'); setError(''); }}
                  >
                    {language === 'en' ? 'Back to Login' : 'লগইনে ফিরে যান'}
                  </Button>
                </form>
              ) : authMode === 'reset' ? (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    {language === 'en'
                      ? 'Enter the password reset token from your email and choose a new password.'
                      : 'আপনার ইমেইলে প্রাপ্ত রিসেট টোকেন এবং নতুন পাসওয়ার্ড দিন।'}
                  </p>
                  <FormInput
                    leftAdornment={<KeyRound size={16} />}
                    placeholder={language === 'en' ? 'Reset Token' : 'রিসেট টোকেন'}
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    required
                  />
                  <FormInput
                    leftAdornment={<Lock size={16} />}
                    placeholder={language === 'en' ? 'New password (min 8 chars)' : 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)'}
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="primary" size="lg" fullWidth loading={loading}>
                    {language === 'en' ? 'Update Password' : 'পাসওয়ার্ড আপডেট করুন'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    fullWidth
                    leftIcon={<ArrowLeft size={14} />}
                    onClick={() => { setAuthMode('auth'); setError(''); }}
                  >
                    {language === 'en' ? 'Back to Login' : 'লগইনে ফিরে যান'}
                  </Button>
                </form>
              ) : (
                <>
                  <form onSubmit={handleSubmit} className="space-y-3.5">
                    {!isLogin && (
                      <FormInput
                        leftAdornment={<User size={16} />}
                        placeholder={t('full_name')}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    )}

                    <FormInput
                      leftAdornment={<Mail size={16} />}
                      placeholder={language === 'en' ? 'Email address' : 'ইমেইল ঠিকানা'}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />

                    {!isLogin && (
                      <>
                        <FormInput
                          leftAdornment={<Phone size={16} />}
                          placeholder={t('phone_number') + ' (01XXXXXXXXX)'}
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          required
                        />
                        <FormInput
                          leftAdornment={<MapPin size={16} />}
                          placeholder={t('address')}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          required
                        />
                      </>
                    )}

                    <div className="relative">
                      <FormInput
                        leftAdornment={<Lock size={16} />}
                        placeholder={t('password')}
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-11"
                        required
                      />
                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </IconButton>
                    </div>

                    {isLogin && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => { setError(''); setAuthMode('forgot'); }}
                          className="text-xs font-bold text-[#2563EB] hover:text-[#1E3A8A] transition-colors cursor-pointer"
                        >
                          {t('forgot_password')}
                        </button>
                      </div>
                    )}

                    <Button type="submit" variant="primary" size="lg" fullWidth loading={loading}>
                      {isLogin ? t('login') : t('sign_up')}
                    </Button>
                  </form>

                  <div className="mt-6 text-center pt-5 border-t border-slate-100">
                    <p className="text-slate-500 text-xs font-semibold">
                      {isLogin
                        ? (language === 'en' ? "Don't have an account? " : 'অ্যাকাউন্ট নেই? ')
                        : (language === 'en' ? 'Already have an account? ' : 'অ্যাকাউন্ট আছে? ')}
                      <button
                        type="button"
                        onClick={() => { setIsLogin(!isLogin); setError(''); }}
                        className="text-[#2563EB] font-bold hover:underline ml-1 cursor-pointer"
                      >
                        {isLogin ? t('sign_up') : t('log_in')}
                      </button>
                    </p>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

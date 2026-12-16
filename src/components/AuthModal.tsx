import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserProfile,
  loginWithEmail,
  registerCitizenWithEmail,
} from '../lib/caseService';
import type { Lang } from '../lib/i18n';
import { BD_DISTRICTS, type UserRole } from '../types/legalbd';
import { JurisConnectLogo } from './OfficialEmblems';

interface AuthModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onAuthenticated: (role: UserRole) => void;
}

function formatFirebaseAuthError(err: unknown, lang: Lang): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return lang === 'bn'
      ? 'ফায়ারবেস কনসোলে Email/Password সাইন-ইন পদ্ধতি এখনো চালু করা হয়নি (Authentication > Sign-in method)।'
      : 'Email/Password Sign-In is not enabled yet in Firebase Console (Authentication > Sign-in method > Enable Email/Password).';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return lang === 'bn'
      ? 'এই ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে সাইন ইন করুন।'
      : 'An account with this email already exists. Please sign in instead.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return lang === 'bn'
      ? 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।'
      : 'Invalid email or password. Please check your credentials and try again.';
  }
  if (raw.includes('auth/weak-password')) {
    return lang === 'bn'
      ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
      : 'Password must be at least 6 characters long.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return lang === 'bn'
      ? `ডোমেইনটি (${host}) এখনো Firebase Authorized Domains-এ যোগ করা হয়নি। Firebase Console > Authentication > Settings > Authorized domains-এ গিয়ে এই ডোমেইনটি যোগ করুন।`
      : `Domain "${host}" is not yet in Firebase Authorized Domains. Add it under Firebase Console > Authentication > Settings > Authorized domains.`;
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return lang === 'bn' ? 'গুগল সাইন-ইন পপআপ বন্ধ করা হয়েছে।' : 'Google sign-in popup was closed.';
  }
  return raw;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  lang,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [district, setDistrict] = useState<string>('Dhaka');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading && !googleLoading) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, googleLoading, onClose]);

  if (!open) return null;

  const isBn = lang === 'bn';

  const demoAccounts: ReadonlyArray<{ role: string; email: string }> = [
    { role: 'Citizen', email: 'citizen@gmail.com' },
    { role: 'UDC', email: 'udc@gmail.com' },
    { role: 'DLAO', email: 'dlao@gmail.com' },
    { role: 'Lawyer', email: 'lawyer@gmail.com' },
    { role: 'Chairman', email: 'chairman@gmail.com' },
    { role: 'Case Support', email: 'case@gmail.com' },
    { role: 'Mediator', email: 'mediator@gmail.com' },
    { role: 'Admin', email: 'admin@gmail.com' },
  ];

  const handleSelectDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('12345678');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      if (mode === 'signin') {
        const profile = await loginWithEmail({
          name,
          email,
          password,
          district,
        });
        onAuthenticated(profile.role);
        onClose();
      } else {
        const profile = await registerCitizenWithEmail({
          name,
          email,
          password,
          district,
        });
        onAuthenticated(profile.role);
        onClose();
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, lang));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await ensureUserProfile(cred.user);
      onAuthenticated(profile.role);
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, lang));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      data-auth-modal="true"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl shadow-2xl overflow-hidden my-auto font-sans">
        {/* Modal Header */}
        <div className="bg-[#0A2218] text-white px-4 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-3 border-b border-[#224A38]">
          <div className="flex items-center gap-3 min-w-0">
            <JurisConnectLogo className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <h2 id="auth-modal-title" className="text-base sm:text-lg font-bold tracking-tight font-sans truncate">
                {mode === 'signin'
                  ? isBn
                    ? 'JurisConnect সাইন ইন'
                    : 'Sign In to JurisConnect'
                  : isBn
                    ? 'নাগরিক অ্যাকাউন্ট তৈরি করুন'
                    : 'Create Citizen Account'}
              </h2>
              <p className="text-xs text-[#F4C44E] truncate">
                {isBn
                  ? 'নিরাপদ আইনি সেবা অ্যাক্সেস'
                  : 'Secure Legal Aid Portal Access'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg text-[#FDE68A] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* Try Demo Accounts */}
          {mode === 'signin' && (
            <div className="bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl p-3 space-y-2">
              <div className="text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                Try Demo Accounts
              </div>
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-1.5">
                {demoAccounts.map((account) => {
                  const active = email.toLowerCase() === account.email.toLowerCase();
                  return (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => handleSelectDemoAccount(account.email)}
                      className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#146B47] text-white border-[#146B47]'
                          : 'bg-white dark:bg-[#0E241A] text-[#11291D] dark:text-[#F7F4E8] border-[#DFD8BA] dark:border-[#2D5D46] hover:border-[#C58B12]'
                      }`}
                    >
                      <span className="block text-[11px] font-semibold truncate">
                        {account.role}
                      </span>
                      <span
                        className={`block text-[10px] font-mono truncate ${
                          active ? 'text-[#FDE68A]' : 'text-[#5E6D55] dark:text-[#D5E2D4]/75'
                        }`}
                      >
                        {account.email}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE2] dark:bg-[#153326] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white dark:bg-[#0E241A] text-[#11291D] dark:text-white shadow-xs'
                  : 'text-[#3C5242] dark:text-[#D5E2D4]/80 hover:text-[#11291D]'
              }`}
            >
              {isBn ? 'সাইন ইন' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white dark:bg-[#0E241A] text-[#11291D] dark:text-white shadow-xs'
                  : 'text-[#3C5242] dark:text-[#D5E2D4]/80 hover:text-[#11291D]'
              }`}
            >
              {isBn ? 'নাগরিক নিবন্ধন / সাইন আপ' : 'Citizen Sign Up'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name Field */}
            <div>
              <label className="block text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] mb-1.5">
                {isBn ? 'পূর্ণ নাম' : 'Full Name'}{' '}
                {mode === 'signin' && (
                  <span className="font-normal text-[#5E6D55] dark:text-[#D5E2D4]/65">
                    ({isBn ? 'ঐচ্ছিক' : 'optional on sign in'})
                  </span>
                )}
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#5E6D55] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required={mode === 'signup'}
                  minLength={mode === 'signup' ? 2 : undefined}
                  maxLength={120}
                  placeholder={isBn ? 'যেমন: আমেনা বেগম' : 'e.g., Amena Begum'}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl focus:outline-none focus:border-[#146B47] dark:text-white"
                />
              </div>
            </div>

            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] mb-1.5">
                {isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#5E6D55] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  maxLength={160}
                  placeholder="name@example.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl focus:outline-none focus:border-[#146B47] dark:text-white"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] mb-1.5">
                {isBn ? 'পাসওয়ার্ড' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#5E6D55] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
                  className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl focus:outline-none focus:border-[#146B47] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5E6D55] hover:text-[#11291D] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* District & Read-Only Citizen Account Type on Registration */}
            {mode === 'signup' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] mb-1.5">
                    {isBn ? 'জেলা' : 'District'}
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#146B47] dark:text-[#F4C44E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-xs font-medium bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl focus:outline-none focus:border-[#146B47] dark:text-white"
                    >
                      {BD_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 bg-[#FEF7DE] dark:bg-[#153326] border border-[#E7CF86] dark:border-[#2D5D46] rounded-xl p-3 text-xs text-[#11291D] dark:text-[#F7F4E8]">
                  <ShieldCheck className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {isBn
                        ? 'অ্যাকাউন্টের ধরন: নাগরিক (আবেদনকারী)'
                        : 'Account Type: Citizen (Applicant)'}
                    </p>
                    <p className="text-[11px] text-[#3C5242] dark:text-[#D5E2D4]/80 mt-0.5">
                      {isBn
                        ? 'DLAO, প্যানেল আইনজীবী, মধ্যস্থতাকারী বা ইউডিসি ভূমিকা শুধুমাত্র অ্যাডমিনিস্ট্রেটর কর্তৃক বরাদ্দ করা হয়।'
                        : 'DLAO, Panel Lawyer, Mediator, Case Support, UDC, and Chairman roles are provisioned exclusively by an Administrator.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="text-xs text-[#B91C1C] dark:text-rose-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : null}
              <span>
                {loading
                  ? isBn
                    ? 'অপেক্ষা করুন...'
                    : 'Please wait...'
                  : mode === 'signin'
                    ? isBn
                      ? 'সাইন ইন করুন'
                      : 'Sign In'
                    : isBn
                      ? 'নাগরিক অ্যাকাউন্ট তৈরি করুন'
                      : 'Create Citizen Account'}
              </span>
            </button>
          </form>

          {/* Divider + Google Quick Sign In */}
          <div className="space-y-3">
            <div className="relative flex items-center">
              <div className="grow border-t border-[#DFD8BA] dark:border-[#224A38]" />
              <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#5E6D55] dark:text-[#D5E2D4]/65">
                {isBn ? 'অথবা' : 'or'}
              </span>
              <div className="grow border-t border-[#DFD8BA] dark:border-[#224A38]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading || googleLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] bg-[#FAF8F0] dark:bg-[#153326] hover:bg-[#F2EFE2] dark:hover:bg-[#1D4231] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {googleLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isBn ? 'গুগল দিয়ে সাইন ইন করুন' : 'Continue with Google'}</span>
            </button>
          </div>

          {/* Dedicated Registration / Sign In Prompt Directly Below the Form */}
          <div className="pt-3 border-t border-[#DFD8BA] dark:border-[#224A38] text-center">
            {mode === 'signin' ? (
              <div className="space-y-2">
                <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80">
                  {isBn ? 'নতুন ব্যবহারকারী?' : "Don't have a JurisConnect account yet?"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg('');
                  }}
                  className="w-full py-2 px-4 text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E] bg-[#FEF7DE] dark:bg-[#153326] hover:bg-[#F7E8B6] dark:hover:bg-[#1D4231] border border-[#E7CF86] dark:border-[#2D5D46] rounded-xl transition-colors cursor-pointer"
                >
                  {isBn ? 'নাগরিক নিবন্ধন ফর্ম খুলুন' : 'Open Citizen Registration Form'}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80">
                  {isBn ? 'ইতিমধ্যেই অ্যাকাউন্ট আছে?' : 'Already registered with JurisConnect?'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                  }}
                  className="text-xs font-semibold text-[#146B47] dark:text-[#F4C44E] hover:underline cursor-pointer"
                >
                  {isBn ? 'সাইন ইন ফর্মে ফিরে যান' : 'Back to Sign In Form'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

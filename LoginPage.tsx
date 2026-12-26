import { Lock, Monitor, Moon, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { Lang } from '../lib/i18n';
import { btnPrimaryCls, inputCls, labelCls, NoticeBanner } from '../components/ui';

export interface AuthUserInfo {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role_id: number;
  role_name: string;
  doctor_id: number | null;
  permissions: string[];
}

interface LoginPageProps {
  setupNeeded: boolean;
  clinicName: string;
  clinicNameUr: string;
  lang: Lang;
  dark: boolean;
  onToggleLang: () => void;
  onToggleDark: () => void;
  onSuccess: (user: AuthUserInfo) => void;
  onOpenDisplay: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  setupNeeded,
  clinicName,
  clinicNameUr,
  lang,
  dark,
  onToggleLang,
  onToggleDark,
  onSuccess,
  onOpenDisplay,
}) => {
  const [username, setUsername] = useState(setupNeeded ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [fullName, setFullName] = useState('MD Muhammad Kamran');
  const [email, setEmail] = useState('paksoft497@gmail.com');
  const [clinicTitle, setClinicTitle] = useState(clinicName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (setupNeeded) {
      if (password.length < 8) {
        setError(lang === 'ur' ? 'پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے۔' : 'Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPass) {
        setError(lang === 'ur' ? 'دونوں پاس ورڈ مماثل نہیں ہیں۔' : 'Passwords do not match.');
        return;
      }
    }
    setBusy(true);
    try {
      const endpoint = setupNeeded ? '/api/auth/setup' : '/api/auth/login';
      const body = setupNeeded
        ? { fullName, username, email, password, clinicName: clinicTitle }
        : { username, password };
      const res = await apiRequest<{ token: string; user: AuthUserInfo }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      {/* Left Brand / Clinic Reception Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden bg-slate-900 text-white">
        <img
          src="/src/assets/images/clinic_reception_hero_1798061470590.jpg"
          alt="Modern clinic reception and waiting lounge"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/55 to-blue-950/60" />

        <div className="relative z-10 flex items-center gap-3 p-10">
          <img
            src="/src/assets/images/paksoft_clinic_logo_1798061469509.jpg"
            alt="PakSoft Clinic Logo"
            referrerPolicy="no-referrer"
            className="h-11 w-11 rounded-lg object-cover border border-white/20"
          />
          <div>
            <p className="text-lg font-semibold tracking-tight leading-tight">
              {lang === 'ur' ? clinicNameUr : clinicName}
            </p>
            <p className="text-xs text-blue-200">PakSoft Computers · MD Muhammad Kamran</p>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight [text-wrap:balance]">
            {lang === 'ur'
              ? 'مکمل آف لائن اور لوکل نیٹ ورک کلینک مینجمنٹ سسٹم'
              : 'Offline-first healthcare ERP built for modern clinics.'}
          </h1>
          <p className="mt-4 text-sm text-slate-200 leading-relaxed">
            {lang === 'ur'
              ? 'مریضوں کا ریکارڈ، اردو اور انگلش خواتین کی آواز میں ٹوکن کالنگ، لائیو ٹی وی ڈسپلے، نسخہ جات، فارمیسی، لیبارٹری، بلنگ اور اسٹاف مینجمنٹ — انٹرنیٹ کے بغیر۔'
              : 'Manage patients, doctor queues, bilingual Urdu & English female voice token calling, live TV waiting room screens, digital prescriptions, pharmacy stock, laboratory results, billing, and HR directly over your clinic LAN.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-blue-100">
            <span>Local SQLite Database</span>
            <span aria-hidden="true">·</span>
            <span>Real-Time LAN Token Sync</span>
            <span aria-hidden="true">·</span>
            <span>Desktop &amp; Android Ready</span>
          </div>
        </div>
      </div>

      {/* Right Authentication / First-Run Claim Panel */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/src/assets/images/paksoft_clinic_logo_1798061469509.jpg"
              alt="PakSoft"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover"
            />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? clinicNameUr : clinicName}
            </span>
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenDisplay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{lang === 'ur' ? 'ٹی وی ڈسپلے' : 'TV Display'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'ur' ? 'English' : 'اردو'}
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">
              <Lock className="h-3.5 w-3.5" />
              <span>
                {setupNeeded
                  ? lang === 'ur'
                    ? 'ابتدائی ایڈمن سیٹ اپ'
                    : 'First-Run Administrator Setup'
                  : lang === 'ur'
                    ? 'محفوظ کلینک لاگ ان'
                    : 'Authorized Clinic Access'}
              </span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {setupNeeded
                ? lang === 'ur'
                  ? 'سپر ایڈمن اکاؤنٹ بنائیں'
                  : 'Create Super Admin Account'
                : lang === 'ur'
                  ? 'اپنے اکاؤنٹ میں لاگ ان کریں'
                  : 'Sign in to Clinic ERP'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {setupNeeded
                ? lang === 'ur'
                  ? 'پہلی بار سسٹم استعمال کرنے پر اپنا محفوظ ایڈمن پاس ورڈ مقرر کریں۔'
                  : 'Set your clinic name and Super Administrator password to lock and initialize the local database.'
                : lang === 'ur'
                  ? 'مریضوں، ٹوکنز اور کلینک ریکارڈز تک رسائی کے لیے لاگ ان کریں۔'
                  : 'Enter your assigned clinic username and password to continue.'}
            </p>
          </div>

          {error && (
            <div className="mb-4">
              <NoticeBanner kind="error" message={error} onDismiss={() => setError('')} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {setupNeeded && (
              <>
                <div>
                  <label className={labelCls}>{lang === 'ur' ? 'کلینک کا نام' : 'Clinic Name'}</label>
                  <input
                    className={inputCls}
                    value={clinicTitle}
                    onChange={(e) => setClinicTitle(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>{lang === 'ur' ? 'مالک / ایڈمن کا پورا نام' : 'Administrator Full Name'}</label>
                  <input
                    className={inputCls}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>{lang === 'ur' ? 'ای میل' : 'Email Address'}</label>
                  <input
                    type="email"
                    className={inputCls}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </>
            )}

            <div>
              <label className={labelCls}>{lang === 'ur' ? 'یوزر نیم' : 'Username'}</label>
              <input
                className={inputCls}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="admin"
                required
              />
            </div>

            <div>
              <label className={labelCls}>{lang === 'ur' ? 'پاس ورڈ' : 'Password'}</label>
              <input
                type="password"
                className={inputCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={setupNeeded ? 'new-password' : 'current-password'}
                placeholder={setupNeeded ? 'Minimum 8 characters' : 'Enter password'}
                required
              />
            </div>

            {setupNeeded && (
              <div>
                <label className={labelCls}>{lang === 'ur' ? 'پاس ورڈ کی تصدیق' : 'Confirm Password'}</label>
                <input
                  type="password"
                  className={inputCls}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
            )}

            <button type="submit" disabled={busy} className={`${btnPrimaryCls} w-full h-11`}>
              {busy
                ? lang === 'ur'
                  ? 'براہ کرم انتظار کریں...'
                  : 'Verifying...'
                : setupNeeded
                  ? lang === 'ur'
                    ? 'سسٹم فعال کریں اور شروع کریں'
                    : 'Initialize & Launch Clinic ERP'
                  : lang === 'ur'
                    ? 'لاگ ان کریں'
                    : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          PakSoft Computers · Owner: MD Muhammad Kamran · Local-First Edition
        </p>
      </div>
    </div>
  );
};

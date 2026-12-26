import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  CreditCard,
  Download,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Monitor,
  Moon,
  Pill,
  Settings,
  Stethoscope,
  Sun,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { PWAInstallButton } from './components/PWAInstallButton';
import { apiRequest, downloadAuthedFile, setAuthToken, setUnauthorizedHandler } from './lib/api';
import { type Lang, t } from './lib/i18n';
import { useOnlineStatus } from './lib/usePWAInstall';
import type { VoiceConfig } from './lib/voice';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { BillingPage } from './pages/BillingPage';
import { ConsultationsPage } from './pages/ConsultationsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { DoctorsPage } from './pages/DoctorsPage';
import { HRPage } from './pages/HRPage';
import { LabPage } from './pages/LabPage';
import { type AuthUserInfo, LoginPage } from './pages/LoginPage';
import { MessagesPage } from './pages/MessagesPage';
import { PatientsPage } from './pages/PatientsPage';
import { PharmacyPage } from './pages/PharmacyPage';
import { PrescriptionsPage } from './pages/PrescriptionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TokenDisplayPage } from './pages/TokenDisplayPage';
import { TokensPage } from './pages/TokensPage';

interface AuthStatus {
  setupNeeded: boolean;
  clinicName: string;
  clinicNameUr: string;
  currency: string;
  language: Lang;
  themeMode: 'light' | 'dark';
}

export default function App() {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<AuthUserInfo | null>(null);
  const [page, setPage] = useState<string>(() =>
    window.location.pathname === '/display' ? 'display' : 'dashboard'
  );
  const [lang, setLang] = useState<Lang>('en');
  const [dark, setDark] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [currency, setCurrency] = useState('PKR');
  const [clinicName, setClinicName] = useState('PakSoft Medical Center');
  const [clinicNameUr, setClinicNameUr] = useState('پاک سافٹ میڈیکل سینٹر');
  const [voiceConfig, setVoiceConfig] = useState<VoiceConfig>({
    enabled: true,
    language: 'both',
    voiceName: '',
    rate: 0.92,
    volume: 1,
    repeat: 2,
    chime: true,
    templateEn: 'Token Number {TOKEN}, {PATIENT}, Room Number {ROOM}, please go to {DOCTOR}.',
    templateUr: 'ٹوکن نمبر {TOKEN}، {PATIENT}، {DOCTOR} کے کمرہ نمبر {ROOM} میں تشریف لے جائیں۔',
  });
  const isOnline = useOnlineStatus();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
    });
    apiRequest<AuthStatus>('/api/auth/status')
      .then((res) => {
        setStatus(res);
        setClinicName(res.clinicName);
        setClinicNameUr(res.clinicNameUr);
        setCurrency(res.currency || 'PKR');
        if (res.language === 'ur') setLang('ur');
        if (res.themeMode === 'dark') setDark(true);
      })
      .catch(() => {
        setStatus({
          setupNeeded: false,
          clinicName: 'PakSoft Medical Center',
          clinicNameUr: 'پاک سافٹ میڈیکل سینٹر',
          currency: 'PKR',
          language: 'en',
          themeMode: 'light',
        });
      });
  }, []);

  // Load persisted clinic voice & branding settings once authenticated
  useEffect(() => {
    if (!user) return;
    apiRequest<{ settings: Record<string, string> }>('/api/settings')
      .then(({ settings }) => {
        if (settings.clinic_name) setClinicName(settings.clinic_name);
        if (settings.clinic_name_ur) setClinicNameUr(settings.clinic_name_ur);
        if (settings.currency) setCurrency(settings.currency);
        setVoiceConfig({
          enabled: settings.voice_enabled !== 'false',
          language: (settings.voice_language as VoiceConfig['language']) || 'both',
          voiceName: settings.voice_name || '',
          rate: Number(settings.voice_rate || 0.92),
          volume: Number(settings.voice_volume || 1),
          repeat: Number(settings.voice_repeat || 2),
          chime: settings.voice_chime !== 'false',
          templateEn: settings.voice_template_en,
          templateUr: settings.voice_template_ur,
        });
      })
      .catch(() => {});
  }, [user]);

  // Real-time WebSocket listener to keep dashboard & queue synced across LAN devices
  useEffect(() => {
    if (!user || page === 'display') return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;
    const connect = () => {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data) as { type: string };
          if (msg.type === 'display:refresh' || msg.type === 'token:announce') {
            setRefreshTick((n) => n + 1);
          }
        } catch {
          // Ignore invalid frame
        }
      };
      ws.onclose = () => {
        if (active) timer = setTimeout(connect, 4000);
      };
    };
    connect();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [user, page]);

  const navigate = useCallback((next: string) => {
    setPage(next);
    setDrawerOpen(false);
    if (next === 'display') {
      window.history.pushState({}, '', '/display');
    } else if (window.location.pathname === '/display') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const canAccess = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.permissions.includes('*')) return true;
      return user.permissions.includes(perm) || user.permissions.includes(`${perm}_view`);
    },
    [user]
  );

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
  };

  if (page === 'display') {
    return <TokenDisplayPage onBack={() => navigate('dashboard')} />;
  }

  if (!status) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading PakSoft Clinic ERP...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        setupNeeded={status.setupNeeded}
        clinicName={clinicName}
        clinicNameUr={clinicNameUr}
        lang={lang}
        dark={dark}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'ur' : 'en'))}
        onToggleDark={() => setDark((d) => !d)}
        onSuccess={(u) => {
          setUser(u);
          setStatus((s) => (s ? { ...s, setupNeeded: false } : s));
        }}
        onOpenDisplay={() => navigate('display')}
      />
    );
  }

  const navGroups = [
    {
      label: t(lang, 'groupCore'),
      items: [
        { id: 'dashboard', label: t(lang, 'navDashboard'), icon: LayoutDashboard, perm: 'dashboard' },
        { id: 'patients', label: t(lang, 'navPatients'), icon: Users, perm: 'patients' },
        { id: 'tokens', label: t(lang, 'navTokens'), icon: Ticket, perm: 'tokens' },
        { id: 'appointments', label: t(lang, 'navAppointments'), icon: Calendar, perm: 'appointments' },
        { id: 'doctors', label: t(lang, 'navDoctors'), icon: Stethoscope, perm: 'doctors' },
      ],
    },
    {
      label: t(lang, 'groupClinical'),
      items: [
        { id: 'consultations', label: t(lang, 'navConsultations'), icon: Activity, perm: 'consultations' },
        { id: 'prescriptions', label: t(lang, 'navPrescriptions'), icon: FileText, perm: 'prescriptions' },
      ],
    },
    {
      label: t(lang, 'groupSupport'),
      items: [
        { id: 'pharmacy', label: t(lang, 'navPharmacy'), icon: Pill, perm: 'pharmacy' },
        { id: 'lab', label: t(lang, 'navLab'), icon: FlaskConical, perm: 'lab' },
        { id: 'messages', label: t(lang, 'navMessages'), icon: MessageCircle, perm: 'messages' },
      ],
    },
    {
      label: t(lang, 'groupAdmin'),
      items: [
        { id: 'billing', label: t(lang, 'navBilling'), icon: CreditCard, perm: 'billing' },
        { id: 'hr', label: t(lang, 'navHR'), icon: UserCheck, perm: 'hr' },
        { id: 'departments', label: t(lang, 'navDepartments'), icon: Building2, perm: 'departments' },
        { id: 'reports', label: t(lang, 'navReports'), icon: BarChart3, perm: 'reports' },
        { id: 'settings', label: t(lang, 'navSettings'), icon: Settings, perm: 'settings' },
      ],
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-200 dark:border-slate-800">
        <img
          src="/src/assets/images/paksoft_clinic_logo_1798061469509.jpg"
          alt="PakSoft Logo"
          referrerPolicy="no-referrer"
          className="h-9 w-9 rounded-lg object-cover shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {lang === 'ur' ? clinicNameUr : clinicName}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">PakSoft Computers</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {navGroups.map((group) => {
          const visible = group.items.filter((i) => canAccess(i.perm));
          if (visible.length === 0) return null;
          return (
            <div key={group.label}>
              <p className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {visible.map((item) => {
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <button
          type="button"
          onClick={() => downloadAuthedFile('/api/system/download-zip', 'PakSoft_Clinic_Management_System_Complete.zip').catch(() => {})}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="truncate">{t(lang, 'downloadZip')}</span>
        </button>
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{user.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{user.role_name}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title={t(lang, 'signOut')}
            aria-label={t(lang, 'signOut')}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  const activeTitle =
    navGroups.flatMap((g) => g.items).find((i) => i.id === page)?.label || t(lang, 'navDashboard');

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:start-0 bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-white dark:bg-slate-900 h-full shadow-2xl z-10">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-3 end-3 p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:ps-64">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden rounded-lg p-2 -ms-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton label={t(lang, 'installApp')} />
            <button
              type="button"
              onClick={() => navigate('display')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{t(lang, 'navDisplay')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'ur' : 'en'))}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'ur' ? 'EN' : 'اردو'}
            </button>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="bg-amber-500 text-white text-xs font-medium text-center py-1.5 px-4 no-print">
            {t(lang, 'offlineBanner')}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {page === 'dashboard' && (
            <DashboardPage
              lang={lang}
              currency={currency}
              onNavigate={navigate}
              onOpenDisplay={() => navigate('display')}
              refreshTick={refreshTick}
            />
          )}
          {page === 'patients' && <PatientsPage lang={lang} currency={currency} />}
          {page === 'tokens' && (
            <TokensPage
              lang={lang}
              voiceConfig={voiceConfig}
              onUpdateVoiceConfig={(patch) => {
                setVoiceConfig((prev) => ({ ...prev, ...patch }));
                apiRequest('/api/settings', {
                  method: 'PUT',
                  body: JSON.stringify({
                    voice_language: patch.language,
                    voice_name: patch.voiceName,
                    voice_rate: patch.rate,
                    voice_volume: patch.volume,
                    voice_repeat: patch.repeat,
                    voice_chime: patch.chime,
                  }),
                }).catch(() => {});
              }}
              onOpenDisplay={() => navigate('display')}
              refreshTick={refreshTick}
            />
          )}
          {page === 'doctors' && <DoctorsPage lang={lang} currency={currency} />}
          {page === 'appointments' && <AppointmentsPage lang={lang} onNavigate={navigate} />}
          {page === 'consultations' && <ConsultationsPage lang={lang} />}
          {page === 'prescriptions' && <PrescriptionsPage lang={lang} clinicName={clinicName} />}
          {page === 'pharmacy' && <PharmacyPage lang={lang} currency={currency} />}
          {page === 'lab' && <LabPage lang={lang} currency={currency} clinicName={clinicName} />}
          {page === 'messages' && (
            <MessagesPage
              lang={lang}
              clinicName={clinicName}
              isSuperAdmin={user.permissions.includes('*')}
            />
          )}
          {page === 'billing' && <BillingPage lang={lang} currency={currency} clinicName={clinicName} />}
          {page === 'hr' && <HRPage lang={lang} currency={currency} />}
          {page === 'departments' && <DepartmentsPage lang={lang} />}
          {page === 'reports' && <ReportsPage lang={lang} />}
          {page === 'settings' && (
            <SettingsPage
              lang={lang}
              isSuperAdmin={user.permissions.includes('*')}
              onSettingsSaved={(s) => {
                if (s.clinic_name) setClinicName(s.clinic_name);
                if (s.clinic_name_ur) setClinicNameUr(s.clinic_name_ur);
                if (s.currency) setCurrency(s.currency);
                if (s.language === 'ur' || s.language === 'en') setLang(s.language);
                setVoiceConfig((v) => ({
                  ...v,
                  language: (s.voice_language as VoiceConfig['language']) || v.language,
                  rate: Number(s.voice_rate || v.rate),
                  volume: Number(s.voice_volume || v.volume),
                  repeat: Number(s.voice_repeat || v.repeat),
                  chime: s.voice_chime !== 'false',
                  templateEn: s.voice_template_en || v.templateEn,
                  templateUr: s.voice_template_ur || v.templateUr,
                }));
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb Navigation (<= 60px, fits comfortably within 15% cap) */}
      <nav className="fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center lg:hidden no-print">
        {[
          { id: 'dashboard', icon: LayoutDashboard, label: 'Home' },
          { id: 'patients', icon: Users, label: 'Patients' },
          { id: 'tokens', icon: Ticket, label: 'Tokens' },
          { id: 'billing', icon: CreditCard, label: 'Billing' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.id)}
            className={`flex flex-col items-center justify-center h-full text-[10px] font-medium cursor-pointer ${
              page === item.id ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <item.icon className="h-5 w-5" />
            <span className="mt-0.5">{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center justify-center h-full text-[10px] font-medium text-slate-500 dark:text-slate-400 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-0.5">More</span>
        </button>
      </nav>
    </div>
  );
}

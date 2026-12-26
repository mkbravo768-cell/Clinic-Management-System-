import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CreditCard,
  FlaskConical,
  Monitor,
  Pill,
  Plus,
  Stethoscope,
  Ticket,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import { btnPrimaryCls, btnSecondaryCls, cardCls, formatMoney } from '../components/ui';

interface DashboardData {
  date: string;
  stats: {
    totalPatients: number;
    todayPatients: number;
    waitingPatients: number;
    currentlyConsulting: number;
    completedConsultations: number;
    todayAppointments: number;
    pendingConsultations: number;
    upcomingAppointments: number;
    totalDoctors: number;
    availableDoctors: number;
    todayRevenue: number;
    monthlyRevenue: number;
    pendingPayments: number;
    pharmacySales: number;
    labTestsToday: number;
    emergencyPatients: number;
    staffTotal: number;
    staffPresentToday: number;
    pendingLabCount: number;
  };
  lowStockMedicines: Array<{ id: number; brand_name: string; stock_qty: number; reorder_level: number }>;
  expiringMedicines: Array<{ id: number; brand_name: string; batch_number: string; expiry_date: string; stock_qty: number }>;
  chartSeries: Array<{ date: string; label: string; revenue: number; tokens: number }>;
  departmentLoad: Array<{ name: string; count: number }>;
  recentTokens: Array<{
    id: number;
    token_number: string;
    patient_name: string;
    token_type: string;
    status: string;
    doctor_name: string;
    room_number: string | null;
  }>;
  recentPatients: Array<{
    id: number;
    patient_code: string;
    full_name: string;
    phone: string;
    gender: string;
    age_years: number | null;
    registration_date: string;
  }>;
  todayAppointmentsList: Array<{
    id: number;
    appointment_time: string;
    patient_name: string;
    doctor_name: string;
    status: string;
    reason: string;
  }>;
  connectedDisplays: number;
}

export const DashboardPage: React.FC<{
  lang: Lang;
  currency: string;
  onNavigate: (page: string) => void;
  onOpenDisplay: () => void;
  refreshTick: number;
}> = ({ lang, currency, onNavigate, onOpenDisplay, refreshTick }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) {
          setData(res);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className={`${cardCls} p-4 h-24 animate-pulse`} />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return <div className={`${cardCls} p-6 text-sm text-red-600 dark:text-red-400`}>{error || 'No dashboard data available.'}</div>;
  }

  const s = data.stats;
  const kpis = [
    { label: lang === 'ur' ? 'کل مریض' : 'Total Patients', value: s.totalPatients, sub: lang === 'ur' ? `آج نئے: ${s.todayPatients}` : `Today: ${s.todayPatients}`, onClick: () => onNavigate('patients') },
    { label: lang === 'ur' ? 'انتظار میں مریض' : 'Waiting Patients', value: s.waitingPatients, sub: lang === 'ur' ? `معائنہ جاری: ${s.currentlyConsulting}` : `Consulting: ${s.currentlyConsulting}`, onClick: () => onNavigate('tokens') },
    { label: lang === 'ur' ? 'مکمل معائنہ' : 'Completed Visits', value: s.completedConsultations, sub: lang === 'ur' ? `زیر التوا: ${s.pendingConsultations ?? 0} · ایمرجنسی: ${s.emergencyPatients}` : `Pending: ${s.pendingConsultations ?? 0} · Emergency: ${s.emergencyPatients}`, onClick: () => onNavigate('tokens') },
    { label: lang === 'ur' ? 'آج کی اپائنٹمنٹس' : "Today's Appointments", value: s.todayAppointments ?? s.upcomingAppointments, sub: lang === 'ur' ? `آنے والی: ${s.upcomingAppointments} · ڈاکٹرز: ${s.availableDoctors}/${s.totalDoctors}` : `Upcoming: ${s.upcomingAppointments} · Doctors: ${s.availableDoctors}/${s.totalDoctors}`, onClick: () => onNavigate('appointments') },
    { label: lang === 'ur' ? 'آج کی آمدنی' : "Today's Revenue", value: formatMoney(s.todayRevenue, currency), sub: lang === 'ur' ? `ماہانہ: ${formatMoney(s.monthlyRevenue, currency)}` : `Month: ${formatMoney(s.monthlyRevenue, currency)}`, onClick: () => onNavigate('billing') },
    { label: lang === 'ur' ? 'واجب الادا رقم' : 'Pending Payments', value: formatMoney(s.pendingPayments, currency), sub: lang === 'ur' ? 'وصول طلب بل' : 'Unpaid balances', onClick: () => onNavigate('billing') },
    { label: lang === 'ur' ? 'آج فارمیسی سیل' : 'Pharmacy Sales', value: formatMoney(s.pharmacySales, currency), sub: lang === 'ur' ? `کم اسٹاک: ${data.lowStockMedicines.length}` : `Low stock: ${data.lowStockMedicines.length}`, onClick: () => onNavigate('pharmacy') },
    { label: lang === 'ur' ? 'لیبارٹری ٹیسٹ' : 'Lab Tests Today', value: s.labTestsToday, sub: lang === 'ur' ? `زیر التوا: ${s.pendingLabCount} · حاضری: ${s.staffPresentToday}/${s.staffTotal}` : `Pending: ${s.pendingLabCount} · Staff: ${s.staffPresentToday}/${s.staffTotal}`, onClick: () => onNavigate('lab') },
  ];

  const hasAlerts = data.lowStockMedicines.length > 0 || data.expiringMedicines.length > 0 || s.emergencyPatients > 0;

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'کلینک آپریشنز ڈیش بورڈ' : 'Clinic Operations Dashboard'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {data.date} · {lang === 'ur' ? `منسلک ٹی وی اسکرینیں: ${data.connectedDisplays}` : `Connected TV Displays: ${data.connectedDisplays}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onNavigate('patients')} className={btnPrimaryCls}>
            <Plus className="h-4 w-4" />
            <span>{lang === 'ur' ? 'نیا مریض' : 'Register Patient'}</span>
          </button>
          <button type="button" onClick={() => onNavigate('tokens')} className={btnSecondaryCls}>
            <Ticket className="h-4 w-4" />
            <span>{lang === 'ur' ? 'نیا ٹوکن' : 'Issue Token'}</span>
          </button>
          <button type="button" onClick={onOpenDisplay} className={btnSecondaryCls}>
            <Monitor className="h-4 w-4" />
            <span>{lang === 'ur' ? 'ٹی وی ڈسپلے' : 'Launch TV Display'}</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Grid (16 metrics across 8 clean tabular cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k, idx) => (
          <button
            key={idx}
            type="button"
            onClick={k.onClick}
            className={`${cardCls} p-4 text-start hover:border-blue-400 dark:hover:border-blue-700 transition-colors cursor-pointer`}
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {k.value}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{k.sub}</p>
          </button>
        ))}
      </div>

      {/* Quick Module Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { id: 'doctors', icon: Stethoscope, label: lang === 'ur' ? 'ڈاکٹرز' : 'Doctors' },
          { id: 'appointments', icon: Calendar, label: lang === 'ur' ? 'اپائنٹمنٹس' : 'Appointments' },
          { id: 'consultations', icon: Activity, label: lang === 'ur' ? 'معائنہ EMR' : 'Consultations' },
          { id: 'pharmacy', icon: Pill, label: lang === 'ur' ? 'فارمیسی' : 'Pharmacy' },
          { id: 'lab', icon: FlaskConical, label: lang === 'ur' ? 'لیبارٹری' : 'Laboratory' },
          { id: 'billing', icon: CreditCard, label: lang === 'ur' ? 'بلنگ' : 'Billing' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`${cardCls} flex items-center justify-between gap-2 px-3.5 py-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-blue-950/30 hover:border-blue-300 dark:hover:border-blue-800 transition-colors cursor-pointer min-h-[44px]`}
          >
            <span className="flex items-center gap-2 truncate">
              <item.icon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0 rtl:rotate-180" />
          </button>
        ))}
      </div>

      {/* Interactive 7-day Revenue & Patient Token Flow Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${cardCls} p-5`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'گزشتہ 7 دنوں کی آمدنی' : '7-Day Revenue Collection'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{currency}</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${cardCls} p-5`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'روزانہ ٹوکن اور مریضوں کا بہاؤ' : 'Daily Token Flow (Last 7 Days)'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'کل ٹوکنز' : 'Total Tokens'}</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="tokens" name="Tokens" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live Queue Snapshot & Automated Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`${cardCls} lg:col-span-7 overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'آج کے حالیہ ٹوکنز' : "Today's Token Status"}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tokens')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {lang === 'ur' ? 'مکمل قطار دیکھیں' : 'Manage Queue'}
            </button>
          </div>
          {data.recentTokens.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {lang === 'ur' ? 'آج ابھی تک کوئی ٹوکن جاری نہیں کیا گیا۔' : 'No tokens issued today yet.'}
              </p>
              <button type="button" onClick={() => onNavigate('tokens')} className={`${btnSecondaryCls} mt-3`}>
                {lang === 'ur' ? 'پہلا ٹوکن بنائیں' : 'Issue First Token'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-medium">{lang === 'ur' ? 'ٹوکن' : 'Token'}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{lang === 'ur' ? 'مریض' : 'Patient'}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{lang === 'ur' ? 'ڈاکٹر / کمرہ' : 'Doctor / Room'}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{lang === 'ur' ? 'حالت' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentTokens.map((tk) => (
                    <tr key={tk.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">{tk.token_number}</td>
                      <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{tk.patient_name}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                        {tk.doctor_name} · Room {tk.room_number || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">
                        {tk.status} {tk.token_type === 'emergency' ? '· Emergency' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={`${cardCls} lg:col-span-5 p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'اہم الرٹس اور اطلاعات' : 'Clinic Alerts & Stock Warnings'}
            </h2>
          </div>
          {!hasAlerts ? (
            <div className="py-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{lang === 'ur' ? 'کوئی ہنگامی یا کم اسٹاک الرٹ موجود نہیں ہے۔' : 'All systems nominal. No low-stock, expiry, or emergency alerts.'}</span>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {s.emergencyPatients > 0 && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 p-3 text-red-800 dark:text-red-300">
                  <strong>{s.emergencyPatients}</strong> emergency token(s) active today. Prioritize immediate triage.
                </div>
              )}
              {data.lowStockMedicines.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Low Medicine Stock</p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.lowStockMedicines.map((m) => (
                      <li key={m.id} className="flex items-center justify-between py-1.5">
                        <span className="text-slate-700 dark:text-slate-300">{m.brand_name}</span>
                        <span className="font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                          {m.stock_qty} / min {m.reorder_level}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.expiringMedicines.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Expiring Soon (60 days)</p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.expiringMedicines.map((m) => (
                      <li key={m.id} className="flex items-center justify-between py-1.5">
                        <span className="text-slate-700 dark:text-slate-300">{m.brand_name} ({m.batch_number || 'Batch'})</span>
                        <span className="font-mono text-red-700 dark:text-red-400 tabular-nums">{m.expiry_date}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent Patients & Today's Appointment Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'حالیہ رجسٹرڈ مریض' : 'Recent Patient Records'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {lang === 'ur' ? 'تمام مریض' : 'View All'}
            </button>
          </div>
          {(data.recentPatients || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {lang === 'ur' ? 'ابھی تک کوئی مریض رجسٹر نہیں ہوا۔' : 'No patient records yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-start">ID</th>
                    <th className="px-4 py-2 text-start">Patient</th>
                    <th className="px-4 py-2 text-start">Phone</th>
                    <th className="px-4 py-2 text-start">Info</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentPatients.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2 font-mono text-blue-700 dark:text-blue-400">{p.patient_code}</td>
                      <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{p.full_name}</td>
                      <td className="px-4 py-2 font-mono text-slate-600 dark:text-slate-400">{p.phone}</td>
                      <td className="px-4 py-2 text-slate-500">{p.gender} · {p.age_years ?? '—'}y</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'آج کی اپائنٹمنٹس' : "Today's Appointment Schedule"}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {lang === 'ur' ? 'شیڈول کھولیں' : 'Open Schedule'}
            </button>
          </div>
          {(data.todayAppointmentsList || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {lang === 'ur' ? 'آج کوئی اپائنٹمنٹ شیڈول نہیں ہے۔' : 'No appointments scheduled for today.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-start">Time</th>
                    <th className="px-4 py-2 text-start">Patient</th>
                    <th className="px-4 py-2 text-start">Doctor</th>
                    <th className="px-4 py-2 text-start">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.todayAppointmentsList.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2 font-mono text-blue-700 dark:text-blue-400 tabular-nums">{a.appointment_time}</td>
                      <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{a.patient_name}</td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{a.doctor_name}</td>
                      <td className="px-4 py-2 capitalize text-slate-500">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

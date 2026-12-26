import {
  Bell,
  CheckCircle2,
  FastForward,
  Megaphone,
  Monitor,
  Pause,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  announceToken,
  getAvailableVoices,
  pauseVoice,
  resumeVoice,
  stopVoice,
  type VoiceConfig,
} from '../lib/voice';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface Doctor {
  id: number;
  full_name: string;
  full_name_ur: string;
  room_number: string | null;
  department_name: string | null;
  token_prefix: string;
}

interface Patient {
  id: number;
  patient_code: string;
  full_name: string;
  phone: string;
}

interface TokenRow {
  id: number;
  token_date: string;
  token_seq: number;
  token_number: string;
  patient_id: number | null;
  patient_name: string;
  doctor_id: number;
  doctor_name: string;
  doctor_name_ur: string;
  room_number: string | null;
  department_name: string | null;
  token_type: string;
  priority: number;
  status: string;
  estimated_wait_min: number;
  recall_count: number;
  notes: string;
  called_at: string | null;
}

export const TokensPage: React.FC<{
  lang: Lang;
  voiceConfig: VoiceConfig;
  onUpdateVoiceConfig: (cfg: Partial<VoiceConfig>) => void;
  onOpenDisplay: () => void;
  refreshTick: number;
}> = ({ lang, voiceConfig, onUpdateVoiceConfig, onOpenDisplay, refreshTick }) => {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<number | ''>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'calling' | 'completed' | 'skipped'>('all');
  const [showNew, setShowNew] = useState(false);
  const [showVoicePanel, setShowVoicePanel] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [customAnnouncement, setCustomAnnouncement] = useState('');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [form, setForm] = useState({
    doctor_id: '',
    patient_id: '',
    patient_name: '',
    token_type: 'walk_in',
    manual_number: '',
    notes: '',
  });
  const [printToken, setPrintToken] = useState<TokenRow | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [dRes, pRes, tRes] = await Promise.all([
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
        apiRequest<{ tokens: TokenRow[] }>(`/api/tokens${selectedDoctor ? `?doctor_id=${selectedDoctor}` : ''}`),
      ]);
      setDoctors(dRes.doctors);
      setPatients(pRes.patients);
      setTokens(tRes.tokens);
      if (!form.doctor_id && dRes.doctors.length > 0) {
        setForm((f) => ({ ...f, doctor_id: String(dRes.doctors[0].id) }));
      }
    } catch (e) {
      setNotice({ kind: 'error', message: e instanceof Error ? e.message : 'Failed to load tokens.' });
    }
  }, [selectedDoctor, form.doctor_id]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    const sync = () => setVoices(getAvailableVoices());
    sync();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = sync;
    }
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ id: number; token_number: string; estimated_wait_min: number }>('/api/tokens', {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: Number(form.doctor_id),
          patient_id: form.patient_id ? Number(form.patient_id) : null,
          patient_name: form.patient_name || 'Walk-in Patient',
          token_type: form.token_type,
          manual_number: form.manual_number,
          notes: form.notes,
        }),
      });
      setNotice({
        kind: 'success',
        message: `Token ${res.token_number} issued. Estimated wait: ${res.estimated_wait_min} min.`,
      });
      setShowNew(false);
      setForm((f) => ({ ...f, patient_id: '', patient_name: '', manual_number: '', notes: '', token_type: 'walk_in' }));
      await loadData();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Could not generate token.' });
    }
  };

  const handleAction = async (tk: TokenRow, action: string) => {
    try {
      await apiRequest(`/api/tokens/${tk.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (action === 'call' || action === 'recall') {
        announceToken(
          {
            tokenNumber: tk.token_number,
            patientName: tk.patient_name,
            doctorName: tk.doctor_name,
            doctorNameUr: tk.doctor_name_ur || tk.doctor_name,
            roomNumber: tk.room_number || '01',
          },
          voiceConfig
        );
        setNotice({
          kind: 'info',
          message: `Announcing Token ${tk.token_number} — ${tk.patient_name} (${tk.doctor_name}, Room ${String(tk.room_number || '1').padStart(2, '0')}).`,
        });
      }
      await loadData();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Action failed.' });
    }
  };

  const handleCallNext = async () => {
    try {
      const res = await apiRequest<{
        token: { id: number; token_number: string; patient_name: string; doctor_name: string; doctor_name_ur: string; room_number: string | null };
      }>('/api/tokens/call-next', {
        method: 'POST',
        body: JSON.stringify({ doctor_id: selectedDoctor ? Number(selectedDoctor) : undefined }),
      });
      announceToken(
        {
          tokenNumber: res.token.token_number,
          patientName: res.token.patient_name,
          doctorName: res.token.doctor_name,
          doctorNameUr: res.token.doctor_name_ur || res.token.doctor_name,
          roomNumber: res.token.room_number || '01',
        },
        voiceConfig
      );
      setNotice({ kind: 'success', message: `Calling next token: ${res.token.token_number} — ${res.token.patient_name}` });
      await loadData();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'No waiting tokens.' });
    }
  };

  const handleCustomAnnounce = async () => {
    if (!customAnnouncement.trim()) return;
    await apiRequest('/api/tokens/announce-custom', {
      method: 'POST',
      body: JSON.stringify({ message: customAnnouncement.trim(), language: voiceConfig.language === 'both' ? 'en' : voiceConfig.language }),
    });
    announceToken({ customMessage: customAnnouncement.trim(), language: voiceConfig.language === 'both' ? 'en' : voiceConfig.language }, voiceConfig);
    setNotice({ kind: 'info', message: 'Custom announcement broadcasted to speakers and TV display.' });
  };

  const testVoice = () => {
    announceToken(
      {
        tokenNumber: '001',
        patientName: 'Fatima Kamran',
        doctorName: doctors[0]?.full_name || 'Dr. Mrs. Kamran',
        doctorNameUr: doctors[0]?.full_name_ur || 'ڈاکٹر مسز کامران',
        roomNumber: doctors[0]?.room_number || '01',
      },
      voiceConfig
    );
  };

  const filtered = tokens.filter((t) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'calling') return t.status === 'calling' || t.status === 'consulting';
    return t.status === statusFilter;
  });

  const currentToken = tokens.find((t) => t.status === 'calling' || t.status === 'consulting');
  const nextWaiting = tokens.find((t) => t.status === 'waiting');

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'ایڈوانسڈ ٹوکن مینجمنٹ اور وائس کالنگ' : 'Token Queue & Female Voice Calling'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {lang === 'ur'
              ? 'ڈاکٹر وار سیریز، اردو اور انگلش خواتین کی آواز میں اعلان، اور لائیو ٹی وی ڈسپلے سنک'
              : 'Doctor-wise series, priority & emergency triage, Urdu/English female announcements & live LAN TV sync'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCallNext} className={btnPrimaryCls}>
            <Megaphone className="h-4 w-4" />
            <span>{lang === 'ur' ? 'اگلا ٹوکن بلائیں' : 'Call Next'}</span>
          </button>
          <button type="button" onClick={() => setShowNew(true)} className={btnSecondaryCls}>
            <Plus className="h-4 w-4" />
            <span>{lang === 'ur' ? 'نیا ٹوکن' : 'New Token'}</span>
          </button>
          <button type="button" onClick={() => setShowVoicePanel((v) => !v)} className={btnSecondaryCls}>
            <Volume2 className="h-4 w-4" />
            <span>{lang === 'ur' ? 'وائس سیٹنگز' : 'Voice Controls'}</span>
          </button>
          <button type="button" onClick={onOpenDisplay} className={btnSecondaryCls}>
            <Monitor className="h-4 w-4" />
            <span>{lang === 'ur' ? 'ٹی وی اسکرین' : 'TV Display'}</span>
          </button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      {/* Current & Next Highlight Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 no-print">
        <div className={`${cardCls} p-4 bg-blue-600 text-white border-blue-600 dark:bg-blue-700 dark:border-blue-700`}>
          <p className="text-xs text-blue-100">{lang === 'ur' ? 'موجودہ ٹوکن' : 'Now Calling'}</p>
          <p className="mt-1 text-3xl font-mono font-semibold tabular-nums">{currentToken?.token_number || '—'}</p>
          <p className="mt-1 text-xs text-blue-100 truncate">
            {currentToken ? `${currentToken.doctor_name} · Room ${currentToken.room_number || '1'}` : lang === 'ur' ? 'کوئی فعال ٹوکن نہیں' : 'Ready to call next'}
          </p>
        </div>

        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'اگلا ٹوکن' : 'Next in Queue'}</p>
          <p className="mt-1 text-3xl font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {nextWaiting?.token_number || '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {nextWaiting ? `${nextWaiting.patient_name} · ${nextWaiting.doctor_name}` : 'Queue empty'}
          </p>
        </div>

        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'آج کے اعداد و شمار' : "Today's Summary"}</p>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center tabular-nums">
            <div>
              <p className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {tokens.filter((t) => t.status === 'waiting').length}
              </p>
              <p className="text-[11px] text-slate-500">Waiting</p>
            </div>
            <div>
              <p className="text-xl font-semibold text-emerald-600 dark:text-emerald-400">
                {tokens.filter((t) => t.status === 'completed').length}
              </p>
              <p className="text-[11px] text-slate-500">Done</p>
            </div>
            <div>
              <p className="text-xl font-semibold text-amber-600 dark:text-amber-400">
                {tokens.filter((t) => t.status === 'skipped').length}
              </p>
              <p className="text-[11px] text-slate-500">Skipped</p>
            </div>
          </div>
        </div>
      </div>

      {/* Female Voice Calling Controls Drawer */}
      {showVoicePanel && (
        <div className={`${cardCls} p-5 space-y-4 no-print`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'خاتون آواز اعلان کنٹرولز' : 'Female Voice Announcement Console'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={testVoice} className={btnPrimaryCls}>
                <Bell className="h-4 w-4" />
                <span>Test Voice</span>
              </button>
              <button type="button" onClick={pauseVoice} className={btnSecondaryCls}>
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </button>
              <button type="button" onClick={resumeVoice} className={btnSecondaryCls}>
                <Play className="h-4 w-4" />
                <span>Resume</span>
              </button>
              <button type="button" onClick={stopVoice} className={btnSecondaryCls}>
                <Square className="h-4 w-4" />
                <span>Stop</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className={labelCls}>Announcement Language</label>
              <select
                className={inputCls}
                value={voiceConfig.language}
                onChange={(e) => onUpdateVoiceConfig({ language: e.target.value as 'en' | 'ur' | 'both' })}
              >
                <option value="both">Urdu &amp; English (Both)</option>
                <option value="en">English Only</option>
                <option value="ur">Urdu Only (اردو)</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>Speaker / Female Voice</label>
              <select
                className={inputCls}
                value={voiceConfig.voiceName || ''}
                onChange={(e) => onUpdateVoiceConfig({ voiceName: e.target.value })}
              >
                <option value="">Auto-select Natural Female Voice</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>Speed ({voiceConfig.rate.toFixed(2)}x) · Volume ({Math.round(voiceConfig.volume * 100)}%)</label>
              <div className="flex items-center gap-3 pt-1">
                <input
                  type="range"
                  min={0.65}
                  max={1.3}
                  step={0.05}
                  value={voiceConfig.rate}
                  onChange={(e) => onUpdateVoiceConfig({ rate: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={voiceConfig.volume}
                  onChange={(e) => onUpdateVoiceConfig({ volume: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Repeat Count &amp; Chime</label>
              <div className="flex items-center gap-3">
                <select
                  className={inputCls}
                  value={voiceConfig.repeat}
                  onChange={(e) => onUpdateVoiceConfig({ repeat: Number(e.target.value) })}
                >
                  <option value={1}>1x</option>
                  <option value={2}>2x</option>
                  <option value={3}>3x</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceConfig.chime}
                    onChange={(e) => onUpdateVoiceConfig({ chime: e.target.checked })}
                    className="rounded accent-blue-600"
                  />
                  Chime
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              className={inputCls}
              placeholder="Broadcast custom announcement to PC speakers & waiting room TV..."
              value={customAnnouncement}
              onChange={(e) => setCustomAnnouncement(e.target.value)}
            />
            <button type="button" onClick={handleCustomAnnounce} className={btnSecondaryCls}>
              Announce Message
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {(['all', 'waiting', 'calling', 'completed', 'skipped'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <select
          className={`${inputCls} sm:w-64`}
          value={selectedDoctor}
          onChange={(e) => setSelectedDoctor(e.target.value ? Number(e.target.value) : '')}
        >
          <option value="">All Doctors</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.full_name} ({d.room_number ? `Room ${d.room_number}` : d.token_prefix})
            </option>
          ))}
        </select>
      </div>

      {/* Token Queue Table */}
      <div className={`${cardCls} overflow-hidden no-print`}>
        {filtered.length === 0 ? (
          <EmptyState
            title={doctors.length === 0 ? 'Add a doctor first to generate tokens' : 'No tokens match this filter'}
            description="Generate walk-in, appointment, priority, or emergency tokens with automatic doctor-wise numbering."
            actionLabel={doctors.length > 0 ? 'Generate Token' : undefined}
            onAction={doctors.length > 0 ? () => setShowNew(true) : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Token</th>
                  <th className="px-4 py-3 text-start font-medium">Patient</th>
                  <th className="px-4 py-3 text-start font-medium">Doctor &amp; Room</th>
                  <th className="px-4 py-3 text-start font-medium">Type</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-4 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((tk) => (
                  <tr key={tk.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-semibold text-base text-blue-700 dark:text-blue-400 tabular-nums whitespace-nowrap">
                      {tk.token_number}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{tk.patient_name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Est. {tk.estimated_wait_min} min {tk.recall_count > 0 ? `· Recalled ${tk.recall_count}x` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {tk.doctor_name} · Room {tk.room_number || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-600 dark:text-slate-400">
                      {tk.token_type === 'emergency' ? (
                        <span className="font-semibold text-red-600 dark:text-red-400">Emergency</span>
                      ) : tk.token_type === 'priority' ? (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">Priority</span>
                      ) : (
                        tk.token_type.replace('_', ' ')
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">
                      {tk.status}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {(tk.status === 'waiting' || tk.status === 'skipped') && (
                          <button
                            type="button"
                            onClick={() => handleAction(tk, 'call')}
                            className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                            title="Call & announce"
                          >
                            <Megaphone className="h-3.5 w-3.5" /> Call
                          </button>
                        )}
                        {(tk.status === 'calling' || tk.status === 'consulting') && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAction(tk, 'recall')}
                              className="inline-flex items-center gap-1 rounded-md border border-blue-300 dark:border-blue-800 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Recall
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAction(tk, 'complete')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Done
                            </button>
                          </>
                        )}
                        {tk.status === 'waiting' && (
                          <button
                            type="button"
                            onClick={() => handleAction(tk, 'skip')}
                            className="rounded-md p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                            title="Skip token"
                          >
                            <FastForward className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPrintToken(tk);
                            setTimeout(() => window.print(), 150);
                          }}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Print token slip"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {tk.status !== 'completed' && tk.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleAction(tk, 'cancel')}
                            className="rounded-md p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            title="Cancel token"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Printable Token Slip */}
      {printToken && (
        <div className="hidden print:block p-6 text-center max-w-xs mx-auto border border-slate-300">
          <p className="text-sm font-bold">PakSoft Medical Center</p>
          <p className="text-xs text-slate-600 mb-3">Queue Token Slip · {printToken.token_date}</p>
          <p className="text-5xl font-mono font-bold my-4">{printToken.token_number}</p>
          <p className="text-sm font-semibold">{printToken.patient_name}</p>
          <p className="text-xs mt-1">{printToken.doctor_name}</p>
          <p className="text-xs">Room {printToken.room_number || '1'}</p>
          <p className="text-[11px] text-slate-500 mt-4">Please watch the TV display for your turn.</p>
        </div>
      )}

      {/* New Token Modal */}
      <Modal open={showNew} onClose={() => setShowNew(false)} title="Generate Queue Token" maxWidth="max-w-lg">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className={labelCls}>Select Doctor *</label>
            <select
              className={inputCls}
              value={form.doctor_id}
              onChange={(e) => setForm({ ...form, doctor_id: e.target.value })}
              required
            >
              <option value="">Choose doctor...</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} {d.room_number ? `(Room ${d.room_number})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Registered Patient (Optional)</label>
            <select
              className={inputCls}
              value={form.patient_id}
              onChange={(e) => {
                const pid = e.target.value;
                const p = patients.find((x) => String(x.id) === pid);
                setForm({ ...form, patient_id: pid, patient_name: p ? p.full_name : form.patient_name });
              }}
            >
              <option value="">Walk-in (unregistered)</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.patient_code} · {p.full_name} ({p.phone})
                </option>
              ))}
            </select>
          </div>

          {!form.patient_id && (
            <div>
              <label className={labelCls}>Walk-in Patient Name</label>
              <input
                className={inputCls}
                value={form.patient_name}
                onChange={(e) => setForm({ ...form, patient_name: e.target.value })}
                placeholder="Walk-in Patient"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Token Type</label>
              <select
                className={inputCls}
                value={form.token_type}
                onChange={(e) => setForm({ ...form, token_type: e.target.value })}
              >
                <option value="walk_in">Walk-in</option>
                <option value="appointment">Appointment</option>
                <option value="priority">Priority (Senior / VIP)</option>
                <option value="emergency">Emergency (Immediate)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Manual Override (Optional)</label>
              <input
                className={inputCls}
                value={form.manual_number}
                onChange={(e) => setForm({ ...form, manual_number: e.target.value })}
                placeholder="Auto-generated"
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Notes</label>
            <input
              className={inputCls}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional triage note"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={!form.doctor_id} className={btnPrimaryCls}>
              Generate Token
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

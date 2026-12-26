import { ArrowLeft, Maximize2, Volume2, VolumeX } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { announceToken, type VoiceConfig } from '../lib/voice';

interface DisplayPayload {
  date: string;
  serverTime: string;
  clinicName: string;
  clinicNameUr: string;
  developerBrand: string;
  tickerEn: string;
  tickerUr: string;
  voiceLanguage: 'en' | 'ur' | 'both';
  voiceRate: number;
  voiceVolume: number;
  voiceRepeat: number;
  voiceChime: boolean;
  voiceTemplateEn: string;
  voiceTemplateUr: string;
  currentTokens: Array<{
    id: number;
    token_number: string;
    patient_name?: string;
    token_type: string;
    doctor_name: string;
    doctor_name_ur: string;
    room_number: string | null;
    department_name: string | null;
  }>;
  waitingTokens: Array<{
    id: number;
    token_number: string;
    token_type: string;
    doctor_name: string;
    room_number: string | null;
  }>;
  doctorBoards: Array<{
    id: number;
    full_name: string;
    full_name_ur: string;
    specialization: string;
    room_number: string | null;
    current_token: string | null;
    next_token: string | null;
    waiting_count: number;
  }>;
}

export const TokenDisplayPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [data, setData] = useState<DisplayPayload | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [clock, setClock] = useState(new Date());
  const [highlightToken, setHighlightToken] = useState<string>('');
  const [connected, setConnected] = useState(false);

  const fetchBoard = useCallback(async () => {
    try {
      const res = await fetch('/api/public/display');
      if (res.ok) {
        const json = (await res.json()) as DisplayPayload;
        setData(json);
      }
    } catch {
      // Keep last state visible if brief LAN hiccup
    }
  }, []);

  useEffect(() => {
    fetchBoard();
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, [fetchBoard]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const connect = () => {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      ws.onopen = () => {
        if (active) setConnected(true);
      };
      ws.onclose = () => {
        if (active) {
          setConnected(false);
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as {
            type: string;
            payload?: DisplayPayload & {
              tokenNumber?: string;
              patientName?: string;
              doctorName?: string;
              doctorNameUr?: string;
              roomNumber?: string;
              customMessage?: string;
              language?: 'en' | 'ur' | 'both';
            };
          };
          if (msg.type === 'display:refresh' && msg.payload) {
            setData(msg.payload);
          } else if (msg.type === 'token:announce' && msg.payload) {
            if (msg.payload.tokenNumber) {
              setHighlightToken(msg.payload.tokenNumber);
              setTimeout(() => setHighlightToken(''), 6000);
            }
            if (audioEnabled) {
              const cfg: VoiceConfig = {
                enabled: true,
                language: msg.payload.language || data?.voiceLanguage || 'both',
                rate: data?.voiceRate ?? 0.92,
                volume: data?.voiceVolume ?? 1,
                repeat: data?.voiceRepeat ?? 2,
                chime: data?.voiceChime ?? true,
                templateEn: data?.voiceTemplateEn,
                templateUr: data?.voiceTemplateUr,
              };
              announceToken(msg.payload, cfg);
            }
          }
        } catch {
          // Ignore malformed event
        }
      };
    };
    connect();
    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [audioEnabled, data?.voiceChime, data?.voiceLanguage, data?.voiceRate, data?.voiceRepeat, data?.voiceTemplateEn, data?.voiceTemplateUr, data?.voiceVolume]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const lead = data?.currentTokens?.[0];

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-white select-none overflow-hidden">
      {/* Top Clinic Branding Bar */}
      <header className="flex items-center justify-between gap-4 px-6 py-4 bg-blue-900 border-b border-blue-800">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/src/assets/images/paksoft_clinic_logo_1798061469509.jpg"
            alt="Clinic Emblem"
            referrerPolicy="no-referrer"
            className="h-12 w-12 rounded-lg object-cover border border-white/20 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
              {data?.clinicName || 'PakSoft Medical Center'}
            </h1>
            <p className="text-xs sm:text-sm text-blue-200 truncate">
              {data?.clinicNameUr || 'پاک سافٹ میڈیکل سینٹر'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right hidden sm:block tabular-nums">
            <p className="text-2xl font-mono font-semibold leading-none">
              {clock.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs text-blue-200 mt-1">
              {clock.toLocaleDateString('en-GB')} · {connected ? 'Live LAN Sync' : 'Reconnecting'}
            </p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setAudioEnabled((a) => !a)}
              className="rounded-lg bg-blue-800 hover:bg-blue-700 p-2.5 text-white cursor-pointer"
              title={audioEnabled ? 'Mute voice audio' : 'Enable voice audio'}
            >
              {audioEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-lg bg-blue-800 hover:bg-blue-700 p-2.5 text-white cursor-pointer"
              title="Fullscreen"
            >
              <Maximize2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Display Canvas */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
        {/* Dominant Now Serving Panel */}
        <section className="lg:col-span-5 flex flex-col justify-center items-center rounded-2xl bg-gradient-to-b from-blue-700 to-blue-900 border border-blue-500/40 p-8 text-center">
          <p className="text-sm sm:text-base font-medium text-blue-100">
            Now Calling · ٹوکن نمبر
          </p>
          <p
            className={`my-4 text-7xl sm:text-8xl xl:text-9xl font-mono font-bold tracking-tight tabular-nums transition-transform duration-300 ${
              highlightToken && highlightToken === lead?.token_number ? 'scale-105 text-amber-300' : 'text-white'
            }`}
          >
            {lead?.token_number || '000'}
          </p>
          <div className="mt-2 space-y-1">
            {lead?.patient_name && (
              <p className="text-2xl sm:text-3xl font-semibold text-amber-200 truncate max-w-full">
                {lead.patient_name}
              </p>
            )}
            <p className="text-xl sm:text-2xl font-semibold">
              Room {lead?.room_number ? String(lead.room_number).padStart(2, '0') : '—'}
            </p>
            <p className="text-lg text-blue-100">
              {lead?.doctor_name || 'Waiting for next call'}
            </p>
            {lead?.doctor_name_ur && (
              <p className="text-lg text-blue-200">{lead.doctor_name_ur}</p>
            )}
          </div>
        </section>

        {/* Doctor Rooms Matrix & Waiting Tokens */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex-1">
            <h2 className="text-sm font-semibold text-slate-300 mb-4">
              Doctor Rooms · ڈاکٹر روم اسٹیٹس
            </h2>
            {(!data || data.doctorBoards.length === 0) ? (
              <div className="py-12 text-center text-slate-400">
                No doctors configured yet. Add doctors from the Clinic ERP panel.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.doctorBoards.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl bg-slate-950 border border-slate-800 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{doc.full_name}</p>
                      <p className="text-xs text-slate-400 truncate">
                        Room {doc.room_number || '—'} · {doc.specialization}
                      </p>
                      <p className="text-xs text-blue-400 mt-1 tabular-nums">
                        Next: {doc.next_token || '—'} · Waiting: {doc.waiting_count}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-slate-400">Serving</p>
                      <p className="text-2xl font-mono font-bold text-amber-300 tabular-nums">
                        {doc.current_token || '—'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-300 mb-3">
              Waiting Queue · انتظار میں ٹوکنز
            </h2>
            {(!data || data.waitingTokens.length === 0) ? (
              <p className="text-sm text-slate-400">No tokens waiting in queue.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {data.waitingTokens.slice(0, 12).map((tk) => (
                  <div
                    key={tk.id}
                    className={`rounded-lg px-4 py-2 font-mono text-lg font-semibold tabular-nums border ${
                      tk.token_type === 'emergency'
                        ? 'bg-red-950/60 border-red-700 text-red-200'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  >
                    {tk.token_number}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Scrolling Announcements Ticker */}
      <footer className="bg-blue-950 border-t border-blue-900 py-3 overflow-hidden">
        <div className="whitespace-nowrap animate-marquee text-sm text-blue-100 font-medium">
          {data?.tickerEn || 'Welcome to PakSoft Medical Center · Please wait for your token announcement.'}
          {'   ·   '}
          {data?.tickerUr || 'پاک سافٹ میڈیکل سینٹر میں خوش آمدید · براہ کرم اپنی باری کا انتظار کریں۔'}
        </div>
      </footer>
    </div>
  );
};

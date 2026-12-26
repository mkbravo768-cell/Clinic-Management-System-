export interface VoiceConfig {
  enabled: boolean;
  language: 'en' | 'ur' | 'both';
  voiceName?: string;
  rate: number;
  volume: number;
  repeat: number;
  chime: boolean;
  templateEn?: string;
  templateUr?: string;
}

export interface TokenAnnouncement {
  tokenNumber?: string;
  patientName?: string;
  doctorName?: string;
  doctorNameUr?: string;
  roomNumber?: string;
  roomName?: string;
  customMessage?: string;
  language?: 'en' | 'ur' | 'both';
}

const FEMALE_KEYWORDS = [
  'female', 'zira', 'samantha', 'victoria', 'karen', 'moira', 'tessa',
  'veena', 'heera', 'aria', 'jenny', 'sonia', 'libby', 'uzma', 'neerja',
  'swara', 'fiona', 'hazel', 'susan', 'catherine', 'google uk english female',
  'google us english', 'microsoft aria', 'microsoft zira', 'microsoft heera',
  'microsoft uzma', 'woman', 'natasha', 'ava', 'emma',
];

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices();
}

export function pickFemaleVoice(langPrefix: 'en' | 'ur', preferredName?: string): SpeechSynthesisVoice | null {
  const voices = getAvailableVoices();
  if (voices.length === 0) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const matchingLang = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const pool = matchingLang.length > 0 ? matchingLang : langPrefix === 'ur' ? voices.filter((v) => v.lang.toLowerCase().startsWith('hi') || v.lang.toLowerCase().startsWith('ar')) : voices;
  const searchPool = pool.length > 0 ? pool : voices;
  const female = searchPool.find((v) =>
    FEMALE_KEYWORDS.some((kw) => v.name.toLowerCase().includes(kw))
  );
  return female || searchPool[0] || null;
}

export function playHospitalChime(volume = 0.7): Promise<void> {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        resolve();
        return;
      }
      const ctx = new AudioCtx();
      const notes = [587.33, 880.0]; // Soft D5 -> A5 medical bell chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.22;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.05, Math.min(0.4, volume * 0.25)), start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.7);
      });
      setTimeout(() => {
        ctx.close().catch(() => {});
        resolve();
      }, 650);
    } catch {
      resolve();
    }
  });
}

function speakOnce(text: string, lang: 'en' | 'ur', cfg: VoiceConfig): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    const chosen = pickFemaleVoice(lang, cfg.voiceName);
    if (chosen) {
      utter.voice = chosen;
      utter.lang = chosen.lang;
    } else {
      utter.lang = lang === 'ur' ? 'ur-PK' : 'en-US';
    }
    utter.rate = Math.max(0.6, Math.min(1.4, cfg.rate || 0.92));
    utter.volume = Math.max(0, Math.min(1, cfg.volume ?? 1));
    utter.pitch = 1.08; // Gentle natural female cadence
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

export async function announceToken(payload: TokenAnnouncement, cfg: VoiceConfig): Promise<void> {
  if (!cfg.enabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  window.speechSynthesis.cancel();
  if (cfg.chime) {
    await playHospitalChime(cfg.volume);
  }

  const repeat = Math.max(1, Math.min(4, Math.round(cfg.repeat || 1)));
  const tokenSpoken = (payload.tokenNumber || '').replaceAll('-', ' ');
  const rawRoom = (payload.roomNumber || '1').trim();
  const roomPadded = /^\d+$/.test(rawRoom) ? rawRoom.padStart(2, '0') : rawRoom;
  const patient = (payload.patientName || '').trim();
  const doctorEn = (payload.doctorName || '').trim();
  const doctorUr = (payload.doctorNameUr || payload.doctorName || 'ڈاکٹر صاحب').trim();
  const mode = payload.language || cfg.language || 'both';

  const rawEnTpl =
    cfg.templateEn || 'Token Number {TOKEN}, {PATIENT}, Room Number {ROOM}, please go to {DOCTOR}.';
  const rawUrTpl =
    cfg.templateUr || 'ٹوکن نمبر {TOKEN}، {PATIENT}، {DOCTOR} کے کمرہ نمبر {ROOM} میں تشریف لے جائیں۔';

  // Ensure patient name is still spoken even if a saved custom template omits {PATIENT}
  const enTpl = patient && !rawEnTpl.includes('{PATIENT}')
    ? rawEnTpl.replace('{TOKEN}', '{TOKEN}, {PATIENT}')
    : rawEnTpl;
  const urTpl = patient && !rawUrTpl.includes('{PATIENT}')
    ? rawUrTpl.replace('{TOKEN}', '{TOKEN}، {PATIENT}')
    : rawUrTpl;

  const msgEn = payload.customMessage
    ? payload.customMessage
    : enTpl
        .replace('{TOKEN}', tokenSpoken)
        .replace('{PATIENT}', patient)
        .replace('{ROOM}', roomPadded)
        .replace('{DOCTOR}', doctorEn)
        .replace(/\s*,\s*,+/g, ',')
        .replace(/\s+/g, ' ')
        .trim();

  const msgUr = payload.customMessage
    ? payload.customMessage
    : urTpl
        .replace('{TOKEN}', tokenSpoken)
        .replace('{PATIENT}', patient)
        .replace('{ROOM}', roomPadded)
        .replace('{DOCTOR}', doctorUr)
        .replace(/،\s*،+/g, '،')
        .replace(/\s+/g, ' ')
        .trim();

  for (let i = 0; i < repeat; i++) {
    if (mode === 'en' || mode === 'both') {
      await speakOnce(msgEn, 'en', cfg);
    }
    if (mode === 'ur' || mode === 'both') {
      await speakOnce(msgUr, 'ur', cfg);
    }
  }
}

export function pauseVoice(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.pause();
}

export function resumeVoice(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.resume();
}

export function stopVoice(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

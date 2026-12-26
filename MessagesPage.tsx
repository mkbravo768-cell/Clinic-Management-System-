import { CheckCircle2, ExternalLink, MessageCircle, RefreshCw, Send, Settings2, ShieldAlert } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  formatDate,
  inputCls,
  labelCls,
  NoticeBanner,
} from '../components/ui';

interface PatientOption {
  id: number;
  patient_code: string;
  full_name: string;
  phone: string;
  whatsapp: string;
}

interface MessageLogRow {
  id: number;
  channel: 'whatsapp' | 'sms';
  template_type: string;
  language: 'en' | 'ur';
  patient_id: number | null;
  patient_name: string | null;
  patient_code: string | null;
  recipient_name: string;
  phone: string;
  message_body: string;
  status: 'sent' | 'manual_shared' | 'failed';
  provider_response: string;
  consent_confirmed: number;
  created_by: string;
  created_at: string;
}

interface GatewayConfig {
  whatsapp_api_enabled: boolean;
  whatsapp_phone_number_id: string;
  whatsapp_api_version: string;
  whatsapp_token_configured: boolean;
  sms_api_enabled: boolean;
  sms_gateway_url: string;
  sms_sender_id: string;
  sms_key_configured: boolean;
}

type TemplateKey =
  | 'appointment_confirm'
  | 'appointment_reminder'
  | 'appointment_change'
  | 'followup_reminder'
  | 'lab_ready'
  | 'payment_receipt'
  | 'token_call'
  | 'custom';

const TEMPLATES: Record<TemplateKey, { label: string; labelUr: string; en: string; ur: string }> = {
  appointment_confirm: {
    label: 'Appointment Confirmation',
    labelUr: 'اپائنٹمنٹ کی تصدیق',
    en: 'Dear {NAME}, your appointment at {CLINIC} is confirmed. Please arrive 10 minutes early with your Patient ID ({ID}).',
    ur: 'محترم {NAME}، {CLINIC} میں آپ کی اپائنٹمنٹ کی تصدیق ہو گئی ہے۔ براہ کرم اپنا مریض آئی ڈی ({ID}) لے کر 10 منٹ پہلے تشریف لائیں۔',
  },
  appointment_reminder: {
    label: 'Appointment Reminder',
    labelUr: 'اپائنٹمنٹ یاد دہانی',
    en: 'Reminder: Dear {NAME}, you have an upcoming consultation at {CLINIC}. Reply or call the reception if you need to reschedule.',
    ur: 'یاد دہانی: محترم {NAME}، {CLINIC} میں آپ کی اپائنٹمنٹ قریب ہے۔ وقت تبدیل کرنے کے لیے ریسیپشن سے رابطہ کریں۔',
  },
  appointment_change: {
    label: 'Appointment Reschedule / Change',
    labelUr: 'اپائنٹمنٹ کی تبدیلی',
    en: 'Dear {NAME}, your appointment schedule at {CLINIC} has been updated. Please contact reception to confirm the new timing.',
    ur: 'محترم {NAME}، {CLINIC} میں آپ کی اپائنٹمنٹ کا وقت تبدیل کر دیا گیا ہے۔ نئے وقت کی تصدیق کے لیے ریسیپشن سے رابطہ کریں۔',
  },
  followup_reminder: {
    label: 'Follow-up Visit Reminder',
    labelUr: 'فالو اپ یاد دہانی',
    en: 'Dear {NAME}, this is a gentle reminder from {CLINIC} for your scheduled follow-up checkup. Please bring your previous prescription.',
    ur: 'محترم {NAME}، {CLINIC} کی جانب سے آپ کے فالو اپ معائنے کی یاد دہانی ہے۔ براہ کرم پچھلا نسخہ ساتھ لائیں۔',
  },
  lab_ready: {
    label: 'Lab Report Ready',
    labelUr: 'لیب رپورٹ تیار ہے',
    en: 'Dear {NAME}, your laboratory test report is ready for collection at {CLINIC} reception. Bring your receipt or ID ({ID}).',
    ur: 'محترم {NAME}، آپ کی لیبارٹری رپورٹ {CLINIC} پر تیار ہے۔ براہ کرم رسید یا مریض آئی ڈی ({ID}) کے ساتھ وصول کریں۔',
  },
  payment_receipt: {
    label: 'Payment Receipt Notice',
    labelUr: 'ادائیگی کی رسید',
    en: 'Dear {NAME}, thank you for your payment at {CLINIC}. Your receipt is available at the billing desk.',
    ur: 'محترم {NAME}، {CLINIC} میں ادائیگی کا شکریہ۔ آپ کی رسید بلنگ کاؤنٹر سے حاصل کی جا سکتی ہے۔',
  },
  token_call: {
    label: 'Token Turn Alert',
    labelUr: 'ٹوکن باری کا پیغام',
    en: 'Dear {NAME}, your token turn at {CLINIC} is approaching. Please proceed to the waiting lounge near the doctor room.',
    ur: 'محترم {NAME}، {CLINIC} میں آپ کے ٹوکن کی باری قریب ہے۔ براہ کرم ڈاکٹر کے کمرے کے باہر انتظار گاہ میں تشریف لے آئیں۔',
  },
  custom: {
    label: 'Custom Message',
    labelUr: 'اپنا پیغام لکھیں',
    en: '',
    ur: '',
  },
};

export const MessagesPage: React.FC<{ lang: Lang; clinicName: string; isSuperAdmin: boolean }> = ({
  lang,
  clinicName,
  isSuperAdmin,
}) => {
  const [tab, setTab] = useState<'send' | 'logs' | 'settings'>('send');
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [logs, setLogs] = useState<MessageLogRow[]>([]);
  const [config, setConfig] = useState<GatewayConfig | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Send tab state
  const [channel, setChannel] = useState<'whatsapp' | 'sms'>('whatsapp');
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  const [templateType, setTemplateType] = useState<TemplateKey>('appointment_confirm');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<{
    status: string;
    deliveryConfirmed: boolean;
    providerResponse: string;
    manualWhatsAppUrl: string | null;
  } | null>(null);

  // Settings tab state (tokens are never fetched — only updated if entered)
  const [cfgForm, setCfgForm] = useState({
    whatsapp_api_enabled: false,
    whatsapp_phone_number_id: '',
    whatsapp_api_version: 'v21.0',
    whatsapp_api_token: '',
    sms_api_enabled: false,
    sms_gateway_url: '',
    sms_sender_id: 'PakSoft',
    sms_api_key: '',
  });
  const [savingCfg, setSavingCfg] = useState(false);

  const applyTemplate = useCallback(
    (tplKey: TemplateKey, l: Lang, nameVal: string, codeVal: string) => {
      const tpl = TEMPLATES[tplKey];
      const base = l === 'ur' ? tpl.ur : tpl.en;
      if (!base) return;
      setMessageBody(
        base
          .replace(/\{NAME\}/g, nameVal || (l === 'ur' ? 'مریض' : 'Patient'))
          .replace(/\{CLINIC\}/g, clinicName || 'PakSoft Medical Center')
          .replace(/\{ID\}/g, codeVal || '—')
      );
    },
    [clinicName]
  );

  const loadData = useCallback(async () => {
    try {
      const [pRes, lRes, cRes] = await Promise.all([
        apiRequest<{ patients: PatientOption[] }>('/api/patients'),
        apiRequest<{ logs: MessageLogRow[] }>('/api/messages/logs'),
        apiRequest<GatewayConfig>('/api/messages/config'),
      ]);
      setPatients(pRes.patients || []);
      setLogs(lRes.logs || []);
      setConfig(cRes);
      setCfgForm((prev) => ({
        ...prev,
        whatsapp_api_enabled: cRes.whatsapp_api_enabled,
        whatsapp_phone_number_id: cRes.whatsapp_phone_number_id || '',
        whatsapp_api_version: cRes.whatsapp_api_version || 'v21.0',
        sms_api_enabled: cRes.sms_api_enabled,
        sms_gateway_url: cRes.sms_gateway_url || '',
        sms_sender_id: cRes.sms_sender_id || 'PakSoft',
      }));
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load alerts module.' });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!messageBody && templateType !== 'custom') {
      applyTemplate(templateType, msgLang, recipientName, '');
    }
  }, [applyTemplate, messageBody, msgLang, recipientName, templateType]);

  const handleSelectPatient = (idStr: string) => {
    setSelectedPatientId(idStr);
    const p = patients.find((x) => String(x.id) === idStr);
    if (p) {
      setRecipientName(p.full_name);
      setPhone(p.whatsapp || p.phone || '');
      if (templateType !== 'custom') {
        applyTemplate(templateType, msgLang, p.full_name, p.patient_code);
      }
    }
  };

  const handleSend = async (e: React.FormEvent, mode: 'auto' | 'manual' = 'auto') => {
    e.preventDefault();
    setLastResult(null);
    if (!consent) {
      setNotice({ kind: 'error', message: lang === 'ur' ? 'براہ کرم پہلے مریض کی رضامندی کی تصدیق کریں۔' : 'Please confirm patient consent before sending or logging this alert.' });
      return;
    }
    setSending(true);
    try {
      const res = await apiRequest<{
        id: number;
        status: string;
        deliveryConfirmed: boolean;
        providerResponse: string;
        manualWhatsAppUrl: string | null;
      }>('/api/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          template_type: templateType,
          language: msgLang,
          patient_id: selectedPatientId ? Number(selectedPatientId) : null,
          recipient_name: recipientName,
          phone,
          message_body: messageBody,
          patient_consent: consent,
          mode,
        }),
      });
      setLastResult(res);
      setNotice({
        kind: res.deliveryConfirmed ? 'success' : 'info',
        message: res.deliveryConfirmed
          ? 'Alert accepted by messaging gateway.'
          : 'Manual WhatsApp share link prepared (delivery is not confirmed automatically).',
      });
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { message?: string; data?: { providerResponse?: string; manualWhatsAppUrl?: string | null } };
      if (apiErr.data?.providerResponse) {
        setLastResult({
          status: 'failed',
          deliveryConfirmed: false,
          providerResponse: apiErr.data.providerResponse,
          manualWhatsAppUrl: apiErr.data.manualWhatsAppUrl || null,
        });
      }
      setNotice({ kind: 'error', message: apiErr.data?.providerResponse || apiErr.message || 'Alert sending failed.' });
      loadData();
    } finally {
      setSending(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      await apiRequest('/api/messages/config', {
        method: 'PUT',
        body: JSON.stringify({
          whatsapp_api_enabled: cfgForm.whatsapp_api_enabled,
          whatsapp_phone_number_id: cfgForm.whatsapp_phone_number_id,
          whatsapp_api_version: cfgForm.whatsapp_api_version,
          ...(cfgForm.whatsapp_api_token.trim() ? { whatsapp_api_token: cfgForm.whatsapp_api_token.trim() } : {}),
          sms_api_enabled: cfgForm.sms_api_enabled,
          sms_gateway_url: cfgForm.sms_gateway_url,
          sms_sender_id: cfgForm.sms_sender_id,
          ...(cfgForm.sms_api_key.trim() ? { sms_api_key: cfgForm.sms_api_key.trim() } : {}),
        }),
      });
      setCfgForm((prev) => ({ ...prev, whatsapp_api_token: '', sms_api_key: '' }));
      setNotice({ kind: 'success', message: 'Messaging gateway settings saved securely on server.' });
      loadData();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to save gateway config.' });
    } finally {
      setSavingCfg(false);
    }
  };

  const waApiReady = config?.whatsapp_api_enabled && config?.whatsapp_token_configured && config?.whatsapp_phone_number_id;
  const smsApiReady = config?.sms_api_enabled && config?.sms_gateway_url;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'واٹس ایپ اور ایس ایم ایس الرٹس' : 'WhatsApp & SMS Alerts'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Appointment confirmations, reminders, lab report alerts, payment receipts, and honest delivery logs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('send')}
            className={tab === 'send' ? btnPrimaryCls : btnSecondaryCls}
          >
            <Send className="h-3.5 w-3.5" /> Send Alert
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('logs');
              loadData();
            }}
            className={tab === 'logs' ? btnPrimaryCls : btnSecondaryCls}
          >
            <MessageCircle className="h-3.5 w-3.5" /> History ({logs.length})
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={tab === 'settings' ? btnPrimaryCls : btnSecondaryCls}
            >
              <Settings2 className="h-3.5 w-3.5" /> Gateways
            </button>
          )}
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      {tab === 'send' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={(e) => handleSend(e, 'auto')} className={`${cardCls} lg:col-span-8 p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('whatsapp')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border ${
                    channel === 'whatsapp'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('sms')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border ${
                    channel === 'sms'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  SMS
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Message Language:</span>
                <button
                  type="button"
                  onClick={() => {
                    setMsgLang('en');
                    const p = patients.find((x) => String(x.id) === selectedPatientId);
                    if (templateType !== 'custom') applyTemplate(templateType, 'en', recipientName, p?.patient_code || '');
                  }}
                  className={`rounded px-2 py-1 cursor-pointer ${msgLang === 'en' ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-slate-100 dark:bg-slate-800'}`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMsgLang('ur');
                    const p = patients.find((x) => String(x.id) === selectedPatientId);
                    if (templateType !== 'custom') applyTemplate(templateType, 'ur', recipientName, p?.patient_code || '');
                  }}
                  className={`rounded px-2 py-1 cursor-pointer ${msgLang === 'ur' ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-slate-100 dark:bg-slate-800'}`}
                >
                  اردو
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Select Patient (Optional)</label>
                <select className={inputCls} value={selectedPatientId} onChange={(e) => handleSelectPatient(e.target.value)}>
                  <option value="">Manual entry...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.patient_code} — {p.full_name} ({p.whatsapp || p.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Message Template</label>
                <select
                  className={inputCls}
                  value={templateType}
                  onChange={(e) => {
                    const next = e.target.value as TemplateKey;
                    setTemplateType(next);
                    const p = patients.find((x) => String(x.id) === selectedPatientId);
                    if (next !== 'custom') applyTemplate(next, msgLang, recipientName, p?.patient_code || '');
                  }}
                >
                  {Object.entries(TEMPLATES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {lang === 'ur' ? v.labelUr : v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Recipient Name</label>
                <input className={inputCls} value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Patient name" />
              </div>
              <div>
                <label className={labelCls}>Mobile / WhatsApp Number *</label>
                <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03XX-XXXXXXX" required />
              </div>
            </div>

            <div>
              <label className={labelCls}>Message Body *</label>
              <textarea
                rows={4}
                dir={msgLang === 'ur' ? 'rtl' : 'ltr'}
                className={inputCls}
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                required
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                I confirm the patient has consented to receive clinic alerts via {channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} on this number.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button type="submit" disabled={sending} className={btnPrimaryCls}>
                <Send className="h-4 w-4" />
                <span>
                  {sending
                    ? 'Processing...'
                    : channel === 'whatsapp' && !waApiReady
                      ? 'Prepare Manual WhatsApp Link'
                      : `Send via ${channel === 'whatsapp' ? 'WhatsApp API' : 'SMS Gateway'}`}
                </span>
              </button>
              {channel === 'whatsapp' && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={(e) => handleSend(e as unknown as React.FormEvent, 'manual')}
                  className={btnSecondaryCls}
                >
                  Log &amp; Prepare wa.me Link
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-4 space-y-4">
            <div className={`${cardCls} p-4 space-y-3 text-xs`}>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Delivery Configuration</h3>
              <div className="space-y-2 text-slate-600 dark:text-slate-300">
                <p className="flex items-center justify-between">
                  <span>WhatsApp Business API:</span>
                  <strong className={waApiReady ? 'text-emerald-600' : 'text-amber-600'}>
                    {waApiReady ? 'Configured' : 'Manual Mode'}
                  </strong>
                </p>
                <p className="flex items-center justify-between">
                  <span>HTTPS SMS Gateway:</span>
                  <strong className={smsApiReady ? 'text-emerald-600' : 'text-amber-600'}>
                    {smsApiReady ? 'Configured' : 'Not Configured'}
                  </strong>
                </p>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                This clinic server never fakes delivery confirmations. Messages are marked <strong>sent</strong> only when an external provider returns HTTP 2xx. In manual mode, WhatsApp opens via <code>wa.me</code> and is logged as <strong>manual_shared</strong>.
              </p>
            </div>

            {lastResult && (
              <div className={`${cardCls} p-4 space-y-3 text-xs`}>
                <div className="flex items-center gap-2 font-semibold">
                  {lastResult.deliveryConfirmed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                  )}
                  <span className="capitalize">Status: {lastResult.status.replace('_', ' ')}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{lastResult.providerResponse}</p>
                {lastResult.manualWhatsAppUrl && (
                  <a
                    href={lastResult.manualWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${btnPrimaryCls} w-full justify-center`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open in WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Message History &amp; Failed Logs</h2>
            <button type="button" onClick={loadData} className={btnSecondaryCls}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          {logs.length === 0 ? (
            <EmptyState
              title="No messages logged yet"
              description="Send a WhatsApp alert or SMS notification to keep an auditable log of clinic communications."
              actionLabel="Send First Alert"
              onAction={() => setTab('send')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Date</th>
                    <th className="px-4 py-2.5 text-start">Channel</th>
                    <th className="px-4 py-2.5 text-start">Recipient</th>
                    <th className="px-4 py-2.5 text-start">Template / Message</th>
                    <th className="px-4 py-2.5 text-start">Status</th>
                    <th className="px-4 py-2.5 text-start">Provider Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">{formatDate(row.created_at)}</td>
                      <td className="px-4 py-2.5 uppercase font-medium">{row.channel}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{row.patient_name || row.recipient_name || '—'}</p>
                        <p className="font-mono text-slate-500">{row.phone}</p>
                      </td>
                      <td className="px-4 py-2.5 max-w-xs truncate" title={row.message_body}>
                        <span className="font-medium text-blue-700 dark:text-blue-400">{row.template_type}</span>: {row.message_body}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`font-semibold capitalize ${
                            row.status === 'sent'
                              ? 'text-emerald-600'
                              : row.status === 'failed'
                                ? 'text-red-600'
                                : 'text-amber-600'
                          }`}
                        >
                          {row.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 max-w-xs truncate text-slate-500" title={row.provider_response}>
                        {row.provider_response}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && isSuperAdmin && (
        <form onSubmit={handleSaveConfig} className={`${cardCls} p-5 space-y-6 max-w-3xl`}>
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2">
              WhatsApp Business Cloud API (Optional)
            </h2>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={cfgForm.whatsapp_api_enabled}
                onChange={(e) => setCfgForm({ ...cfgForm, whatsapp_api_enabled: e.target.checked })}
              />
              Enable automatic sending via WhatsApp Business Cloud API
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Phone Number ID</label>
                <input
                  className={inputCls}
                  value={cfgForm.whatsapp_phone_number_id}
                  onChange={(e) => setCfgForm({ ...cfgForm, whatsapp_phone_number_id: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Graph API Version</label>
                <input
                  className={inputCls}
                  value={cfgForm.whatsapp_api_version}
                  onChange={(e) => setCfgForm({ ...cfgForm, whatsapp_api_version: e.target.value })}
                  placeholder="v21.0"
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>
                  Access Token ({config?.whatsapp_token_configured ? 'Configured on server — enter only to replace' : 'Not set'})
                </label>
                <input
                  type="password"
                  className={inputCls}
                  value={cfgForm.whatsapp_api_token}
                  onChange={(e) => setCfgForm({ ...cfgForm, whatsapp_api_token: e.target.value })}
                  placeholder="Stored server-side only; never exposed to browser"
                  autoComplete="new-password"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2">
              HTTPS SMS Gateway (Optional)
            </h2>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={cfgForm.sms_api_enabled}
                onChange={(e) => setCfgForm({ ...cfgForm, sms_api_enabled: e.target.checked })}
              />
              Enable automatic sending via clinic SMS gateway
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={labelCls}>Gateway HTTPS Endpoint URL</label>
                <input
                  type="url"
                  className={inputCls}
                  value={cfgForm.sms_gateway_url}
                  onChange={(e) => setCfgForm({ ...cfgForm, sms_gateway_url: e.target.value })}
                  placeholder="https://sms-provider.example.com/api/send"
                />
              </div>
              <div>
                <label className={labelCls}>Sender ID</label>
                <input
                  className={inputCls}
                  value={cfgForm.sms_sender_id}
                  onChange={(e) => setCfgForm({ ...cfgForm, sms_sender_id: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>
                  API Key ({config?.sms_key_configured ? 'Configured on server' : 'Not set'})
                </label>
                <input
                  type="password"
                  className={inputCls}
                  value={cfgForm.sms_api_key}
                  onChange={(e) => setCfgForm({ ...cfgForm, sms_api_key: e.target.value })}
                  placeholder="Enter new key to replace"
                  autoComplete="new-password"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={savingCfg} className={btnPrimaryCls}>
              {savingCfg ? 'Saving...' : 'Save Gateway Settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

import dns from 'node:dns/promises';
import net from 'node:net';
import type { Express, Response } from 'express';
import { type AuthedRequest, requireAuth, requirePermission } from './auth.ts';
import { getDb, logAudit, nowIso } from './db.ts';

const MESSAGE_SETTINGS_KEYS = [
  'whatsapp_api_enabled',
  'whatsapp_phone_number_id',
  'whatsapp_api_token',
  'whatsapp_api_version',
  'sms_api_enabled',
  'sms_gateway_url',
  'sms_api_key',
  'sms_sender_id',
] as const;

function getSetting(key: string): string {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value || '';
}

function setSetting(key: string, value: string): void {
  getDb()
    .prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run(key, value, nowIso());
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  return false;
}

async function validatePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid gateway URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Gateway URL must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or loopback gateway hosts are not allowed.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrLoopbackIp(host)) {
      throw new Error('Private or loopback gateway IPs are not allowed.');
    }
    return parsed;
  }
  const resolved = await dns.lookup(host, { all: true });
  if (resolved.length === 0 || resolved.some((r) => isPrivateOrLoopbackIp(r.address))) {
    throw new Error('Gateway hostname resolves to a restricted address.');
  }
  return parsed;
}

export function normalizePhoneForWhatsApp(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

export function registerMessageRoutes(app: Express): void {
  // Masked configuration status (never leaks secret API tokens to browser)
  app.get('/api/messages/config', requireAuth, requirePermission('messages', 'settings', 'appointments', 'billing'), (_req: AuthedRequest, res: Response) => {
    const waToken = process.env.WHATSAPP_API_TOKEN || getSetting('whatsapp_api_token');
    const smsKey = process.env.SMS_API_KEY || getSetting('sms_api_key');
    res.json({
      whatsapp_api_enabled: getSetting('whatsapp_api_enabled') === 'true',
      whatsapp_phone_number_id: getSetting('whatsapp_phone_number_id'),
      whatsapp_api_version: getSetting('whatsapp_api_version') || 'v21.0',
      whatsapp_token_configured: waToken.trim().length > 0,
      sms_api_enabled: getSetting('sms_api_enabled') === 'true',
      sms_gateway_url: getSetting('sms_gateway_url'),
      sms_sender_id: getSetting('sms_sender_id'),
      sms_key_configured: smsKey.trim().length > 0,
    });
  });

  app.put('/api/messages/config', requireAuth, requirePermission('settings'), async (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string | boolean | undefined>;
    try {
      if (b.sms_gateway_url && String(b.sms_gateway_url).trim()) {
        await validatePublicHttpsUrl(String(b.sms_gateway_url).trim());
      }
      if (b.whatsapp_api_enabled !== undefined) {
        setSetting('whatsapp_api_enabled', b.whatsapp_api_enabled ? 'true' : 'false');
      }
      if (b.whatsapp_phone_number_id !== undefined) {
        setSetting('whatsapp_phone_number_id', String(b.whatsapp_phone_number_id).trim());
      }
      if (b.whatsapp_api_version !== undefined) {
        const ver = String(b.whatsapp_api_version).trim();
        if (/^v\d+\.\d+$/.test(ver)) setSetting('whatsapp_api_version', ver);
      }
      // Only update token when user submits a non-empty replacement
      if (typeof b.whatsapp_api_token === 'string' && b.whatsapp_api_token.trim().length > 0) {
        setSetting('whatsapp_api_token', b.whatsapp_api_token.trim());
      } else if (b.clear_whatsapp_token === true) {
        setSetting('whatsapp_api_token', '');
      }
      if (b.sms_api_enabled !== undefined) {
        setSetting('sms_api_enabled', b.sms_api_enabled ? 'true' : 'false');
      }
      if (b.sms_gateway_url !== undefined) {
        setSetting('sms_gateway_url', String(b.sms_gateway_url).trim());
      }
      if (b.sms_sender_id !== undefined) {
        setSetting('sms_sender_id', String(b.sms_sender_id).trim());
      }
      if (typeof b.sms_api_key === 'string' && b.sms_api_key.trim().length > 0) {
        setSetting('sms_api_key', b.sms_api_key.trim());
      } else if (b.clear_sms_key === true) {
        setSetting('sms_api_key', '');
      }

      logAudit(
        getDb(),
        req.authUser!.id,
        req.authUser!.username,
        'UPDATE_MESSAGE_GATEWAY',
        'messages',
        `Updated keys: ${MESSAGE_SETTINGS_KEYS.filter((k) => k in b).join(', ')}`,
        req.ip || ''
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid configuration.' });
    }
  });

  app.get('/api/messages/logs', requireAuth, requirePermission('messages', 'appointments', 'billing', 'settings', 'reports'), (_req: AuthedRequest, res: Response) => {
    const logs = getDb()
      .prepare(
        `SELECT ml.*, p.full_name as patient_name, p.patient_code
         FROM message_logs ml
         LEFT JOIN patients p ON p.id = ml.patient_id
         ORDER BY ml.id DESC
         LIMIT 200`
      )
      .all();
    res.json({ logs });
  });

  // Send WhatsApp or SMS alert (falls back to honest manual wa.me share link when API not configured)
  app.post('/api/messages/send', requireAuth, requirePermission('messages', 'appointments', 'billing', 'patients', 'lab', 'tokens'), async (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      channel?: 'whatsapp' | 'sms';
      template_type?: string;
      language?: 'en' | 'ur';
      patient_id?: number | null;
      recipient_name?: string;
      phone?: string;
      message_body?: string;
      patient_consent?: boolean;
      mode?: 'auto' | 'manual';
    };

    const channel = b.channel === 'sms' ? 'sms' : 'whatsapp';
    const rawPhone = String(b.phone || '').trim();
    const messageBody = String(b.message_body || '').trim();
    if (!rawPhone || !messageBody) {
      res.status(400).json({ error: 'Recipient phone number and message body are required.' });
      return;
    }
    if (!b.patient_consent) {
      res.status(400).json({ error: 'Please confirm patient consent before sending or logging this alert.' });
      return;
    }

    const normalizedPhone = normalizePhoneForWhatsApp(rawPhone);
    const manualWhatsAppUrl =
      channel === 'whatsapp'
        ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageBody)}`
        : null;

    let status: 'sent' | 'manual_shared' | 'failed' = 'manual_shared';
    let providerResponse = 'API not configured — prepared manual share link (delivery not confirmed).';
    let deliveryConfirmed = false;

    const tryAutoApi = b.mode !== 'manual';

    if (channel === 'whatsapp' && tryAutoApi) {
      const enabled = getSetting('whatsapp_api_enabled') === 'true';
      const phoneNumberId = getSetting('whatsapp_phone_number_id').trim();
      const apiToken = (process.env.WHATSAPP_API_TOKEN || getSetting('whatsapp_api_token')).trim();
      const version = /^v\d+\.\d+$/.test(getSetting('whatsapp_api_version'))
        ? getSetting('whatsapp_api_version')
        : 'v21.0';

      if (enabled && phoneNumberId && apiToken) {
        try {
          const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`;
          const apiRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: normalizedPhone,
              type: 'text',
              text: { body: messageBody },
            }),
            signal: AbortSignal.timeout(10000),
          });
          const bodyText = await apiRes.text();
          if (apiRes.ok) {
            status = 'sent';
            deliveryConfirmed = true;
            providerResponse = `WhatsApp Business API accepted (${apiRes.status})`;
          } else {
            status = 'failed';
            providerResponse = `API HTTP ${apiRes.status}: ${bodyText.slice(0, 240)}`;
          }
        } catch (err) {
          status = 'failed';
          providerResponse = err instanceof Error ? err.message : 'WhatsApp API connection failed';
        }
      }
    } else if (channel === 'sms' && tryAutoApi) {
      const enabled = getSetting('sms_api_enabled') === 'true';
      const gatewayUrl = getSetting('sms_gateway_url').trim();
      const apiKey = (process.env.SMS_API_KEY || getSetting('sms_api_key')).trim();
      const senderId = getSetting('sms_sender_id').trim() || 'PakSoft';

      if (enabled && gatewayUrl) {
        try {
          const safeUrl = await validatePublicHttpsUrl(gatewayUrl);
          const apiRes = await fetch(safeUrl.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            },
            body: JSON.stringify({
              to: normalizedPhone,
              message: messageBody,
              sender: senderId,
            }),
            signal: AbortSignal.timeout(10000),
          });
          const bodyText = await apiRes.text();
          if (apiRes.ok) {
            status = 'sent';
            deliveryConfirmed = true;
            providerResponse = `SMS Gateway accepted (${apiRes.status})`;
          } else {
            status = 'failed';
            providerResponse = `SMS HTTP ${apiRes.status}: ${bodyText.slice(0, 240)}`;
          }
        } catch (err) {
          status = 'failed';
          providerResponse = err instanceof Error ? err.message : 'SMS gateway error';
        }
      } else {
        status = 'failed';
        providerResponse = 'SMS gateway credentials are not configured. Configure under Message Settings.';
      }
    }

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO message_logs (channel, template_type, language, patient_id, recipient_name, phone, message_body, status, provider_response, consent_confirmed, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        channel,
        String(b.template_type || 'custom'),
        b.language === 'ur' ? 'ur' : 'en',
        b.patient_id ? Number(b.patient_id) : null,
        String(b.recipient_name || '').trim(),
        rawPhone,
        messageBody,
        status,
        providerResponse,
        req.authUser!.username,
        nowIso()
      );

    logAudit(db, req.authUser!.id, req.authUser!.username, `MESSAGE_${status.toUpperCase()}`, 'messages', `${channel} to ${rawPhone}`, req.ip || '');

    res.status(status === 'failed' ? 502 : 201).json({
      id: Number(info.lastInsertRowid),
      status,
      deliveryConfirmed,
      providerResponse,
      manualWhatsAppUrl,
    });
  });
}

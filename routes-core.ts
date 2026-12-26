import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
interface ZipArchive {
  on(event: string, listener: (err?: Error) => void): void;
  pipe(dest: NodeJS.WritableStream): void;
  directory(dirpath: string, destpath: string): void;
  file(filepath: string, data: { name: string }): void;
  finalize(): Promise<void>;
}
const archiverMod = require('archiver') as {
  ZipArchive?: new (options?: { zlib?: { level?: number } }) => ZipArchive;
} & ((format: string, options?: { zlib?: { level?: number } }) => ZipArchive);
function createZipArchive(level = 6): ZipArchive {
  if (typeof archiverMod.ZipArchive === 'function') {
    return new archiverMod.ZipArchive({ zlib: { level } });
  }
  return archiverMod('zip', { zlib: { level } });
}
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Express, Request, Response } from 'express';
import QRCode from 'qrcode';
import {
  type AuthedRequest,
  hashPassword,
  isFirstRunSetupNeeded,
  loadAuthUserById,
  requireAuth,
  requirePermission,
  signToken,
  verifyPassword,
} from './auth.ts';
import {
  BACKUPS_DIR,
  DB_PATH,
  getDb,
  logAudit,
  nowIso,
  reloadDb,
  todayIsoDate,
} from './db.ts';
import { broadcastEvent, getConnectedClientsCount } from './ws.ts';

function getSettingsMap(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function getLocalLanIps(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

export function buildPublicDisplayPayload() {
  const db = getDb();
  const today = todayIsoDate();
  const settings = getSettingsMap();

  const currentTokens = db
    .prepare(
      `SELECT t.id, t.token_number, t.patient_name, t.token_type, t.status, t.called_at, t.priority,
              d.full_name as doctor_name, d.full_name_ur as doctor_name_ur, d.specialization,
              r.room_number, r.room_name, dp.name as department_name, dp.name_ur as department_name_ur
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       LEFT JOIN rooms r ON r.id = t.room_id
       LEFT JOIN departments dp ON dp.id = t.department_id
       WHERE t.token_date = ? AND t.status IN ('calling', 'consulting')
       ORDER BY t.called_at DESC, t.id DESC
       LIMIT 12`
    )
    .all(today);

  const waitingTokens = db
    .prepare(
      `SELECT t.id, t.token_number, t.token_type, t.priority, t.estimated_wait_min,
              d.full_name as doctor_name, r.room_number, dp.name as department_name
       FROM tokens t
       JOIN doctors d ON d.id = t.doctor_id
       LEFT JOIN rooms r ON r.id = t.room_id
       LEFT JOIN departments dp ON dp.id = t.department_id
       WHERE t.token_date = ? AND t.status = 'waiting'
       ORDER BY t.priority DESC, t.token_seq ASC
       LIMIT 24`
    )
    .all(today);

  const doctorBoards = db
    .prepare(
      `SELECT d.id, d.full_name, d.full_name_ur, d.specialization, d.status as doctor_status,
              r.room_number, r.room_name, dp.name as department_name,
              (SELECT token_number FROM tokens WHERE token_date = ? AND doctor_id = d.id AND status IN ('calling','consulting') ORDER BY called_at DESC, id DESC LIMIT 1) as current_token,
              (SELECT token_number FROM tokens WHERE token_date = ? AND doctor_id = d.id AND status = 'waiting' ORDER BY priority DESC, token_seq ASC LIMIT 1) as next_token,
              (SELECT COUNT(*) FROM tokens WHERE token_date = ? AND doctor_id = d.id AND status = 'waiting') as waiting_count
       FROM doctors d
       LEFT JOIN rooms r ON r.id = d.room_id
       LEFT JOIN departments dp ON dp.id = d.department_id
       ORDER BY d.id ASC`
    )
    .all(today, today, today);

  return {
    date: today,
    serverTime: new Date().toISOString(),
    clinicName: settings.clinic_name || 'PakSoft Medical Center',
    clinicNameUr: settings.clinic_name_ur || 'پاک سافٹ میڈیکل سینٹر',
    developerBrand: settings.developer_brand || 'PakSoft Computers',
    tickerEn: settings.display_ticker_en || '',
    tickerUr: settings.display_ticker_ur || '',
    voiceLanguage: settings.voice_language || 'both',
    voiceRate: Number(settings.voice_rate || 0.92),
    voiceVolume: Number(settings.voice_volume || 1.0),
    voiceRepeat: Number(settings.voice_repeat || 2),
    voiceChime: settings.voice_chime !== 'false',
    voiceTemplateEn: settings.voice_template_en || '',
    voiceTemplateUr: settings.voice_template_ur || '',
    currentTokens,
    waitingTokens,
    doctorBoards,
  };
}

export function registerCoreRoutes(app: Express): void {
  // Health / bootstrap status (public)
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const settings = getSettingsMap();
    res.json({
      setupNeeded: isFirstRunSetupNeeded(),
      envPasscodeActive: (process.env.ADMIN_PASSCODE || '').trim().length > 0,
      clinicName: settings.clinic_name || 'PakSoft Medical Center',
      clinicNameUr: settings.clinic_name_ur || 'پاک سافٹ میڈیکل سینٹر',
      developerBrand: settings.developer_brand || 'PakSoft Computers',
      ownerName: settings.owner_name || 'MD Muhammad Kamran',
      currency: settings.currency || 'PKR',
      language: settings.language || 'en',
      themeMode: settings.theme_mode || 'light',
    });
  });

  // One-time first-run Super Admin setup claim (locks permanently once claimed)
  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (!isFirstRunSetupNeeded()) {
      res.status(403).json({ error: 'Initial setup has already been completed.' });
      return;
    }
    const { fullName, username, email, password, clinicName } = req.body as {
      fullName?: string;
      username?: string;
      email?: string;
      password?: string;
      clinicName?: string;
    };
    const cleanUser = (username || '').trim().toLowerCase();
    const cleanName = (fullName || '').trim();
    const cleanPass = password || '';
    if (!cleanName || cleanUser.length < 3) {
      res.status(400).json({ error: 'Full name and username (min 3 chars) are required.' });
      return;
    }
    if (cleanPass.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    const db = getDb();
    const superRole = db
      .prepare('SELECT id FROM roles WHERE name = ?')
      .get('Super Administrator') as { id: number } | undefined;
    if (!superRole) {
      res.status(500).json({ error: 'System roles not initialized.' });
      return;
    }
    const hash = hashPassword(cleanPass);
    const now = nowIso();
    const info = db
      .prepare(
        `INSERT INTO users (username, full_name, email, role_id, password_hash, is_active, last_login_at, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(cleanUser, cleanName, (email || '').trim(), superRole.id, hash, now, now);

    if (clinicName && clinicName.trim()) {
      db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
        'clinic_name',
        clinicName.trim(),
        now
      );
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'setup_claimed',
      'true',
      now
    );
    const userId = Number(info.lastInsertRowid);
    logAudit(db, userId, cleanUser, 'SETUP_ADMIN', 'auth', 'Initial Super Administrator account claimed', req.ip || '');
    const authUser = loadAuthUserById(userId)!;
    const token = signToken(authUser);
    res.status(201).json({ token, user: authUser });
  });

  // Login
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, password } = req.body as { username?: string; password?: string };
    const cleanUser = (username || '').trim().toLowerCase();
    const cleanPass = password || '';
    if (!cleanUser || !cleanPass) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    const db = getDb();

    // Optional ADMIN_PASSCODE override support
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode && cleanUser === 'admin') {
      const a = Buffer.from(cleanPass);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        let adminRow = db.prepare('SELECT id FROM users WHERE username = ?').get('admin') as
          | { id: number }
          | undefined;
        if (!adminRow) {
          const superRole = db
            .prepare('SELECT id FROM roles WHERE name = ?')
            .get('Super Administrator') as { id: number };
          const info = db
            .prepare(
              `INSERT INTO users (username, full_name, email, role_id, password_hash, is_active, last_login_at, created_at)
               VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
            )
            .run('admin', 'MD Muhammad Kamran', 'paksoft497@gmail.com', superRole.id, hashPassword(envPasscode), nowIso(), nowIso());
          adminRow = { id: Number(info.lastInsertRowid) };
        }
        const authUser = loadAuthUserById(adminRow.id)!;
        logAudit(db, authUser.id, authUser.username, 'LOGIN', 'auth', 'Signed in via server passcode', req.ip || '');
        res.json({ token: signToken(authUser), user: authUser });
        return;
      }
    }

    const row = db
      .prepare(
        'SELECT id, username, password_hash, is_active, failed_attempts, locked_until FROM users WHERE lower(username) = ?'
      )
      .get(cleanUser) as
      | {
          id: number;
          username: string;
          password_hash: string;
          is_active: number;
          failed_attempts: number;
          locked_until: string | null;
        }
      | undefined;

    if (!row || row.is_active !== 1) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      res.status(429).json({ error: 'Account temporarily locked after failed attempts. Try again later.' });
      return;
    }

    if (!verifyPassword(cleanPass, row.password_hash)) {
      const attempts = row.failed_attempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        row.id
      );
      logAudit(db, row.id, row.username, 'LOGIN_FAILED', 'auth', `Attempt ${attempts}`, req.ip || '');
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(
      nowIso(),
      row.id
    );
    const authUser = loadAuthUserById(row.id)!;
    logAudit(db, authUser.id, authUser.username, 'LOGIN', 'auth', 'Signed in successfully', req.ip || '');
    res.json({ token: signToken(authUser), user: authUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const db = getDb();
    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(req.authUser!.id) as { password_hash: string };
    if (!verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.authUser!.id);
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CHANGE_PASSWORD', 'auth', 'User changed password', req.ip || '');
    res.json({ ok: true });
  });

  // Public TV/LED Token Display endpoint (no patient PII exposed)
  app.get('/api/public/display', (_req: Request, res: Response) => {
    res.json(buildPublicDisplayPayload());
  });

  // Dashboard metrics & real database charts
  app.get('/api/dashboard', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const today = todayIsoDate();
    const monthPrefix = today.slice(0, 7);

    const scalar = (sql: string, ...params: (string | number)[]) => {
      const r = db.prepare(sql).get(...params) as { v: number | null } | undefined;
      return Number(r?.v ?? 0);
    };

    const totalPatients = scalar('SELECT COUNT(*) as v FROM patients');
    const todayPatients = scalar('SELECT COUNT(*) as v FROM patients WHERE registration_date = ?', today);
    const waitingPatients = scalar('SELECT COUNT(*) as v FROM tokens WHERE token_date = ? AND status = ?', today, 'waiting');
    const currentlyConsulting = scalar("SELECT COUNT(*) as v FROM tokens WHERE token_date = ? AND status IN ('calling','consulting')", today);
    const completedConsultations = scalar('SELECT COUNT(*) as v FROM tokens WHERE token_date = ? AND status = ?', today, 'completed');
    const upcomingAppointments = scalar("SELECT COUNT(*) as v FROM appointments WHERE appointment_date >= ? AND status IN ('scheduled','confirmed')", today);
    const totalDoctors = scalar('SELECT COUNT(*) as v FROM doctors');
    const availableDoctors = scalar("SELECT COUNT(*) as v FROM doctors WHERE status = 'available'");
    const todayRevenue = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE payment_date = ? AND payment_type = 'payment'", today);
    const monthlyRevenue = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE substr(payment_date,1,7) = ? AND payment_type = 'payment'", monthPrefix);
    const pendingPayments = scalar('SELECT COALESCE(SUM(balance_amount), 0) as v FROM invoices WHERE balance_amount > 0');
    const pharmacySales = scalar("SELECT COALESCE(SUM(total_amount), 0) as v FROM pharmacy_transactions WHERE tx_type = 'sale' AND substr(created_at,1,10) = ?", today);
    const labTestsToday = scalar('SELECT COUNT(*) as v FROM lab_orders WHERE substr(created_at,1,10) = ?', today);
    const emergencyPatients = scalar("SELECT COUNT(*) as v FROM tokens WHERE token_date = ? AND token_type = 'emergency' AND status != 'cancelled'", today);
    const staffTotal = scalar("SELECT COUNT(*) as v FROM staff WHERE status = 'active'");
    const staffPresentToday = scalar("SELECT COUNT(*) as v FROM attendance WHERE attendance_date = ? AND status = 'present' AND entity_type = 'staff'", today);

    const lowStockMedicines = db
      .prepare('SELECT id, brand_name, stock_qty, reorder_level FROM medicines WHERE stock_qty <= reorder_level ORDER BY stock_qty ASC LIMIT 8')
      .all();

    const soonExpiryDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const expiringMedicines = db
      .prepare("SELECT id, brand_name, batch_number, expiry_date, stock_qty FROM medicines WHERE expiry_date != '' AND expiry_date <= ? ORDER BY expiry_date ASC LIMIT 8")
      .all(soonExpiryDate);

    // Last 7 days revenue & patient flow chart data
    const chartSeries: Array<{ date: string; label: string; revenue: number; tokens: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
      const rev = scalar("SELECT COALESCE(SUM(amount), 0) as v FROM payments WHERE payment_date = ? AND payment_type = 'payment'", iso);
      const tok = scalar('SELECT COUNT(*) as v FROM tokens WHERE token_date = ?', iso);
      chartSeries.push({ date: iso, label, revenue: rev, tokens: tok });
    }

    const departmentLoad = db
      .prepare(
        `SELECT dp.name, COUNT(t.id) as count
         FROM departments dp
         LEFT JOIN tokens t ON t.department_id = dp.id AND t.token_date = ?
         GROUP BY dp.id
         HAVING count > 0
         ORDER BY count DESC
         LIMIT 6`
      )
      .all(today);

    const recentTokens = db
      .prepare(
        `SELECT t.id, t.token_number, t.patient_name, t.token_type, t.status, t.called_at,
                d.full_name as doctor_name, r.room_number
         FROM tokens t
         JOIN doctors d ON d.id = t.doctor_id
         LEFT JOIN rooms r ON r.id = t.room_id
         WHERE t.token_date = ?
         ORDER BY t.id DESC
         LIMIT 8`
      )
      .all(today);

    const todayAppointments = scalar("SELECT COUNT(*) as v FROM appointments WHERE appointment_date = ? AND status != 'cancelled'", today);
    const pendingConsultations = waitingPatients + currentlyConsulting;

    const recentPatients = db
      .prepare('SELECT id, patient_code, full_name, gender, age_years, phone, blood_group, registration_date FROM patients ORDER BY id DESC LIMIT 6')
      .all();

    const todayAppointmentsList = db
      .prepare(
        `SELECT a.id, a.appointment_code, a.appointment_time, a.status, p.full_name as patient_name, d.full_name as doctor_name
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         WHERE a.appointment_date = ? AND a.status != 'cancelled'
         ORDER BY a.appointment_time ASC
         LIMIT 6`
      )
      .all(today);

    const pendingLabCount = scalar("SELECT COUNT(*) as v FROM lab_orders WHERE status IN ('ordered','collected')");

    res.json({
      date: today,
      stats: {
        totalPatients,
        todayPatients,
        todayAppointments,
        waitingPatients,
        currentlyConsulting,
        pendingConsultations,
        completedConsultations,
        upcomingAppointments,
        totalDoctors,
        availableDoctors,
        todayRevenue,
        monthlyRevenue,
        pendingPayments,
        pharmacySales,
        labTestsToday,
        emergencyPatients,
        staffTotal,
        staffPresentToday,
        pendingLabCount,
      },
      lowStockMedicines,
      expiringMedicines,
      chartSeries,
      departmentLoad,
      recentTokens,
      recentPatients,
      todayAppointmentsList,
      connectedDisplays: getConnectedClientsCount(),
    });
  });

  // Network / LAN discovery info for Android & secondary PCs
  app.get('/api/system/network', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const port = Number(process.env.PORT || 3000);
    const ips = getLocalLanIps();
    const lanUrls = ips.map((ip) => `http://${ip}:${port}`);
    const displayUrls = ips.map((ip) => `http://${ip}:${port}/display`);
    const primaryAppUrl = lanUrls[0] || `http://localhost:${port}`;
    const primaryDisplayUrl = displayUrls[0] || `http://localhost:${port}/display`;

    let lanQrDataUrl = '';
    let displayQrDataUrl = '';
    try {
      [lanQrDataUrl, displayQrDataUrl] = await Promise.all([
        QRCode.toDataURL(primaryAppUrl, { width: 220, margin: 1, errorCorrectionLevel: 'M' }),
        QRCode.toDataURL(primaryDisplayUrl, { width: 220, margin: 1, errorCorrectionLevel: 'M' }),
      ]);
    } catch {
      lanQrDataUrl = '';
      displayQrDataUrl = '';
    }

    res.json({
      hostname: os.hostname(),
      port,
      lanIps: ips,
      lanUrls,
      displayUrls,
      lanQrDataUrl,
      displayQrDataUrl,
      connectedDisplays: getConnectedClientsCount(),
      dbPath: DB_PATH,
    });
  });

  // Settings
  app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ settings: getSettingsMap() });
  });

  app.put('/api/settings', requireAuth, requirePermission('settings'), (req: AuthedRequest, res: Response) => {
    const updates = req.body as Record<string, string | number | boolean>;
    const db = getDb();
    const now = nowIso();
    const allowedKeys = new Set([
      'clinic_name', 'clinic_name_ur', 'developer_brand', 'owner_name', 'address', 'phone', 'email',
      'currency', 'language', 'theme_mode', 'date_format', 'token_format', 'token_start_number',
      'token_reset_daily', 'voice_enabled', 'voice_language', 'voice_name', 'voice_rate',
      'voice_volume', 'voice_repeat', 'voice_chime', 'voice_template_en', 'voice_template_ur',
      'display_ticker_en', 'display_ticker_ur', 'working_hours', 'receipt_footer',
      'prescription_header', 'session_lock_minutes', 'backup_auto_schedule',
    ]);
    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.has(k)) {
        stmt.run(k, String(v ?? ''), now);
      }
    }
    logAudit(db, req.authUser!.id, req.authUser!.username, 'UPDATE_SETTINGS', 'settings', `Updated keys: ${Object.keys(updates).filter(k => allowedKeys.has(k)).join(', ')}`, req.ip || '');
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.json({ settings: getSettingsMap() });
  });

  // Roles & Users management
  app.get('/api/roles', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all() as Array<{
      id: number;
      name: string;
      label_ur: string;
      description: string;
      permissions_json: string;
    }>;
    res.json({
      roles: roles.map((r) => ({ ...r, permissions: JSON.parse(r.permissions_json || '[]') })),
    });
  });

  app.get('/api/users', requireAuth, requirePermission('*'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id, u.doctor_id,
                u.is_active, u.last_login_at, u.created_at, r.name as role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         ORDER BY u.id ASC`
      )
      .all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requirePermission('*'), (req: AuthedRequest, res: Response) => {
    const { username, full_name, email, phone, role_id, doctor_id, password } = req.body as {
      username?: string;
      full_name?: string;
      email?: string;
      phone?: string;
      role_id?: number;
      doctor_id?: number | null;
      password?: string;
    };
    const cleanUser = (username || '').trim().toLowerCase();
    if (!cleanUser || !full_name || !role_id || !password || password.length < 8) {
      res.status(400).json({ error: 'Username, full name, role, and password (min 8 chars) are required.' });
      return;
    }
    const db = getDb();
    try {
      const info = db
        .prepare(
          `INSERT INTO users (username, full_name, email, phone, role_id, doctor_id, password_hash, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(cleanUser, full_name.trim(), (email || '').trim(), (phone || '').trim(), role_id, doctor_id || null, hashPassword(password), nowIso());
      logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_USER', 'users', `Created user ${cleanUser}`, req.ip || '');
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error && e.message.includes('UNIQUE') ? 'Username already exists.' : 'Could not create user.' });
    }
  });

  app.put('/api/users/:id', requireAuth, requirePermission('*'), (req: AuthedRequest, res: Response) => {
    const userId = Number(req.params.id);
    const { full_name, email, phone, role_id, is_active, new_password } = req.body as {
      full_name?: string;
      email?: string;
      phone?: string;
      role_id?: number;
      is_active?: number;
      new_password?: string;
    };
    const db = getDb();
    if (new_password && new_password.length >= 8) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), userId);
    }
    db.prepare(
      'UPDATE users SET full_name = COALESCE(?, full_name), email = COALESCE(?, email), phone = COALESCE(?, phone), role_id = COALESCE(?, role_id), is_active = COALESCE(?, is_active) WHERE id = ?'
    ).run(full_name ?? null, email ?? null, phone ?? null, role_id ?? null, typeof is_active === 'number' ? is_active : null, userId);
    logAudit(db, req.authUser!.id, req.authUser!.username, 'UPDATE_USER', 'users', `Updated user #${userId}`, req.ip || '');
    res.json({ ok: true });
  });

  // Audit logs
  app.get('/api/audit-logs', requireAuth, requirePermission('*'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
    res.json({ logs });
  });

  // Database Backup, Integrity Check, List & Download (path-confined)
  app.get('/api/backups', requireAuth, requirePermission('backups'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 50').all();
    const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    res.json({ backups: rows, integrity: integrity.integrity_check });
  });

  app.post('/api/backups/create', requireAuth, requirePermission('backups'), (req: AuthedRequest, res: Response) => {
    const { notes, backup_type } = req.body as { notes?: string; backup_type?: string };
    const db = getDb();
    // Flush WAL safely before copying SQLite file
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+/, '');
    const fileName = `paksoft-clinic-backup-${stamp}.sqlite`;
    const dest = path.resolve(BACKUPS_DIR, fileName);
    if (!dest.startsWith(BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid backup destination.' });
      return;
    }
    fs.copyFileSync(DB_PATH, dest);
    const size = fs.statSync(dest).size;
    const info = db
      .prepare('INSERT INTO backups (file_name, file_size, backup_type, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(fileName, size, backup_type === 'auto' ? 'auto' : 'manual', notes || '', req.authUser!.username, nowIso());
    logAudit(db, req.authUser!.id, req.authUser!.username, 'CREATE_BACKUP', 'backups', fileName, req.ip || '');
    res.status(201).json({ id: Number(info.lastInsertRowid), file_name: fileName, file_size: size });
  });

  app.get('/api/backups/download/:fileName', requireAuth, requirePermission('backups'), (req: AuthedRequest, res: Response) => {
    const rawName = String(req.params.fileName || '');
    const safeName = path.basename(rawName);
    const target = path.resolve(BACKUPS_DIR, safeName);
    if (!target.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Backup file not found.' });
      return;
    }
    res.download(target, safeName);
  });

  app.get('/api/backups/verify/:fileName', requireAuth, requirePermission('backups'), (req: AuthedRequest, res: Response) => {
    const safeName = path.basename(String(req.params.fileName || ''));
    const target = path.resolve(BACKUPS_DIR, safeName);
    if (!target.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Backup file not found.' });
      return;
    }
    try {
      const checkDb = new DatabaseSync(target, { readOnly: true });
      const result = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      const tables = (checkDb.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table'").get() as { c: number }).c;
      checkDb.close();
      res.json({ ok: result.integrity_check === 'ok', integrity: result.integrity_check, tables, tableCount: tables });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Corrupt or invalid SQLite file.' });
    }
  });

  app.post('/api/backups/import', requireAuth, requirePermission('*'), (req: AuthedRequest, res: Response) => {
    const body = req.body as { fileName?: string; file_name?: string; base64Data?: string; data_base64?: string };
    const fileName = body.fileName || body.file_name;
    const base64Data = body.base64Data || body.data_base64;
    if (!base64Data || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'SQLite backup file data is required.' });
      return;
    }
    const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.length < 100 || buf.length > 25 * 1024 * 1024) {
      res.status(400).json({ error: 'Invalid backup size (must be between 100 bytes and 25 MB).' });
      return;
    }
    const header = buf.subarray(0, 16).toString('utf8');
    if (!header.startsWith('SQLite format 3')) {
      res.status(400).json({ error: 'File is not a valid SQLite database.' });
      return;
    }
    const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+/, '');
    const safeBase = path.basename(String(fileName || 'imported.sqlite')).replace(/[^a-zA-Z0-9._-]/g, '_');
    const savedName = `imported-${stamp}-${safeBase.endsWith('.sqlite') ? safeBase : safeBase + '.sqlite'}`;
    const dest = path.resolve(BACKUPS_DIR, savedName);
    if (!dest.startsWith(BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }
    fs.writeFileSync(dest, buf);
    let tableCount = 0;
    try {
      const checkDb = new DatabaseSync(dest, { readOnly: true });
      const check = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      tableCount = (checkDb.prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type='table'").get() as { c: number }).c;
      checkDb.close();
      if (check.integrity_check !== 'ok') {
        fs.unlinkSync(dest);
        res.status(400).json({ error: 'Imported SQLite file failed integrity check.' });
        return;
      }
    } catch {
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      res.status(400).json({ error: 'Imported file could not be verified as SQLite.' });
      return;
    }
    const db = getDb();
    db.prepare('INSERT INTO backups (file_name, file_size, backup_type, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      savedName,
      buf.length,
      'imported',
      `Imported from ${safeBase}`,
      req.authUser!.username,
      nowIso()
    );
    logAudit(db, req.authUser!.id, req.authUser!.username, 'IMPORT_BACKUP', 'backups', savedName, req.ip || '');
    res.status(201).json({ ok: true, file_name: savedName, file_size: buf.length, tableCount });
  });

  app.post('/api/backups/restore/:fileName', requireAuth, requirePermission('*'), (req: AuthedRequest, res: Response) => {
    const safeName = path.basename(String(req.params.fileName || ''));
    const source = path.resolve(BACKUPS_DIR, safeName);
    if (!source.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(source)) {
      res.status(404).json({ error: 'Backup file not found.' });
      return;
    }
    // Verify integrity of source backup BEFORE touching live database
    try {
      const checkDb = new DatabaseSync(source, { readOnly: true });
      const resCheck = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      checkDb.close();
      if (resCheck.integrity_check !== 'ok') {
        res.status(400).json({ error: 'Backup failed integrity check. Restore aborted safely.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Corrupt SQLite backup file. Restore aborted safely.' });
      return;
    }
    // Safety snapshot before restoring
    const safetyStamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+/, '');
    const safetyPath = path.resolve(BACKUPS_DIR, `pre-restore-${safetyStamp}.sqlite`);
    const db = getDb();
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    fs.copyFileSync(DB_PATH, safetyPath);
    fs.copyFileSync(source, DB_PATH);
    reloadDb();
    logAudit(getDb(), req.authUser!.id, req.authUser!.username, 'RESTORE_BACKUP', 'backups', `Restored from ${safeName}`, req.ip || '');
    broadcastEvent('display:refresh', buildPublicDisplayPayload());
    res.json({ ok: true, restoredFrom: safeName });
  });

  // Download full project ZIP archive (code + prebuilt dist + desktop launchers + docs + SQL schema)
  app.get('/api/system/download-zip', requireAuth, (_req: AuthedRequest, res: Response) => {
    const rootDir = process.cwd();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="PakSoft_Clinic_Management_System_Complete.zip"');

    const archive = createZipArchive(6);
    archive.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    const includeEntries = [
      'INSTALL-AND-RUN.bat',
      'READ-ME-FIRST-URDU-ENGLISH.txt',
      'README.md',
      'package.json',
      'bun.lock',
      'package-lock.json',
      'tsconfig.json',
      'vite.config.ts',
      'index.html',
      'metadata.json',
      '.env.example',
      'server.ts',
      'server',
      'src',
      'public',
      'dist',
      'desktop',
      'docs',
      'database',
    ];

    for (const entry of includeEntries) {
      const fullPath = path.resolve(rootDir, entry);
      if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) continue;
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        archive.directory(fullPath, entry);
      } else {
        archive.file(fullPath, { name: entry });
      }
    }
    archive.finalize();
  });
}

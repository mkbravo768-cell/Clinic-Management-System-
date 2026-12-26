import { CheckCircle2, Download, HardDrive, Network, RefreshCw, Shield, Upload, UserPlus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, downloadAuthedFile } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface SettingsPageProps {
  lang: Lang;
  onSettingsSaved: (s: Record<string, string>) => void;
  isSuperAdmin: boolean;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ lang, onSettingsSaved, isSuperAdmin }) => {
  const [tab, setTab] = useState<'general' | 'voice' | 'network' | 'backups' | 'users' | 'audit'>('general');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [network, setNetwork] = useState<{ hostname: string; port: number; lanUrls: string[]; displayUrls: string[]; lanQrDataUrl?: string; displayQrDataUrl?: string; connectedDisplays: number; dbPath: string } | null>(null);
  const [backups, setBackups] = useState<Array<{ id: number; file_name: string; file_size: number; backup_type: string; created_by: string; created_at: string }>>([]);
  const [integrity, setIntegrity] = useState('ok');
  const [users, setUsers] = useState<Array<{ id: number; username: string; full_name: string; role_name: string; is_active: number; last_login_at: string | null }>>([]);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string }>>([]);
  const [logs, setLogs] = useState<Array<{ id: number; username: string; action: string; module: string; details: string; created_at: string }>>([]);
  const [showUserModal, setShowUserModal] = useState(false);
  const [userForm, setUserForm] = useState({ username: '', full_name: '', email: '', phone: '', role_id: '', doctor_id: '', password: '' });
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);

  const load = useCallback(async () => {
    const [sRes, nRes, rRes] = await Promise.all([
      apiRequest<{ settings: Record<string, string> }>('/api/settings'),
      apiRequest<NonNullable<typeof network>>('/api/system/network'),
      apiRequest<{ roles: Array<{ id: number; name: string }> }>('/api/roles'),
    ]);
    setSettings(sRes.settings);
    setNetwork(nRes);
    setRoles(rRes.roles);

    const bRes = await apiRequest<{ backups: typeof backups; integrity: string }>('/api/backups').catch(() => null);
    if (bRes) {
      setBackups(bRes.backups);
      setIntegrity(bRes.integrity);
    }
    if (isSuperAdmin) {
      const [uRes, lRes, dRes] = await Promise.all([
        apiRequest<{ users: typeof users }>('/api/users').catch(() => ({ users: [] })),
        apiRequest<{ logs: typeof logs }>('/api/audit-logs').catch(() => ({ logs: [] })),
        apiRequest<{ doctors: Array<{ id: number; full_name: string }> }>('/api/doctors').catch(() => ({ doctors: [] })),
      ]);
      setUsers(uRes.users);
      setLogs(lRes.logs);
      setDoctors(dRes.doctors);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ settings: Record<string, string> }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      onSettingsSaved(res.settings);
      setNotice({ kind: 'success', message: 'Clinic settings saved and applied across the system.' });
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const createBackup = async () => {
    try {
      const res = await apiRequest<{ file_name: string }>('/api/backups/create', {
        method: 'POST',
        body: JSON.stringify({ notes: 'Manual backup from Settings' }),
      });
      setNotice({ kind: 'success', message: `Backup created: ${res.file_name}` });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Backup failed.' });
    }
  };

  const restoreBackup = async (fileName: string) => {
    try {
      await apiRequest(`/api/backups/restore/${encodeURIComponent(fileName)}`, { method: 'POST' });
      setNotice({ kind: 'success', message: `Database restored from ${fileName}.` });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Restore failed.' });
    }
  };

  const verifyBackup = async (fileName: string) => {
    try {
      const res = await apiRequest<{ ok: boolean; integrity: string; tableCount: number }>(
        `/api/backups/verify/${encodeURIComponent(fileName)}`
      );
      setNotice({
        kind: res.ok ? 'success' : 'error',
        message: res.ok
          ? `Backup ${fileName} verified OK (${res.tableCount} tables).`
          : `Backup integrity warning: ${res.integrity}`,
      });
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Verification failed.' });
    }
  };

  const importBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      const dataBase64 = btoa(binary);
      const res = await apiRequest<{ file_name: string; tableCount: number }>('/api/backups/import', {
        method: 'POST',
        body: JSON.stringify({ file_name: file.name, data_base64: dataBase64 }),
      });
      setNotice({ kind: 'success', message: `Imported verified SQLite backup: ${res.file_name} (${res.tableCount} tables).` });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Backup import failed.' });
    }
  };

  const setField = (k: string, v: string) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'سیٹنگز، بیک اپ اور سیکیورٹی' : 'Settings, Backups & Desktop Package'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Branding, female voice templates, LAN/Android links, SQLite backups, RBAC users &amp; ZIP archive
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              setNotice({ kind: 'info', message: 'Preparing full project ZIP archive...' });
              await downloadAuthedFile('/api/system/download-zip', 'PakSoft_Clinic_Management_System_Complete.zip');
              setNotice({ kind: 'success', message: 'ZIP archive downloaded with source code, pre-built dist/, Windows .bat launchers, and setup guides.' });
            } catch (err) {
              setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'ZIP download failed.' });
            }
          }}
          className={btnPrimaryCls}
        >
          <Download className="h-4 w-4" /> Download Complete ZIP Package
        </button>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {(['general', 'voice', 'network', 'backups', ...(isSuperAdmin ? ['users', 'audit'] : [])] as Array<typeof tab>).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${tab === t ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
            {t}
          </button>
        ))}
      </div>

      {(tab === 'general' || tab === 'voice') && (
        <form onSubmit={saveSettings} className={`${cardCls} p-6 space-y-5`}>
          {tab === 'general' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className={labelCls}>Clinic Name (English)</label><input className={inputCls} value={settings.clinic_name || ''} onChange={(e) => setField('clinic_name', e.target.value)} /></div>
              <div><label className={labelCls}>Clinic Name (Urdu)</label><input className={inputCls} value={settings.clinic_name_ur || ''} onChange={(e) => setField('clinic_name_ur', e.target.value)} /></div>
              <div><label className={labelCls}>Developer / Brand</label><input className={inputCls} value={settings.developer_brand || ''} onChange={(e) => setField('developer_brand', e.target.value)} /></div>
              <div><label className={labelCls}>Owner Name</label><input className={inputCls} value={settings.owner_name || ''} onChange={(e) => setField('owner_name', e.target.value)} /></div>
              <div><label className={labelCls}>Address</label><input className={inputCls} value={settings.address || ''} onChange={(e) => setField('address', e.target.value)} /></div>
              <div><label className={labelCls}>Phone Number</label><input className={inputCls} value={settings.phone || ''} onChange={(e) => setField('phone', e.target.value)} /></div>
              <div><label className={labelCls}>Currency</label><input className={inputCls} value={settings.currency || 'PKR'} onChange={(e) => setField('currency', e.target.value)} /></div>
              <div><label className={labelCls}>Default Language</label><select className={inputCls} value={settings.language || 'en'} onChange={(e) => setField('language', e.target.value)}><option value="en">English (LTR)</option><option value="ur">Urdu (RTL / اردو)</option></select></div>
              <div><label className={labelCls}>Token Format</label><input className={inputCls} value={settings.token_format || '{PREFIX}-{NUM}'} onChange={(e) => setField('token_format', e.target.value)} /></div>
              <div><label className={labelCls}>Token Starting Number</label><input type="number" className={inputCls} value={settings.token_start_number || '1'} onChange={(e) => setField('token_start_number', e.target.value)} /></div>
              <div><label className={labelCls}>Working Hours</label><input className={inputCls} value={settings.working_hours || ''} onChange={(e) => setField('working_hours', e.target.value)} /></div>
              <div><label className={labelCls}>Session Auto-Lock (Minutes)</label><input type="number" className={inputCls} value={settings.session_lock_minutes || '30'} onChange={(e) => setField('session_lock_minutes', e.target.value)} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>TV Display Scrolling Ticker (English)</label><input className={inputCls} value={settings.display_ticker_en || ''} onChange={(e) => setField('display_ticker_en', e.target.value)} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>TV Display Scrolling Ticker (Urdu)</label><input className={inputCls} value={settings.display_ticker_ur || ''} onChange={(e) => setField('display_ticker_ur', e.target.value)} /></div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className={labelCls}>Voice Announcement Mode</label><select className={inputCls} value={settings.voice_language || 'both'} onChange={(e) => setField('voice_language', e.target.value)}><option value="both">Urdu &amp; English (Both)</option><option value="en">English Only</option><option value="ur">Urdu Only</option></select></div>
              <div><label className={labelCls}>Repeat Count</label><select className={inputCls} value={settings.voice_repeat || '2'} onChange={(e) => setField('voice_repeat', e.target.value)}><option value="1">1 time</option><option value="2">2 times</option><option value="3">3 times</option></select></div>
              <div><label className={labelCls}>Speaking Speed ({settings.voice_rate || '0.92'}x)</label><input type="range" min="0.65" max="1.3" step="0.05" className="w-full accent-blue-600" value={settings.voice_rate || '0.92'} onChange={(e) => setField('voice_rate', e.target.value)} /></div>
              <div><label className={labelCls}>Volume ({Math.round(Number(settings.voice_volume || 1) * 100)}%)</label><input type="range" min="0" max="1" step="0.1" className="w-full accent-blue-600" value={settings.voice_volume || '1'} onChange={(e) => setField('voice_volume', e.target.value)} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>English Announcement Template</label><input className={inputCls} value={settings.voice_template_en || ''} onChange={(e) => setField('voice_template_en', e.target.value)} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Urdu Announcement Template</label><input className={inputCls} value={settings.voice_template_ur || ''} onChange={(e) => setField('voice_template_ur', e.target.value)} /></div>
              <p className="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400">
                Available placeholders: <span className="font-mono">{'{TOKEN}'}</span>, <span className="font-mono">{'{PATIENT}'}</span>, <span className="font-mono">{'{ROOM}'}</span>, <span className="font-mono">{'{DOCTOR}'}</span>
              </p>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={settings.voice_chime !== 'false'} onChange={(e) => setField('voice_chime', e.target.checked ? 'true' : 'false')} className="accent-blue-600" /> Play soft medical bell chime before announcing</label>
            </div>
          )}
          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="submit" className={btnPrimaryCls}>Save Settings</button>
          </div>
        </form>
      )}

      {tab === 'network' && network && (
        <div className={`${cardCls} p-6 space-y-5`}>
          <div className="flex items-center gap-2">
            <Network className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-semibold">
              {lang === 'ur' ? 'موبائل وائی فائی اور لوکل نیٹ ورک (QR Code)' : 'Local Wi-Fi / LAN & Android QR Pairing'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {lang === 'ur'
              ? 'ایک ہی Wi-Fi نیٹ ورک پر موجود اینڈرائیڈ موبائل، ٹیبلیٹ یا سمارٹ TV سے کیو آر کوڈ اسکین کریں اور Chrome میں Install App دبائیں۔'
              : 'Connect your Android phone, tablet, or Smart TV to the same Wi-Fi/LAN router, scan the QR code below, and tap "Install App" in Chrome — no internet required:'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              {network.lanQrDataUrl && (
                <img
                  src={network.lanQrDataUrl}
                  alt="Mobile App QR Code"
                  className="h-28 w-28 rounded-md border border-slate-200 bg-white p-1 shrink-0"
                />
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'ur' ? 'موبائل / ڈاکٹر / ریسیپشن لنک' : 'Reception / Doctor / Android URLs'}
                </p>
                {network.lanUrls.length === 0 ? (
                  <p className="font-mono break-all">http://localhost:{network.port}</p>
                ) : (
                  network.lanUrls.map((u) => (
                    <p key={u} className="font-mono text-blue-700 dark:text-blue-400 break-all">{u}</p>
                  ))
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'ur' ? 'کیمرہ سے اسکین کریں → Install App دبائیں' : 'Scan with Android camera → tap Install App'}
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              {network.displayQrDataUrl && (
                <img
                  src={network.displayQrDataUrl}
                  alt="TV Token Display QR Code"
                  className="h-28 w-28 rounded-md border border-slate-200 bg-white p-1 shrink-0"
                />
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  {lang === 'ur' ? 'TV / LED ٹوکن ڈسپلے لنک' : 'Waiting Room TV / LED Display URL'}
                </p>
                {network.displayUrls.length === 0 ? (
                  <p className="font-mono break-all">http://localhost:{network.port}/display</p>
                ) : (
                  network.displayUrls.map((u) => (
                    <p key={u} className="font-mono text-blue-700 dark:text-blue-400 break-all">{u}</p>
                  ))
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'ur' ? 'TV کے لیے desktop\\START-TV-DISPLAY.bat چلائیں' : 'On Windows TV PC, run desktop\\START-TV-DISPLAY.bat'}
                </p>
              </div>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            {lang === 'ur'
              ? 'اگر موبائل پر لنک نہ کھلے تو ایک بار desktop\\ALLOW-MOBILE-WIFI-FIREWALL.bat پر Right Click کر کے Run as administrator چلائیں۔'
              : 'Tip: If Android phones cannot connect over Wi-Fi, run desktop\\ALLOW-MOBILE-WIFI-FIREWALL.bat once as Administrator on the clinic PC to allow port 3000.'}
          </div>
          <p className="text-xs text-slate-500 font-mono">Host: {network.hostname} · Connected Live Displays: {network.connectedDisplays}</p>
        </div>
      )}

      {tab === 'backups' && (
        <div className={`${cardCls} p-6 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold">SQLite Backups &amp; Integrity</h2>
                <p className="text-xs text-slate-500">Integrity Check: <strong className="text-emerald-600 uppercase">{integrity}</strong></p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {isSuperAdmin && (
                <label className={`${btnSecondaryCls} cursor-pointer`}>
                  <Upload className="h-4 w-4" /> Import .sqlite
                  <input type="file" accept=".sqlite,.db" className="hidden" onChange={importBackupFile} />
                </label>
              )}
              <button type="button" onClick={createBackup} className={btnPrimaryCls}>
                <RefreshCw className="h-4 w-4" /> Create Manual Backup
              </button>
            </div>
          </div>
          {backups.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No backups created yet. Click &ldquo;Create Manual Backup&rdquo; to snapshot the local SQLite database for USB or Google Drive archiving.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {backups.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-mono font-medium">{b.file_name}</p>
                    <p className="text-slate-500">{(b.file_size / 1024).toFixed(1)} KB · {b.backup_type} · by {b.created_by}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => verifyBackup(b.file_name)} className={btnSecondaryCls}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                    </button>
                    <button type="button" onClick={() => downloadAuthedFile(`/api/backups/download/${encodeURIComponent(b.file_name)}`, b.file_name)} className={btnSecondaryCls}>Download</button>
                    {isSuperAdmin && (
                      <button type="button" onClick={() => restoreBackup(b.file_name)} className={btnSecondaryCls}>Restore</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'users' && isSuperAdmin && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold flex items-center gap-2"><Shield className="h-4 w-4 text-blue-600" /> Role-Based User Accounts</h2>
            <button type="button" onClick={() => { setUserForm({ username: '', full_name: '', email: '', phone: '', role_id: roles[2] ? String(roles[2].id) : '', doctor_id: '', password: '' }); setShowUserModal(true); }} className={btnPrimaryCls}><UserPlus className="h-4 w-4" /> Add User</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">Username</th>
                  <th className="px-4 py-2.5 text-start font-medium">Name</th>
                  <th className="px-4 py-2.5 text-start font-medium">Role</th>
                  <th className="px-4 py-2.5 text-start font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{u.username}</td>
                    <td className="px-4 py-2.5 font-medium">{u.full_name}</td>
                    <td className="px-4 py-2.5 text-xs">{u.role_name}</td>
                    <td className="px-4 py-2.5 text-xs">{u.is_active ? 'Active' : 'Disabled'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && isSuperAdmin && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Security &amp; Activity Audit Logs</h2>
          </div>
          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">Time</th>
                  <th className="px-4 py-2.5 text-start font-medium">User</th>
                  <th className="px-4 py-2.5 text-start font-medium">Action</th>
                  <th className="px-4 py-2.5 text-start font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-500">{l.created_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="px-4 py-2">{l.username}</td>
                    <td className="px-4 py-2 text-blue-700 dark:text-blue-400">{l.action}</td>
                    <td className="px-4 py-2 font-sans">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={showUserModal} onClose={() => setShowUserModal(false)} title="Create Staff User Account" maxWidth="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest('/api/users', {
                method: 'POST',
                body: JSON.stringify({
                  ...userForm,
                  role_id: Number(userForm.role_id),
                  doctor_id: userForm.doctor_id ? Number(userForm.doctor_id) : null,
                }),
              });
              setShowUserModal(false);
              setNotice({ kind: 'success', message: 'User account created.' });
              load();
            } catch (err) {
              setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Failed.' });
            }
          }}
          className="space-y-3"
        >
          <div><label className={labelCls}>Full Name *</label><input className={inputCls} value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} required /></div>
          <div><label className={labelCls}>Username *</label><input className={inputCls} value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} required /></div>
          <div><label className={labelCls}>Role *</label><select className={inputCls} value={userForm.role_id} onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })} required>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <div>
            <label className={labelCls}>Link Doctor Profile (Optional for Doctor login)</label>
            <select className={inputCls} value={userForm.doctor_id} onChange={(e) => setUserForm({ ...userForm, doctor_id: e.target.value })}>
              <option value="">None</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Password (min 8 chars) *</label><input type="password" className={inputCls} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} required /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowUserModal(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Account</button></div>
        </form>
      </Modal>
    </div>
  );
};

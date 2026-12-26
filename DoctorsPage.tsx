import { Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  formatMoney,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface DoctorRow {
  id: number;
  code: string;
  full_name: string;
  full_name_ur: string;
  qualifications: string;
  pmdc_number: string;
  photo_data: string;
  specialization: string;
  experience_years: number;
  department_id: number | null;
  department_name: string | null;
  room_id: number | null;
  room_number: string | null;
  phone: string;
  email: string;
  consultation_fee: number;
  commission_percent: number;
  token_prefix: string;
  available_days: string;
  timing_start: string;
  timing_end: string;
  status: string;
  today_tokens: number;
  waiting_tokens: number;
  total_revenue: number;
}

interface Dept { id: number; name: string; }
interface Room { id: number; room_number: string; room_name: string; }

const blankDoc = {
  full_name: '',
  full_name_ur: '',
  qualifications: '',
  pmdc_number: '',
  photo_data: '',
  specialization: 'General Physician',
  experience_years: '5',
  department_id: '',
  room_id: '',
  phone: '',
  email: '',
  consultation_fee: '1500',
  commission_percent: '60',
  token_prefix: 'D',
  available_days: 'Mon,Tue,Wed,Thu,Fri,Sat',
  timing_start: '09:00',
  timing_end: '17:00',
  status: 'available',
};

export const DoctorsPage: React.FC<{ lang: Lang; currency: string }> = ({ lang, currency }) => {
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...blankDoc });
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    const [d, dp, rm] = await Promise.all([
      apiRequest<{ doctors: DoctorRow[] }>('/api/doctors'),
      apiRequest<{ departments: Dept[] }>('/api/departments'),
      apiRequest<{ rooms: Room[] }>('/api/rooms'),
    ]);
    setDoctors(d.doctors);
    setDepartments(dp.departments);
    setRooms(rm.rooms);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiRequest(`/api/doctors/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
        setNotice({ kind: 'success', message: 'Doctor profile updated.' });
      } else {
        const res = await apiRequest<{ code: string }>('/api/doctors', { method: 'POST', body: JSON.stringify(form) });
        setNotice({ kind: 'success', message: `Doctor ${res.code} added successfully.` });
      }
      setShowModal(false);
      setEditingId(null);
      setForm({ ...blankDoc });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/doctors/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Could not delete doctor.' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'ڈاکٹر مینجمنٹ اور شیڈول' : 'Doctor Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Profiles, qualifications, rooms, fees, commission rates, and daily token series
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setForm({
              ...blankDoc,
              department_id: departments[0] ? String(departments[0].id) : '',
              room_id: rooms[0] ? String(rooms[0].id) : '',
            });
            setShowModal(true);
          }}
          className={btnPrimaryCls}
        >
          <Plus className="h-4 w-4" />
          <span>{lang === 'ur' ? 'نیا ڈاکٹر شامل کریں' : 'Add Doctor'}</span>
        </button>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      {doctors.length === 0 ? (
        <div className={cardCls}>
          <EmptyState
            title="No doctors registered yet"
            description="Add clinic doctors with their room assignment, consultation fee, and token prefix to start issuing queue tokens and prescriptions."
            actionLabel="Register First Doctor"
            onAction={() => setShowModal(true)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {doctors.map((doc) => (
            <div key={doc.id} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {doc.photo_data ? (
                      <img src={doc.photo_data} alt={doc.full_name} className="h-11 w-11 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                    ) : (
                      <div className="h-11 w-11 rounded-xl bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0">
                        {doc.full_name.replace(/^Dr\.?\s*/i, '').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{doc.full_name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {doc.specialization} · {doc.qualifications || 'MD'}
                        {doc.pmdc_number ? ` · PMDC ${doc.pmdc_number}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-medium text-blue-700 dark:text-blue-400 shrink-0">{doc.token_prefix}</span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-y-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>Department: <strong>{doc.department_name || '—'}</strong></span>
                  <span>Room: <strong>{doc.room_number || '—'}</strong></span>
                  <span>Fee: <strong>{formatMoney(doc.consultation_fee, currency)}</strong></span>
                  <span>Commission: <strong>{doc.commission_percent}%</strong></span>
                  <span>Today: <strong>{doc.today_tokens} tokens</strong></span>
                  <span>Waiting: <strong>{doc.waiting_tokens}</strong></span>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Hours: {doc.timing_start} – {doc.timing_end} · {doc.available_days}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs font-medium capitalize text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {doc.status} · Rev {formatMoney(doc.total_revenue, currency)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(doc.id);
                      setForm({
                        full_name: doc.full_name,
                        full_name_ur: doc.full_name_ur || '',
                        qualifications: doc.qualifications || '',
                        pmdc_number: doc.pmdc_number || '',
                        photo_data: doc.photo_data || '',
                        specialization: doc.specialization || '',
                        experience_years: String(doc.experience_years || 0),
                        department_id: doc.department_id ? String(doc.department_id) : '',
                        room_id: doc.room_id ? String(doc.room_id) : '',
                        phone: doc.phone || '',
                        email: doc.email || '',
                        consultation_fee: String(doc.consultation_fee || 0),
                        commission_percent: String(doc.commission_percent || 0),
                        token_prefix: doc.token_prefix || 'D',
                        available_days: doc.available_days || '',
                        timing_start: doc.timing_start || '09:00',
                        timing_end: doc.timing_end || '17:00',
                        status: doc.status || 'available',
                      });
                      setShowModal(true);
                    }}
                    className="rounded px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    aria-label="Delete doctor"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editingId ? 'Edit Doctor Profile' : 'Add New Doctor'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Doctor Full Name (English) *</label>
              <input className={inputCls} placeholder="Dr. Muhammad Kamran" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Doctor Name (Urdu for Voice)</label>
              <input className={inputCls} placeholder="ڈاکٹر محمد کامران" value={form.full_name_ur} onChange={(e) => setForm({ ...form, full_name_ur: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Qualifications</label>
              <input className={inputCls} placeholder="MBBS, FCPS" value={form.qualifications} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>PMDC Registration Number</label>
              <input className={inputCls} placeholder="e.g. 12345-P" value={form.pmdc_number} onChange={(e) => setForm({ ...form, pmdc_number: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Specialization</label>
              <input className={inputCls} value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Doctor Photo (Optional)</label>
              <input
                type="file"
                accept="image/*"
                className={inputCls}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file || file.size > 1500000) return;
                  const reader = new FileReader();
                  reader.onload = () => setForm((prev) => ({ ...prev, photo_data: String(reader.result || '') }));
                  reader.readAsDataURL(file);
                }}
              />
            </div>
            <div>
              <label className={labelCls}>Department</label>
              <select className={inputCls} value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Assigned Room</label>
              <select className={inputCls} value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })}>
                <option value="">Select room</option>
                {rooms.map((r) => <option key={r.id} value={r.id}>{r.room_name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Consultation Fee ({currency})</label>
              <input type="number" min={0} className={inputCls} value={form.consultation_fee} onChange={(e) => setForm({ ...form, consultation_fee: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Commission (%)</label>
              <input type="number" min={0} max={100} className={inputCls} value={form.commission_percent} onChange={(e) => setForm({ ...form, commission_percent: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Token Prefix (e.g. A, B, C)</label>
              <input className={inputCls} maxLength={4} value={form.token_prefix} onChange={(e) => setForm({ ...form, token_prefix: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <label className={labelCls}>Availability Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="available">Available</option>
                <option value="in_consultation">In Consultation</option>
                <option value="on_leave">On Leave</option>
                <option value="off_duty">Off Duty</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Start Time</label>
              <input type="time" className={inputCls} value={form.timing_start} onChange={(e) => setForm({ ...form, timing_start: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>End Time</label>
              <input type="time" className={inputCls} value={form.timing_end} onChange={(e) => setForm({ ...form, timing_end: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Experience (Years)</label>
              <input type="number" min={0} className={inputCls} value={form.experience_years} onChange={(e) => setForm({ ...form, experience_years: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingId ? 'Update Doctor' : 'Save Doctor'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

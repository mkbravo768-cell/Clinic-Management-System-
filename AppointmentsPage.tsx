import { Check, MessageCircle, Plus, Ticket, X } from 'lucide-react';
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
  Modal,
  NoticeBanner,
} from '../components/ui';

interface Appointment {
  id: number;
  appointment_code: string;
  patient_id: number;
  patient_name: string;
  patient_phone: string;
  patient_whatsapp: string;
  doctor_id: number;
  doctor_name: string;
  appointment_date: string;
  appointment_time: string;
  visit_type: string;
  status: string;
  reason: string;
}

export const AppointmentsPage: React.FC<{ lang: Lang; onNavigate: (p: string) => void }> = ({ lang, onNavigate }) => {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Array<{ id: number; full_name: string; patient_code: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string }>>([]);
  const [showModal, setShowModal] = useState(false);
  const [dateFilter, setDateFilter] = useState('');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [form, setForm] = useState({
    patient_id: '',
    doctor_id: '',
    appointment_date: new Date().toISOString().slice(0, 10),
    appointment_time: '10:00',
    visit_type: 'offline',
    reason: '',
  });

  const load = useCallback(async () => {
    const [a, p, d] = await Promise.all([
      apiRequest<{ appointments: Appointment[] }>(`/api/appointments${dateFilter ? `?date=${dateFilter}` : ''}`),
      apiRequest<{ patients: Array<{ id: number; full_name: string; patient_code: string }> }>('/api/patients'),
      apiRequest<{ doctors: Array<{ id: number; full_name: string }> }>('/api/doctors'),
    ]);
    setAppointments(a.appointments);
    setPatients(p.patients);
    setDoctors(d.doctors);
  }, [dateFilter]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ appointment_code: string }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setNotice({ kind: 'success', message: `Appointment ${res.appointment_code} booked.` });
      setShowModal(false);
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Booking failed.' });
    }
  };

  const updateStatus = async (id: number, status: string) => {
    await apiRequest(`/api/appointments/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    load();
  };

  const convertToToken = async (apt: Appointment) => {
    try {
      const res = await apiRequest<{ token_number: string }>('/api/tokens', {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: apt.doctor_id,
          patient_id: apt.patient_id,
          patient_name: apt.patient_name,
          appointment_id: apt.id,
          token_type: 'appointment',
        }),
      });
      setNotice({ kind: 'success', message: `Checked in! Token ${res.token_number} created.` });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Could not create token.' });
    }
  };

  const buildWhatsAppLink = (apt: Appointment) => {
    const raw = (apt.patient_whatsapp || apt.patient_phone || '').replace(/\D/g, '');
    const text = encodeURIComponent(
      `Reminder: Your appointment (${apt.appointment_code}) with ${apt.doctor_name} is scheduled on ${formatDate(apt.appointment_date)} at ${apt.appointment_time}.`
    );
    return `https://wa.me/${raw}?text=${text}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'اپائنٹمنٹس اور شیڈول' : 'Appointment Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Online/offline booking, check-in to queue token, rescheduling &amp; WhatsApp reminders
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className={`${inputCls} w-auto`} value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
          <button type="button" onClick={() => setShowModal(true)} className={btnPrimaryCls}>
            <Plus className="h-4 w-4" />
            <span>Book Appointment</span>
          </button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className={`${cardCls} overflow-hidden`}>
        {appointments.length === 0 ? (
          <EmptyState
            title="No appointments scheduled"
            description="Book an appointment for a registered patient or register patients first."
            actionLabel={patients.length > 0 && doctors.length > 0 ? 'Book First Appointment' : 'Go to Patients'}
            onAction={() => (patients.length > 0 && doctors.length > 0 ? setShowModal(true) : onNavigate('patients'))}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Code</th>
                  <th className="px-4 py-3 text-start font-medium">Date &amp; Time</th>
                  <th className="px-4 py-3 text-start font-medium">Patient</th>
                  <th className="px-4 py-3 text-start font-medium">Doctor</th>
                  <th className="px-4 py-3 text-start font-medium">Status</th>
                  <th className="px-4 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {appointments.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs text-blue-700 dark:text-blue-400">{apt.appointment_code}</td>
                    <td className="px-4 py-3 tabular-nums text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{formatDate(apt.appointment_date)}</p>
                      <p className="text-slate-500">{apt.appointment_time} · {apt.visit_type}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-900 dark:text-slate-100">{apt.patient_name}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{apt.doctor_name}</td>
                    <td className="px-4 py-3 text-xs capitalize font-medium text-slate-700 dark:text-slate-300">{apt.status.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1">
                        {apt.status === 'scheduled' && (
                          <button type="button" onClick={() => updateStatus(apt.id, 'confirmed')} className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer" title="Confirm">
                            <Check className="h-4 w-4" />
                          </button>
                        )}
                        {(apt.status === 'scheduled' || apt.status === 'confirmed') && (
                          <button type="button" onClick={() => convertToToken(apt)} className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">
                            <Ticket className="h-3.5 w-3.5" /> Check-in
                          </button>
                        )}
                        <a
                          href={buildWhatsAppLink(apt)}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                          title="Send WhatsApp reminder"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        {apt.status !== 'cancelled' && apt.status !== 'completed' && (
                          <button type="button" onClick={() => updateStatus(apt.id, 'cancelled')} className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer" title="Cancel">
                            <X className="h-4 w-4" />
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

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Book New Appointment" maxWidth="max-w-lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelCls}>Patient *</label>
            <select className={inputCls} value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} required>
              <option value="">Select patient...</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Doctor *</label>
            <select className={inputCls} value={form.doctor_id} onChange={(e) => setForm({ ...form, doctor_id: e.target.value })} required>
              <option value="">Select doctor...</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Date *</label>
              <input type="date" className={inputCls} value={form.appointment_date} onChange={(e) => setForm({ ...form, appointment_date: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Time *</label>
              <input type="time" className={inputCls} value={form.appointment_time} onChange={(e) => setForm({ ...form, appointment_time: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className={labelCls}>Visit Type</label>
            <select className={inputCls} value={form.visit_type} onChange={(e) => setForm({ ...form, visit_type: e.target.value })}>
              <option value="offline">In-Clinic (Offline)</option>
              <option value="online">Online Booking</option>
              <option value="walk_in">Walk-in</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Reason / Notes</label>
            <input className={inputCls} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Appointment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

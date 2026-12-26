import { Plus, Printer } from 'lucide-react';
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

interface ConsultationRow {
  id: number;
  visit_date: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string;
  complaints: string;
  symptoms: string;
  examination: string;
  diagnosis: string;
  blood_pressure: string;
  temperature_f: number | null;
  pulse_bpm: number | null;
  spo2_percent: number | null;
  respiratory_rate: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  bmi: number | null;
  medical_notes: string;
  treatment_plan: string;
  advice: string;
  follow_up_date: string;
}

export const ConsultationsPage: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [list, setList] = useState<ConsultationRow[]>([]);
  const [patients, setPatients] = useState<Array<{ id: number; full_name: string; patient_code: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string }>>([]);
  const [showModal, setShowModal] = useState(false);
  const [printing, setPrinting] = useState<ConsultationRow | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [form, setForm] = useState({
    patient_id: '',
    doctor_id: '',
    complaints: '',
    symptoms: '',
    examination: '',
    diagnosis: '',
    blood_pressure: '',
    temperature_f: '',
    pulse_bpm: '',
    spo2_percent: '',
    respiratory_rate: '',
    weight_kg: '',
    height_cm: '',
    medical_notes: '',
    treatment_plan: '',
    advice: '',
    follow_up_date: '',
  });

  const load = useCallback(async () => {
    const [c, p, d] = await Promise.all([
      apiRequest<{ consultations: ConsultationRow[] }>('/api/consultations'),
      apiRequest<{ patients: Array<{ id: number; full_name: string; patient_code: string }> }>('/api/patients'),
      apiRequest<{ doctors: Array<{ id: number; full_name: string }> }>('/api/doctors'),
    ]);
    setList(c.consultations);
    setPatients(p.patients);
    setDoctors(d.doctors);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const bmiPreview =
    Number(form.weight_kg) > 0 && Number(form.height_cm) > 0
      ? (Number(form.weight_kg) / ((Number(form.height_cm) / 100) ** 2)).toFixed(1)
      : '—';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/consultations', { method: 'POST', body: JSON.stringify(form) });
      setNotice({ kind: 'success', message: 'Consultation EMR record saved.' });
      setShowModal(false);
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'معائنہ اور الیکٹرانک میڈیکل ریکارڈ' : 'Consultations & EMR'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Structured vitals (BP, Temp, Pulse, SpO2, auto BMI), diagnosis, clinical notes &amp; printable summaries
          </p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className={btnPrimaryCls}>
          <Plus className="h-4 w-4" />
          <span>New Consultation</span>
        </button>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className={`${cardCls} overflow-hidden no-print`}>
        {list.length === 0 ? (
          <EmptyState
            title="No consultations recorded yet"
            description="Record patient vitals, examination findings, diagnosis, and treatment plans."
            actionLabel="Record First Consultation"
            onAction={() => setShowModal(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Date</th>
                  <th className="px-4 py-3 text-start font-medium">Patient</th>
                  <th className="px-4 py-3 text-start font-medium">Doctor</th>
                  <th className="px-4 py-3 text-start font-medium">Vitals</th>
                  <th className="px-4 py-3 text-start font-medium">Diagnosis</th>
                  <th className="px-4 py-3 text-end font-medium">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 text-xs tabular-nums text-slate-600 dark:text-slate-400">{formatDate(c.visit_date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{c.patient_name}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{c.doctor_name}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {c.blood_pressure || '—'} · {c.temperature_f ? `${c.temperature_f}°F` : '—'} · BMI {c.bmi ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200 max-w-xs truncate">{c.diagnosis || c.complaints || '—'}</td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => {
                          setPrinting(c);
                          setTimeout(() => window.print(), 150);
                        }}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {printing && (
        <div className="hidden print:block p-8 space-y-4">
          <div className="border-b pb-4">
            <h2 className="text-xl font-bold">PakSoft Medical Center — Consultation Summary</h2>
            <p className="text-sm">{printing.patient_name} ({printing.patient_code}) · {formatDate(printing.visit_date)} · {printing.doctor_name}</p>
          </div>
          <p className="text-xs font-mono">BP: {printing.blood_pressure} | Temp: {printing.temperature_f}°F | Pulse: {printing.pulse_bpm} bpm | SpO2: {printing.spo2_percent}% | RR: {printing.respiratory_rate ?? '—'}/min | Wt: {printing.weight_kg} kg | Ht: {printing.height_cm} cm | BMI: {printing.bmi}</p>
          <div><strong>Complaints:</strong> {printing.complaints}</div>
          <div><strong>Diagnosis:</strong> {printing.diagnosis}</div>
          <div><strong>Treatment Plan:</strong> {printing.treatment_plan}</div>
          {printing.advice && <div><strong>Advice:</strong> {printing.advice}</div>}
          <div><strong>Notes:</strong> {printing.medical_notes}</div>
          <div><strong>Follow-up Date:</strong> {formatDate(printing.follow_up_date)}</div>
        </div>
      )}

      <Modal open={showModal} onClose={() => setShowModal(false)} title="New Clinical Consultation (EMR)" maxWidth="max-w-3xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Patient *</label>
              <select className={inputCls} value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} required>
                <option value="">Select patient...</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Attending Doctor *</label>
              <select className={inputCls} value={form.doctor_id} onChange={(e) => setForm({ ...form, doctor_id: e.target.value })} required>
                <option value="">Select doctor...</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div><label className={labelCls}>BP (mmHg)</label><input className={inputCls} placeholder="120/80" value={form.blood_pressure} onChange={(e) => setForm({ ...form, blood_pressure: e.target.value })} /></div>
            <div><label className={labelCls}>Temp (°F)</label><input type="number" step="0.1" className={inputCls} value={form.temperature_f} onChange={(e) => setForm({ ...form, temperature_f: e.target.value })} /></div>
            <div><label className={labelCls}>Pulse (bpm)</label><input type="number" className={inputCls} value={form.pulse_bpm} onChange={(e) => setForm({ ...form, pulse_bpm: e.target.value })} /></div>
            <div><label className={labelCls}>SpO2 (%)</label><input type="number" className={inputCls} value={form.spo2_percent} onChange={(e) => setForm({ ...form, spo2_percent: e.target.value })} /></div>
            <div><label className={labelCls}>RR (/min)</label><input type="number" className={inputCls} placeholder="16" value={form.respiratory_rate} onChange={(e) => setForm({ ...form, respiratory_rate: e.target.value })} /></div>
            <div><label className={labelCls}>Weight (kg)</label><input type="number" step="0.1" className={inputCls} value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: e.target.value })} /></div>
            <div><label className={labelCls}>Height (cm)</label><input type="number" step="0.1" className={inputCls} value={form.height_cm} onChange={(e) => setForm({ ...form, height_cm: e.target.value })} /></div>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">Calculated BMI: <strong className="text-blue-600 dark:text-blue-400">{bmiPreview}</strong></p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className={labelCls}>Presenting Complaints</label><textarea rows={2} className={inputCls} value={form.complaints} onChange={(e) => setForm({ ...form, complaints: e.target.value })} /></div>
            <div><label className={labelCls}>Symptoms</label><textarea rows={2} className={inputCls} value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} /></div>
            <div><label className={labelCls}>Examination Findings</label><textarea rows={2} className={inputCls} value={form.examination} onChange={(e) => setForm({ ...form, examination: e.target.value })} /></div>
            <div><label className={labelCls}>Diagnosis</label><textarea rows={2} className={inputCls} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} /></div>
            <div><label className={labelCls}>Treatment Plan</label><textarea rows={2} className={inputCls} value={form.treatment_plan} onChange={(e) => setForm({ ...form, treatment_plan: e.target.value })} /></div>
            <div><label className={labelCls}>Doctor Advice / Lifestyle Notes</label><textarea rows={2} className={inputCls} value={form.advice} onChange={(e) => setForm({ ...form, advice: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Follow-up Date</label>
              <input type="date" className={inputCls} value={form.follow_up_date} onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Private Notes</label>
              <input className={inputCls} value={form.medical_notes} onChange={(e) => setForm({ ...form, medical_notes: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Consultation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

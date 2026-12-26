import { Plus, Printer, Trash2 } from 'lucide-react';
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

interface RxItem {
  medicine_name: string;
  generic_name?: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  food_instruction: string;
  quantity: number;
  instructions: string;
}

interface RxRow {
  id: number;
  rx_code: string;
  created_at: string;
  patient_id?: number;
  patient_name: string;
  patient_code: string;
  doctor_id?: number;
  age_years: number | null;
  gender: string;
  doctor_name: string;
  doctor_qualifications: string;
  diagnosis: string;
  advice: string;
  follow_up_date: string;
  items: RxItem[];
}

const blankItem = (): RxItem => ({
  medicine_name: '',
  generic_name: '',
  strength: '',
  dosage: '1 tab',
  frequency: 'BD (Twice daily)',
  duration: '5 days',
  food_instruction: 'After food',
  quantity: 10,
  instructions: '',
});

export const PrescriptionsPage: React.FC<{ lang: Lang; clinicName: string }> = ({ lang, clinicName }) => {
  const [list, setList] = useState<RxRow[]>([]);
  const [patients, setPatients] = useState<Array<{ id: number; full_name: string; patient_code: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string }>>([]);
  const [medicines, setMedicines] = useState<Array<{ id: number; brand_name: string; strength: string }>>([]);
  const [templates, setTemplates] = useState<Array<{ id: number; template_name: string; diagnosis: string; advice: string; items: RxItem[] }>>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [printing, setPrinting] = useState<RxRow | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    patient_id: '',
    doctor_id: '',
    diagnosis: '',
    advice: '',
    follow_up_date: '',
    approved_by_doctor: false,
    template_name: '',
  });
  const [items, setItems] = useState<RxItem[]>([blankItem()]);

  const load = useCallback(async () => {
    const [rx, p, d, m, tp] = await Promise.all([
      apiRequest<{ prescriptions: RxRow[] }>('/api/prescriptions'),
      apiRequest<{ patients: Array<{ id: number; full_name: string; patient_code: string }> }>('/api/patients'),
      apiRequest<{ doctors: Array<{ id: number; full_name: string }> }>('/api/doctors'),
      apiRequest<{ medicines: Array<{ id: number; brand_name: string; strength: string }> }>('/api/pharmacy/medicines').catch(() => ({ medicines: [] })),
      apiRequest<{ templates: Array<{ id: number; template_name: string; diagnosis: string; advice: string; items: RxItem[] }> }>('/api/prescription-templates'),
    ]);
    setList(rx.prescriptions);
    setPatients(p.patients);
    setDoctors(d.doctors);
    setMedicines(m.medicines);
    setTemplates(tp.templates);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...form, items: items.filter((i) => i.medicine_name.trim()) };
      if (editingId) {
        await apiRequest(`/api/prescriptions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice({ kind: 'success', message: 'Prescription updated.' });
      } else {
        const res = await apiRequest<{ rx_code: string }>('/api/prescriptions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice({ kind: 'success', message: `Prescription ${res.rx_code} saved.` });
      }
      setShowModal(false);
      setEditingId(null);
      setItems([blankItem()]);
      setForm({ patient_id: '', doctor_id: '', diagnosis: '', advice: '', follow_up_date: '', approved_by_doctor: false, template_name: '' });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const saveAsTemplate = async () => {
    if (!form.template_name.trim()) return;
    await apiRequest('/api/prescription-templates', {
      method: 'POST',
      body: JSON.stringify({
        template_name: form.template_name,
        diagnosis: form.diagnosis,
        advice: form.advice,
        items,
      }),
    });
    setNotice({ kind: 'success', message: 'Reusable prescription template saved.' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'ڈیجیٹل نسخہ جات (Rx)' : 'Digital Prescriptions'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Clinician-approved prescriptions with reusable templates, medicine search &amp; print/PDF export
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setItems([blankItem()]);
            setForm({ patient_id: '', doctor_id: '', diagnosis: '', advice: '', follow_up_date: '', approved_by_doctor: false, template_name: '' });
            setShowModal(true);
          }}
          className={btnPrimaryCls}
        >
          <Plus className="h-4 w-4" />
          <span>New Prescription</span>
        </button>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className={`${cardCls} overflow-hidden no-print`}>
        {list.length === 0 ? (
          <EmptyState
            title="No prescriptions issued yet"
            description="Write structured prescriptions requiring qualified clinician approval before saving or printing."
            actionLabel="Write First Prescription"
            onAction={() => setShowModal(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Rx Code</th>
                  <th className="px-4 py-3 text-start font-medium">Patient</th>
                  <th className="px-4 py-3 text-start font-medium">Doctor</th>
                  <th className="px-4 py-3 text-start font-medium">Medicines</th>
                  <th className="px-4 py-3 text-end font-medium">Print / PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((rx) => (
                  <tr key={rx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-700 dark:text-blue-400">{rx.rx_code}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{rx.patient_name}</p>
                      <p className="text-xs text-slate-500">{formatDate(rx.created_at)}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{rx.doctor_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-sm truncate">
                      {rx.items.map((i) => `${i.medicine_name} ${i.strength}`).join(', ')}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(rx.id);
                            setForm({
                              patient_id: rx.patient_id ? String(rx.patient_id) : '',
                              doctor_id: rx.doctor_id ? String(rx.doctor_id) : '',
                              diagnosis: rx.diagnosis || '',
                              advice: rx.advice || '',
                              follow_up_date: rx.follow_up_date || '',
                              approved_by_doctor: false,
                              template_name: '',
                            });
                            setItems(rx.items.length ? rx.items.map((it) => ({ ...blankItem(), ...it })) : [blankItem()]);
                            setShowModal(true);
                          }}
                          className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPrinting(rx);
                            setTimeout(() => window.print(), 150);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" /> Print / PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Printable Rx Layout */}
      {printing && (
        <div className="hidden print:block p-8 space-y-5">
          <div className="flex items-center justify-between border-b-2 border-blue-700 pb-4">
            <div>
              <h2 className="text-2xl font-bold text-blue-900">{clinicName}</h2>
              <p className="text-xs text-slate-600">PakSoft Advanced Clinic Management System</p>
            </div>
            <div className="text-right text-xs">
              <p className="font-bold text-sm">{printing.doctor_name}</p>
              <p>{printing.doctor_qualifications}</p>
              <p className="font-mono mt-1">{printing.rx_code} · {formatDate(printing.created_at)}</p>
            </div>
          </div>
          <div className="text-sm flex justify-between bg-slate-50 p-3 rounded">
            <span><strong>Patient:</strong> {printing.patient_name} ({printing.patient_code})</span>
            <span>{printing.gender} · {printing.age_years ?? '—'} yrs</span>
          </div>
          {printing.diagnosis && <p className="text-sm"><strong>Diagnosis:</strong> {printing.diagnosis}</p>}
          <div className="pt-2">
            <p className="text-2xl font-serif font-bold text-blue-800 mb-3">Rx</p>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b text-xs text-slate-600">
                  <th className="py-2 text-start">Medicine</th>
                  <th className="py-2 text-start">Dosage &amp; Frequency</th>
                  <th className="py-2 text-start">Duration</th>
                  <th className="py-2 text-start">Instructions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {printing.items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-2 font-medium">
                      {it.medicine_name} {it.strength}
                      {it.generic_name ? <span className="block text-xs text-slate-500">{it.generic_name}</span> : null}
                    </td>
                    <td className="py-2">{it.dosage} · {it.frequency}</td>
                    <td className="py-2">{it.duration} (Qty: {it.quantity})</td>
                    <td className="py-2">{it.food_instruction} {it.instructions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {printing.advice && <p className="text-sm"><strong>Advice:</strong> {printing.advice}</p>}
          <div className="flex justify-between pt-12 text-xs text-slate-600">
            <span>Follow-up: {formatDate(printing.follow_up_date)}</span>
            <span className="border-t border-slate-500 pt-1 px-8">Doctor&apos;s Signature</span>
          </div>
        </div>
      )}

      <Modal open={showModal} onClose={() => { setShowModal(false); setEditingId(null); }} title={editingId ? 'Edit Digital Prescription' : 'Create Digital Prescription'} maxWidth="max-w-5xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Patient *</label>
              <select className={inputCls} value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} required>
                <option value="">Select patient...</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Prescribing Doctor *</label>
              <select className={inputCls} value={form.doctor_id} onChange={(e) => setForm({ ...form, doctor_id: e.target.value })} required>
                <option value="">Select doctor...</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Load Template</label>
              <select
                className={inputCls}
                defaultValue=""
                onChange={(e) => {
                  const tpl = templates.find((t) => String(t.id) === e.target.value);
                  if (tpl) {
                    setForm((f) => ({ ...f, diagnosis: tpl.diagnosis, advice: tpl.advice }));
                    setItems(tpl.items.length ? tpl.items : [blankItem()]);
                  }
                }}
              >
                <option value="">Choose saved template...</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.template_name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Diagnosis</label><input className={inputCls} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} /></div>
            <div><label className={labelCls}>Follow-up Date</label><input type="date" className={inputCls} value={form.follow_up_date} onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })} /></div>
          </div>

          <datalist id="med-suggestions">
            {medicines.map((m) => <option key={m.id} value={m.brand_name}>{m.strength}</option>)}
          </datalist>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Medicines</p>
              <button type="button" onClick={() => setItems([...items, blankItem()])} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                + Add Medicine Row
              </button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-center">
                <input list="med-suggestions" className={`${inputCls} col-span-2 sm:col-span-2`} placeholder="Medicine name *" value={it.medicine_name} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, medicine_name: e.target.value } : x)))} />
                <input className={inputCls} placeholder="Generic" value={it.generic_name || ''} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, generic_name: e.target.value } : x)))} />
                <input className={inputCls} placeholder="Strength" value={it.strength} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, strength: e.target.value } : x)))} />
                <input className={inputCls} placeholder="Frequency" value={it.frequency} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, frequency: e.target.value } : x)))} />
                <input className={inputCls} placeholder="Duration" value={it.duration} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, duration: e.target.value } : x)))} />
                <select className={inputCls} value={it.food_instruction} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, food_instruction: e.target.value } : x)))}>
                  <option>After food</option>
                  <option>Before food</option>
                  <option>With food</option>
                  <option>Bedtime</option>
                </select>
                <div className="flex gap-1">
                  <input type="number" min={1} className={inputCls} value={it.quantity} onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))} />
                  {items.length > 1 && (
                    <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-2 text-red-500 cursor-pointer"><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className={labelCls}>General Advice / Special Instructions</label>
            <textarea rows={2} className={inputCls} value={form.advice} onChange={(e) => setForm({ ...form, advice: e.target.value })} />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.approved_by_doctor} onChange={(e) => setForm({ ...form, approved_by_doctor: e.target.checked })} className="mt-0.5 accent-blue-600" required />
              <span>I confirm this prescription has been reviewed and approved by a qualified clinician.</span>
            </label>
            <div className="flex items-center gap-2">
              <input className={`${inputCls} w-40 text-xs`} placeholder="Template name..." value={form.template_name} onChange={(e) => setForm({ ...form, template_name: e.target.value })} />
              <button type="button" onClick={saveAsTemplate} className={btnSecondaryCls}>Save Template</button>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowModal(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingId ? 'Update Prescription' : 'Save Prescription'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

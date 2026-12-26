import { Eye, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
  formatDate,
  formatMoney,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface PatientRow {
  id: number;
  patient_code: string;
  full_name: string;
  guardian_name: string;
  gender: string;
  date_of_birth: string;
  age_years: number | null;
  phone: string;
  whatsapp: string;
  address: string;
  cnic: string;
  blood_group: string;
  emergency_contact: string;
  medical_history: string;
  allergies: string;
  existing_diseases: string;
  current_medications: string;
  patient_type: string;
  notes: string;
  version: number;
  photo_data: string;
  registration_date: string;
}

interface PatientProfileData {
  patient: PatientRow;
  qrDataUrl: string;
  consultations: Array<{ id: number; visit_date: string; diagnosis: string; doctor_name: string; blood_pressure: string; temperature_f: number | null }>;
  prescriptions: Array<{ id: number; rx_code: string; created_at: string; doctor_name: string; diagnosis: string; items: Array<{ medicine_name: string; dosage: string; duration: string }> }>;
  invoices: Array<{ id: number; invoice_number: string; invoice_date: string; total_amount: number; paid_amount: number; status: string }>;
  labOrders: Array<{ id: number; order_code: string; test_name: string; result_value: string; status: string; is_abnormal: number }>;
  tokens: Array<{ id: number; token_number: string; token_date: string; doctor_name: string; status: string }>;
}

const emptyForm = {
  full_name: '',
  guardian_name: '',
  gender: 'Male',
  date_of_birth: '',
  age_years: '',
  phone: '',
  whatsapp: '',
  address: '',
  cnic: '',
  blood_group: '',
  emergency_contact: '',
  medical_history: '',
  allergies: '',
  existing_diseases: '',
  current_medications: '',
  patient_type: 'OPD',
  notes: '',
  photo_data: '',
};

function calcAgeFromDob(dob: string): string {
  if (!dob) return '';
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
  return age >= 0 && age <= 130 ? String(age) : '';
}

export const PatientsPage: React.FC<{ lang: Lang; currency: string }> = ({ lang, currency }) => {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingVersion, setEditingVersion] = useState<number>(1);
  const [conflictLatest, setConflictLatest] = useState<PatientRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string; linkedRecords?: Record<string, number> } | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [duplicateCandidate, setDuplicateCandidate] = useState<{ patient_code: string; full_name: string; phone: string } | null>(null);
  const [profile, setProfile] = useState<PatientProfileData | null>(null);
  const [showCardPrint, setShowCardPrint] = useState(false);

  const loadPatients = useCallback(async (search = '') => {
    setLoading(true);
    try {
      const res = await apiRequest<{ patients: PatientRow[] }>(
        `/api/patients${search ? `?q=${encodeURIComponent(search)}` : ''}`
      );
      setPatients(res.patients);
    } catch (e) {
      setNotice({ kind: 'error', message: e instanceof Error ? e.message : 'Failed to load patients.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => loadPatients(query), 200);
    return () => clearTimeout(t);
  }, [query, loadPatients]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || file.size > 1500000) return;
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, photo_data: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleSave = async (allowDuplicate = false) => {
    try {
      if (editingId) {
        await apiRequest(`/api/patients/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, version: editingVersion }),
        });
        setNotice({ kind: 'success', message: 'Patient record updated successfully.' });
      } else {
        const res = await apiRequest<{ patient_code: string }>('/api/patients', {
          method: 'POST',
          body: JSON.stringify({ ...form, allow_duplicate: allowDuplicate }),
        });
        setNotice({ kind: 'success', message: `Patient registered with ID ${res.patient_code}.` });
      }
      setDuplicateCandidate(null);
      setConflictLatest(null);
      setShowForm(false);
      setEditingId(null);
      setForm({ ...emptyForm });
      loadPatients(query);
    } catch (err: unknown) {
      const apiErr = err as {
        status?: number;
        data?: { duplicate?: { patient_code: string; full_name: string; phone: string }; conflict?: boolean; latest?: PatientRow };
        message?: string;
      };
      if (apiErr.status === 409 && apiErr.data?.duplicate) {
        setDuplicateCandidate(apiErr.data.duplicate);
      } else if (apiErr.status === 409 && apiErr.data?.conflict && apiErr.data.latest) {
        setConflictLatest(apiErr.data.latest);
      } else {
        setNotice({ kind: 'error', message: apiErr.message || 'Could not save patient.' });
      }
    }
  };

  const openProfile = async (id: number) => {
    try {
      const res = await apiRequest<PatientProfileData>(`/api/patients/${id}`);
      setProfile(res);
    } catch (e) {
      setNotice({ kind: 'error', message: e instanceof Error ? e.message : 'Failed to load profile.' });
    }
  };

  const confirmDelete = async (force = false) => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/patients/${deleteTarget.id}${force ? '?force=true' : ''}`, { method: 'DELETE' });
      setNotice({ kind: 'info', message: 'Patient record deleted.' });
      setDeleteTarget(null);
      setProfile(null);
      loadPatients(query);
    } catch (err: unknown) {
      const apiErr = err as { status?: number; data?: { linkedRecords?: Record<string, number> }; message?: string };
      if (apiErr.status === 409 && apiErr.data?.linkedRecords) {
        setDeleteTarget((prev) => (prev ? { ...prev, linkedRecords: apiErr.data!.linkedRecords } : prev));
      } else {
        setNotice({ kind: 'error', message: apiErr.message || 'Could not delete patient.' });
        setDeleteTarget(null);
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'مریضوں کی رجسٹریشن اور ریکارڈ' : 'Patient Management & QR Cards'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {patients.length} patient records · Automatic IDs, duplicate detection, history &amp; QR identification
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setEditingVersion(1);
            setConflictLatest(null);
            setForm({ ...emptyForm });
            setDuplicateCandidate(null);
            setShowForm(true);
          }}
          className={btnPrimaryCls}
        >
          <Plus className="h-4 w-4" />
          <span>{lang === 'ur' ? 'نیا مریض رجسٹر کریں' : 'Register Patient'}</span>
        </button>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="relative max-w-md no-print">
        <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
        <input
          className={`${inputCls} ps-9`}
          placeholder="Search by name, Patient ID, phone, or CNIC..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className={`${cardCls} overflow-hidden no-print`}>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading patients...</div>
        ) : patients.length === 0 ? (
          <EmptyState
            title="No patients registered yet"
            description="Register your first patient to generate an automatic ID, medical history profile, and printable QR card."
            actionLabel="Register First Patient"
            onAction={() => setShowForm(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Patient ID</th>
                  <th className="px-4 py-3 text-start font-medium">Name</th>
                  <th className="px-4 py-3 text-start font-medium">Contact</th>
                  <th className="px-4 py-3 text-start font-medium">Demographics</th>
                  <th className="px-4 py-3 text-start font-medium">Registered</th>
                  <th className="px-4 py-3 text-end font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-medium text-blue-700 dark:text-blue-400 tabular-nums whitespace-nowrap">
                      {p.patient_code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{p.full_name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{p.guardian_name || '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {p.phone}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {p.gender} · {p.age_years ?? '—'} yrs {p.blood_group ? `· ${p.blood_group}` : ''}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDate(p.registration_date)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openProfile(p.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.id);
                            setEditingVersion(p.version || 1);
                            setConflictLatest(null);
                            setForm({
                              full_name: p.full_name,
                              guardian_name: p.guardian_name || '',
                              gender: p.gender,
                              date_of_birth: p.date_of_birth || '',
                              age_years: p.age_years != null ? String(p.age_years) : '',
                              phone: p.phone,
                              whatsapp: p.whatsapp || '',
                              address: p.address || '',
                              cnic: p.cnic || '',
                              blood_group: p.blood_group || '',
                              emergency_contact: p.emergency_contact || '',
                              medical_history: p.medical_history || '',
                              allergies: p.allergies || '',
                              existing_diseases: p.existing_diseases || '',
                              current_medications: p.current_medications || '',
                              patient_type: p.patient_type || 'OPD',
                              notes: p.notes || '',
                              photo_data: p.photo_data || '',
                            });
                            setShowForm(true);
                          }}
                          className="rounded-md px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                        >
                          Edit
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

      {/* Registration / Edit Modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId ? 'Edit Patient Record' : 'Register New Patient'}
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
          className="space-y-4"
        >
          {conflictLatest && (
            <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-3 text-xs text-red-900 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                This patient record was updated on another device (v{conflictLatest.version}). Reload the latest data before saving.
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingVersion(conflictLatest.version || 1);
                  setForm({
                    full_name: conflictLatest.full_name,
                    guardian_name: conflictLatest.guardian_name || '',
                    gender: conflictLatest.gender,
                    date_of_birth: conflictLatest.date_of_birth || '',
                    age_years: conflictLatest.age_years != null ? String(conflictLatest.age_years) : '',
                    phone: conflictLatest.phone,
                    whatsapp: conflictLatest.whatsapp || '',
                    address: conflictLatest.address || '',
                    cnic: conflictLatest.cnic || '',
                    blood_group: conflictLatest.blood_group || '',
                    emergency_contact: conflictLatest.emergency_contact || '',
                    medical_history: conflictLatest.medical_history || '',
                    allergies: conflictLatest.allergies || '',
                    existing_diseases: conflictLatest.existing_diseases || '',
                    current_medications: conflictLatest.current_medications || '',
                    patient_type: conflictLatest.patient_type || 'OPD',
                    notes: conflictLatest.notes || '',
                    photo_data: conflictLatest.photo_data || '',
                  });
                  setConflictLatest(null);
                }}
                className="rounded bg-red-600 px-3 py-1.5 text-white font-medium hover:bg-red-700 cursor-pointer shrink-0"
              >
                Reload Latest
              </button>
            </div>
          )}

          {duplicateCandidate && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Duplicate detected: <strong>{duplicateCandidate.patient_code}</strong> ({duplicateCandidate.full_name} · {duplicateCandidate.phone}) already exists.
              </span>
              <button type="button" onClick={() => handleSave(true)} className="rounded bg-amber-600 px-3 py-1.5 text-white font-medium hover:bg-amber-700 cursor-pointer shrink-0">
                Register Anyway
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Full Name *</label>
              <input className={inputCls} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>Father / Husband Name</label>
              <input className={inputCls} value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Gender</label>
              <select className={inputCls} value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Mobile Number *</label>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>WhatsApp Number</label>
              <input className={inputCls} value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="Same as mobile" />
            </div>
            <div>
              <label className={labelCls}>CNIC (Optional)</label>
              <input className={inputCls} value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} placeholder="XXXXX-XXXXXXX-X" />
            </div>
            <div>
              <label className={labelCls}>Date of Birth</label>
              <input
                type="date"
                className={inputCls}
                value={form.date_of_birth}
                onChange={(e) => {
                  const dob = e.target.value;
                  const computed = calcAgeFromDob(dob);
                  setForm({ ...form, date_of_birth: dob, ...(computed ? { age_years: computed } : {}) });
                }}
              />
            </div>
            <div>
              <label className={labelCls}>Age (Years)</label>
              <input type="number" min={0} max={130} className={inputCls} value={form.age_years} onChange={(e) => setForm({ ...form, age_years: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Blood Group</label>
              <select className={inputCls} value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>
                <option value="">Unknown</option>
                <option>A+</option><option>A-</option><option>B+</option><option>B-</option>
                <option>AB+</option><option>AB-</option><option>O+</option><option>O-</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Home Address</label>
              <input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Emergency Contact</label>
              <input className={inputCls} value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className={labelCls}>Allergies</label>
              <input className={inputCls} value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Drug or food allergies" />
            </div>
            <div>
              <label className={labelCls}>Existing Diseases</label>
              <input className={inputCls} value={form.existing_diseases} onChange={(e) => setForm({ ...form, existing_diseases: e.target.value })} placeholder="Diabetes, Hypertension..." />
            </div>
            <div>
              <label className={labelCls}>Current Medications</label>
              <textarea rows={2} className={inputCls} value={form.current_medications} onChange={(e) => setForm({ ...form, current_medications: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Previous Medical History</label>
              <textarea rows={2} className={inputCls} value={form.medical_history} onChange={(e) => setForm({ ...form, medical_history: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Patient Type</label>
              <select className={inputCls} value={form.patient_type} onChange={(e) => setForm({ ...form, patient_type: e.target.value })}>
                <option value="OPD">OPD (Walk-in / Regular)</option>
                <option value="Emergency">Emergency</option>
                <option value="Follow-up">Follow-up</option>
                <option value="VIP">VIP / Priority</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Clinical / Reception Notes</label>
              <textarea rows={2} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Special care or registration remarks..." />
            </div>
          </div>

          <div className="flex items-center gap-4 pt-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Upload Photograph
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
            {form.photo_data && (
              <img src={form.photo_data} alt="Patient preview" className="h-10 w-10 rounded-full object-cover border border-slate-300" />
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setShowForm(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>{editingId ? 'Save Changes' : 'Register Patient'}</button>
          </div>
        </form>
      </Modal>

      {/* Patient Profile & QR Card Modal */}
      <Modal
        open={!!profile}
        onClose={() => {
          setProfile(null);
          setShowCardPrint(false);
        }}
        title={profile ? `${profile.patient.patient_code} · ${profile.patient.full_name}` : ''}
        maxWidth="max-w-4xl"
      >
        {profile && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-5 items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="flex gap-4 items-start">
                {profile.patient.photo_data ? (
                  <img src={profile.patient.photo_data} alt={profile.patient.full_name} className="h-20 w-20 rounded-xl object-cover border border-slate-200" />
                ) : (
                  <div className="h-20 w-20 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center text-2xl font-semibold">
                    {profile.patient.full_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-lg text-slate-900 dark:text-slate-100">{profile.patient.full_name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {profile.patient.gender} · {profile.patient.age_years ?? '—'} yrs · Blood: {profile.patient.blood_group || 'N/A'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                    Mobile: {profile.patient.phone} {profile.patient.cnic ? `· CNIC: ${profile.patient.cnic}` : ''}
                  </p>
                  {profile.patient.allergies && (
                    <p className="text-xs text-red-600 dark:text-red-400 font-medium">Allergies: {profile.patient.allergies}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-center gap-2">
                <img src={profile.qrDataUrl} alt="Patient QR Code" className="h-24 w-24 rounded-lg border border-slate-200 bg-white p-1" />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCardPrint(true);
                      setTimeout(() => window.print(), 150);
                    }}
                    className={btnSecondaryCls}
                  >
                    <Printer className="h-3.5 w-3.5" /> Print Card
                  </button>
                  <button type="button" onClick={() => setDeleteTarget({ id: profile.patient.id, name: profile.patient.full_name })} className={btnDangerCls}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">Consultations ({profile.consultations.length})</h4>
                {profile.consultations.length === 0 ? (
                  <p className="text-slate-500">No consultations recorded.</p>
                ) : (
                  <ul className="space-y-2">
                    {profile.consultations.slice(0, 6).map((c) => (
                      <li key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{c.diagnosis || 'General visit'}</p>
                        <p className="text-slate-500 mt-0.5">{formatDate(c.visit_date)} · {c.doctor_name} {c.blood_pressure ? `· BP ${c.blood_pressure}` : ''}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">Prescriptions ({profile.prescriptions.length})</h4>
                {profile.prescriptions.length === 0 ? (
                  <p className="text-slate-500">No prescriptions recorded.</p>
                ) : (
                  <ul className="space-y-2">
                    {profile.prescriptions.slice(0, 6).map((rx) => (
                      <li key={rx.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                        <p className="font-mono font-medium text-blue-700 dark:text-blue-400">{rx.rx_code} · {rx.doctor_name}</p>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{rx.items.map((i) => `${i.medicine_name} (${i.dosage})`).join(', ')}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">Lab Orders ({profile.labOrders.length})</h4>
                {profile.labOrders.length === 0 ? (
                  <p className="text-slate-500">No laboratory orders recorded.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {profile.labOrders.slice(0, 6).map((l) => (
                      <li key={l.id} className="flex justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                        <span>{l.test_name}</span>
                        <span className={l.is_abnormal ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                          {l.result_value || l.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">Invoices ({profile.invoices.length})</h4>
                {profile.invoices.length === 0 ? (
                  <p className="text-slate-500">No invoices recorded.</p>
                ) : (
                  <ul className="space-y-1.5 tabular-nums">
                    {profile.invoices.slice(0, 6).map((inv) => (
                      <li key={inv.id} className="flex justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                        <span className="font-mono">{inv.invoice_number}</span>
                        <span>{formatMoney(inv.total_amount, currency)} · {inv.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Dedicated Printable Patient ID Card */}
      {showCardPrint && profile && (
        <div className="hidden print:flex items-center justify-between border-2 border-blue-700 rounded-xl p-5 max-w-md mx-auto mt-8">
          <div className="space-y-1">
            <p className="text-xs font-bold text-blue-800">PAKSOFT MEDICAL CENTER</p>
            <p className="text-lg font-bold">{profile.patient.full_name}</p>
            <p className="text-xs font-mono">ID: {profile.patient.patient_code}</p>
            <p className="text-xs">Phone: {profile.patient.phone}</p>
            <p className="text-xs">Blood Group: {profile.patient.blood_group || 'N/A'}</p>
          </div>
          <img src={profile.qrDataUrl} alt="QR" className="h-24 w-24" />
        </div>
      )}
      {/* Explicit Delete Confirmation Modal with Linked Record Safeguard */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Confirm Patient Deletion"
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700 dark:text-slate-300">
              Delete patient record <strong>{deleteTarget.name}</strong>?
            </p>
            {deleteTarget.linkedRecords && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-3 text-xs text-red-900 dark:text-red-200 space-y-1">
                <p className="font-semibold">This patient has linked clinical/financial history:</p>
                <ul className="list-disc ps-4">
                  <li>Consultations: {deleteTarget.linkedRecords.consultations ?? 0}</li>
                  <li>Prescriptions: {deleteTarget.linkedRecords.prescriptions ?? 0}</li>
                  <li>Lab Orders: {deleteTarget.linkedRecords.labOrders ?? 0}</li>
                  <li>Invoices: {deleteTarget.linkedRecords.invoices ?? 0}</li>
                </ul>
                <p className="pt-1">Force delete will permanently remove the patient and linked references.</p>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className={btnSecondaryCls}>Cancel</button>
              <button
                type="button"
                onClick={() => confirmDelete(!!deleteTarget.linkedRecords)}
                className={btnDangerCls}
              >
                {deleteTarget.linkedRecords ? 'Force Delete Record' : 'Delete Patient'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

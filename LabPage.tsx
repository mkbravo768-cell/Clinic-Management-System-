import { CheckCircle2, Plus, Printer } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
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

interface LabTest { id: number; test_code: string; test_name: string; category: string; price: number; unit: string; reference_range: string; sample_type: string; }
interface LabOrder {
  id: number;
  order_code: string;
  sample_id: string;
  sample_status: string;
  test_name: string;
  category: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string | null;
  result_value: string;
  unit: string;
  reference_range: string;
  is_abnormal: number;
  remarks: string;
  status: string;
  approved_by: string;
  price: number;
  created_at: string;
}

export const LabPage: React.FC<{ lang: Lang; currency: string; clinicName: string }> = ({ lang, currency, clinicName }) => {
  const [tab, setTab] = useState<'orders' | 'catalog'>('orders');
  const [tests, setTests] = useState<LabTest[]>([]);
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [patients, setPatients] = useState<Array<{ id: number; full_name: string; patient_code: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string }>>([]);
  const [showOrder, setShowOrder] = useState(false);
  const [showTest, setShowTest] = useState(false);
  const [activeOrder, setActiveOrder] = useState<LabOrder | null>(null);
  const [printing, setPrinting] = useState<LabOrder | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [orderForm, setOrderForm] = useState({ patient_id: '', doctor_id: '', test_id: '' });
  const [testForm, setTestForm] = useState({ test_code: '', test_name: '', category: 'Biochemistry', price: '', unit: '', reference_range: '', sample_type: 'Blood' });
  const [resultForm, setResultForm] = useState({ sample_status: 'collected', result_value: '', is_abnormal: false, remarks: '', approve: false });

  const load = useCallback(async () => {
    const [t, o, p, d] = await Promise.all([
      apiRequest<{ tests: LabTest[] }>('/api/lab/tests'),
      apiRequest<{ orders: LabOrder[] }>('/api/lab/orders'),
      apiRequest<{ patients: Array<{ id: number; full_name: string; patient_code: string }> }>('/api/patients'),
      apiRequest<{ doctors: Array<{ id: number; full_name: string }> }>('/api/doctors'),
    ]);
    setTests(t.tests);
    setOrders(o.orders);
    setPatients(p.patients);
    setDoctors(d.doctors);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ order_code: string }>('/api/lab/orders', { method: 'POST', body: JSON.stringify(orderForm) });
      setNotice({ kind: 'success', message: `Lab order ${res.order_code} created.` });
      setShowOrder(false);
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Order failed.' });
    }
  };

  const submitTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/lab/tests', { method: 'POST', body: JSON.stringify(testForm) });
      setNotice({ kind: 'success', message: 'Lab test added to catalog.' });
      setShowTest(false);
      setTestForm({ test_code: '', test_name: '', category: 'Biochemistry', price: '', unit: '', reference_range: '', sample_type: 'Blood' });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Could not add test.' });
    }
  };

  const submitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    await apiRequest(`/api/lab/orders/${activeOrder.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...resultForm, status: resultForm.approve ? 'approved' : 'completed' }),
    });
    setNotice({ kind: 'success', message: resultForm.approve ? 'Result approved and finalized.' : 'Lab result saved.' });
    setActiveOrder(null);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'لیبارٹری مینجمنٹ اور رپورٹس' : 'Laboratory Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Sample collection, tracking, reference ranges, abnormal flags, authorized approval &amp; report printing
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowOrder(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> Register Test Order</button>
          <button type="button" onClick={() => setShowTest(true)} className={btnSecondaryCls}><Plus className="h-4 w-4" /> Add Catalog Test</button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit no-print">
        <button type="button" onClick={() => setTab('orders')} className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${tab === 'orders' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>Test Orders ({orders.length})</button>
        <button type="button" onClick={() => setTab('catalog')} className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${tab === 'catalog' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>Test Catalog ({tests.length})</button>
      </div>

      <div className={`${cardCls} overflow-hidden no-print`}>
        {tab === 'orders' ? (
          orders.length === 0 ? (
            <EmptyState title="No lab orders yet" description="Register a diagnostic test order for any patient." actionLabel="Create Lab Order" onAction={() => setShowOrder(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Order / Sample</th>
                    <th className="px-4 py-3 text-start font-medium">Patient</th>
                    <th className="px-4 py-3 text-start font-medium">Test</th>
                    <th className="px-4 py-3 text-start font-medium">Result</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs">{o.order_code}<br /><span className="text-slate-500">{o.sample_id}</span></td>
                      <td className="px-4 py-3">{o.patient_name}</td>
                      <td className="px-4 py-3">{o.test_name}</td>
                      <td className={`px-4 py-3 font-mono text-xs ${o.is_abnormal ? 'text-red-600 font-semibold' : ''}`}>
                        {o.result_value ? `${o.result_value} ${o.unit}` : 'Pending'} {o.is_abnormal ? '· ABNORMAL' : ''}
                      </td>
                      <td className="px-4 py-3 capitalize text-xs font-medium">{o.status}</td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOrder(o);
                              setResultForm({
                                sample_status: o.sample_status || 'collected',
                                result_value: o.result_value || '',
                                is_abnormal: o.is_abnormal === 1,
                                remarks: o.remarks || '',
                                approve: o.status === 'approved',
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Enter Result
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPrinting(o);
                              setTimeout(() => window.print(), 150);
                            }}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Code</th>
                  <th className="px-4 py-3 text-start font-medium">Test Name</th>
                  <th className="px-4 py-3 text-start font-medium">Category / Sample</th>
                  <th className="px-4 py-3 text-start font-medium">Reference Range</th>
                  <th className="px-4 py-3 text-end font-medium">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs text-blue-700 dark:text-blue-400">{t.test_code}</td>
                    <td className="px-4 py-3 font-medium">{t.test_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{t.category} · {t.sample_type}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-300">{t.reference_range || '—'}</td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums">{formatMoney(t.price, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {printing && (
        <div className="hidden print:block p-8 space-y-4">
          <div className="border-b-2 border-blue-700 pb-3">
            <h2 className="text-xl font-bold text-blue-900">{clinicName} — Laboratory Report</h2>
            <p className="text-xs font-mono">{printing.order_code} · Sample: {printing.sample_id} · Date: {formatDate(printing.created_at)}</p>
          </div>
          <p className="text-sm"><strong>Patient:</strong> {printing.patient_name} ({printing.patient_code})</p>
          <table className="w-full text-sm border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-xs">
                <th className="p-2 text-start border">Test</th>
                <th className="p-2 text-start border">Observed Value</th>
                <th className="p-2 text-start border">Unit</th>
                <th className="p-2 text-start border">Reference Range</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border font-medium">{printing.test_name}</td>
                <td className="p-2 border font-mono font-bold">{printing.result_value} {printing.is_abnormal ? '(ABNORMAL)' : ''}</td>
                <td className="p-2 border">{printing.unit}</td>
                <td className="p-2 border font-mono text-xs">{printing.reference_range}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-xs"><strong>Remarks:</strong> {printing.remarks || '—'}</p>
          <p className="text-xs pt-8 text-right">Authorized By: <strong>{printing.approved_by || 'Pending Approval'}</strong></p>
        </div>
      )}

      <Modal open={showOrder} onClose={() => setShowOrder(false)} title="Register Lab Test Order" maxWidth="max-w-lg">
        <form onSubmit={submitOrder} className="space-y-4">
          <div><label className={labelCls}>Patient *</label><select className={inputCls} value={orderForm.patient_id} onChange={(e) => setOrderForm({ ...orderForm, patient_id: e.target.value })} required><option value="">Select patient...</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}</select></div>
          <div><label className={labelCls}>Lab Test *</label><select className={inputCls} value={orderForm.test_id} onChange={(e) => setOrderForm({ ...orderForm, test_id: e.target.value })} required><option value="">Select test...</option>{tests.map((t) => <option key={t.id} value={t.id}>{t.test_name} ({formatMoney(t.price, currency)})</option>)}</select></div>
          <div><label className={labelCls}>Referring Doctor</label><select className={inputCls} value={orderForm.doctor_id} onChange={(e) => setOrderForm({ ...orderForm, doctor_id: e.target.value })}><option value="">Walk-in / Self</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowOrder(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Order</button></div>
        </form>
      </Modal>

      <Modal open={!!activeOrder} onClose={() => setActiveOrder(null)} title={`Enter Lab Result · ${activeOrder?.test_name || ''}`} maxWidth="max-w-lg">
        <form onSubmit={submitResult} className="space-y-4">
          <p className="text-xs text-slate-500">Reference Range: <strong className="font-mono">{activeOrder?.reference_range || '—'}</strong> ({activeOrder?.unit})</p>
          <div><label className={labelCls}>Sample Status</label><select className={inputCls} value={resultForm.sample_status} onChange={(e) => setResultForm({ ...resultForm, sample_status: e.target.value })}><option value="pending">Pending Collection</option><option value="collected">Collected</option><option value="processing">Processing</option><option value="completed">Completed</option></select></div>
          <div><label className={labelCls}>Observed Result Value</label><input className={inputCls} value={resultForm.result_value} onChange={(e) => setResultForm({ ...resultForm, result_value: e.target.value })} required /></div>
          <div><label className={labelCls}>Remarks</label><textarea rows={2} className={inputCls} value={resultForm.remarks} onChange={(e) => setResultForm({ ...resultForm, remarks: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400 cursor-pointer"><input type="checkbox" checked={resultForm.is_abnormal} onChange={(e) => setResultForm({ ...resultForm, is_abnormal: e.target.checked })} /> Flag result as Abnormal</label>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"><input type="checkbox" checked={resultForm.approve} onChange={(e) => setResultForm({ ...resultForm, approve: e.target.checked })} className="accent-blue-600" /> Approve &amp; authorize final report</label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setActiveOrder(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Result</button></div>
        </form>
      </Modal>

      <Modal open={showTest} onClose={() => setShowTest(false)} title="Add Test to Catalog" maxWidth="max-w-lg">
        <form onSubmit={submitTest} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Code *</label><input className={inputCls} placeholder="CBC" value={testForm.test_code} onChange={(e) => setTestForm({ ...testForm, test_code: e.target.value })} required /></div>
            <div><label className={labelCls}>Price ({currency}) *</label><input type="number" className={inputCls} value={testForm.price} onChange={(e) => setTestForm({ ...testForm, price: e.target.value })} required /></div>
          </div>
          <div><label className={labelCls}>Test Name *</label><input className={inputCls} value={testForm.test_name} onChange={(e) => setTestForm({ ...testForm, test_name: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Category</label><input className={inputCls} value={testForm.category} onChange={(e) => setTestForm({ ...testForm, category: e.target.value })} /></div>
            <div><label className={labelCls}>Unit</label><input className={inputCls} value={testForm.unit} onChange={(e) => setTestForm({ ...testForm, unit: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Reference Range</label><input className={inputCls} value={testForm.reference_range} onChange={(e) => setTestForm({ ...testForm, reference_range: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowTest(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Add Test</button></div>
        </form>
      </Modal>
    </div>
  );
};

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
  formatMoney,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface Invoice {
  id: number;
  invoice_number: string;
  invoice_date: string;
  invoice_type: string;
  patient_name: string | null;
  doctor_name: string | null;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_method: string;
  status: string;
  items: Array<{ description: string; qty: number; price: number; total: number }>;
}

interface FinanceSummary {
  month: string;
  totalIncome: number;
  totalRefunds: number;
  totalExpenses: number;
  totalPayroll: number;
  netProfit: number;
  todayCash: number;
  todayExpense: number;
  todayNet: number;
  doctorCommissions: Array<{ id: number; full_name: string; commission_percent: number; gross_revenue: number; commission_due: number }>;
}

export const BillingPage: React.FC<{ lang: Lang; currency: string; clinicName: string }> = ({ lang, currency, clinicName }) => {
  const [tab, setTab] = useState<'invoices' | 'expenses' | 'commissions'>('invoices');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Array<{ id: number; expense_date: string; category: string; title: string; amount: number; payment_method: string }>>([]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [patients, setPatients] = useState<Array<{ id: number; full_name: string; patient_code: string }>>([]);
  const [doctors, setDoctors] = useState<Array<{ id: number; full_name: string; consultation_fee: number }>>([]);
  const [showInv, setShowInv] = useState(false);
  const [showExp, setShowExp] = useState(false);
  const [payInv, setPayInv] = useState<Invoice | null>(null);
  const [printing, setPrinting] = useState<Invoice | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [invForm, setInvForm] = useState({ patient_id: '', doctor_id: '', invoice_type: 'consultation', discount: '0', paid_amount: '', payment_method: 'Cash' });
  const [invItems, setInvItems] = useState<Array<{ description: string; qty: string; price: string }>>([
    { description: 'Consultation Fee', qty: '1', price: '1500' },
  ]);
  const [expForm, setExpForm] = useState({ category: 'Utilities', title: '', amount: '', payment_method: 'Cash', notes: '' });
  const [payForm, setPayForm] = useState({ amount: '', payment_type: 'payment' as 'payment' | 'refund', payment_method: 'Cash', notes: '' });

  const load = useCallback(async () => {
    const [i, e, s, p, d] = await Promise.all([
      apiRequest<{ invoices: Invoice[] }>('/api/invoices'),
      apiRequest<{ expenses: typeof expenses }>('/api/expenses'),
      apiRequest<FinanceSummary>('/api/finance/summary'),
      apiRequest<{ patients: typeof patients }>('/api/patients'),
      apiRequest<{ doctors: typeof doctors }>('/api/doctors'),
    ]);
    setInvoices(i.invoices);
    setExpenses(e.expenses);
    setSummary(s);
    setPatients(p.patients);
    setDoctors(d.doctors);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const invSubtotal = invItems.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const invDiscount = Math.max(0, Number(invForm.discount || 0));
  const invTotal = Math.max(0, invSubtotal - invDiscount);

  const submitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleanItems = invItems
        .filter((it) => it.description.trim())
        .map((it) => ({
          description: it.description.trim(),
          qty: Math.max(1, Number(it.qty) || 1),
          price: Math.max(0, Number(it.price) || 0),
        }));
      if (cleanItems.length === 0) {
        setNotice({ kind: 'error', message: 'Add at least one invoice line item.' });
        return;
      }
      const res = await apiRequest<{ invoice_number: string }>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: invForm.patient_id ? Number(invForm.patient_id) : null,
          doctor_id: invForm.doctor_id ? Number(invForm.doctor_id) : null,
          invoice_type: invForm.invoice_type,
          discount: invDiscount,
          paid_amount: invForm.paid_amount === '' ? invTotal : Number(invForm.paid_amount),
          payment_method: invForm.payment_method,
          items: cleanItems,
        }),
      });
      setNotice({ kind: 'success', message: `Invoice ${res.invoice_number} created.` });
      setShowInv(false);
      setInvItems([{ description: 'Consultation Fee', qty: '1', price: '1500' }]);
      setInvForm({ patient_id: '', doctor_id: '', invoice_type: 'consultation', discount: '0', paid_amount: '', payment_method: 'Cash' });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Billing failed.' });
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    try {
      await apiRequest(`/api/invoices/${payInv.id}/payment`, { method: 'POST', body: JSON.stringify({ ...payForm, amount: Number(payForm.amount) }) });
      setNotice({ kind: 'success', message: payForm.payment_type === 'refund' ? 'Refund recorded.' : 'Payment received.' });
      setPayInv(null);
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Payment failed.' });
    }
  };

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/expenses', { method: 'POST', body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }) });
      setNotice({ kind: 'success', message: 'Expense recorded in cashbook.' });
      setShowExp(false);
      setExpForm({ category: 'Utilities', title: '', amount: '', payment_method: 'Cash', notes: '' });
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
            {lang === 'ur' ? 'بلنگ، کیش بک اور مالیات' : 'Billing & Financial Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Invoices, partial payments, refunds, daily cashbook, expenses, doctor commissions &amp; P&amp;L
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowInv(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> New Invoice</button>
          <button type="button" onClick={() => setShowExp(true)} className={btnSecondaryCls}><Plus className="h-4 w-4" /> Record Expense</button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums no-print">
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500">Monthly Income</p>
            <p className="text-2xl font-semibold mt-1 text-emerald-600">{formatMoney(summary.totalIncome, currency)}</p>
          </div>
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500">Expenses &amp; Payroll</p>
            <p className="text-2xl font-semibold mt-1 text-slate-900 dark:text-slate-100">{formatMoney(summary.totalExpenses + summary.totalPayroll, currency)}</p>
          </div>
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500">Net Profit (Month)</p>
            <p className="text-2xl font-semibold mt-1 text-blue-700 dark:text-blue-400">{formatMoney(summary.netProfit, currency)}</p>
          </div>
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500">Today Cash Closing</p>
            <p className="text-2xl font-semibold mt-1 text-slate-900 dark:text-slate-100">{formatMoney(summary.todayNet, currency)}</p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit no-print">
        {(['invoices', 'expenses', 'commissions'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${tab === t ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className={`${cardCls} overflow-hidden no-print`}>
        {tab === 'invoices' && (
          invoices.length === 0 ? (
            <EmptyState title="No invoices yet" description="Create consultation, laboratory, registration, or pharmacy invoices." actionLabel="Create First Invoice" onAction={() => setShowInv(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Invoice</th>
                    <th className="px-4 py-3 text-start font-medium">Patient / Type</th>
                    <th className="px-4 py-3 text-end font-medium">Total</th>
                    <th className="px-4 py-3 text-end font-medium">Paid / Balance</th>
                    <th className="px-4 py-3 text-start font-medium">Status</th>
                    <th className="px-4 py-3 text-end font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs text-blue-700 dark:text-blue-400">{inv.invoice_number}<br /><span className="text-slate-500">{formatDate(inv.invoice_date)}</span></td>
                      <td className="px-4 py-3">{inv.patient_name || 'Walk-in'}<br /><span className="text-xs text-slate-500 capitalize">{inv.invoice_type}</span></td>
                      <td className="px-4 py-3 text-end font-medium">{formatMoney(inv.total_amount, currency)}</td>
                      <td className="px-4 py-3 text-end text-xs">{formatMoney(inv.paid_amount, currency)} / <span className={inv.balance_amount > 0 ? 'text-red-600 font-semibold' : ''}>{formatMoney(inv.balance_amount, currency)}</span></td>
                      <td className="px-4 py-3 capitalize text-xs font-medium">{inv.status}</td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" onClick={() => { setPayInv(inv); setPayForm({ amount: String(inv.balance_amount || 0), payment_type: inv.balance_amount > 0 ? 'payment' : 'refund', payment_method: 'Cash', notes: '' }); }} className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                            {inv.balance_amount > 0 ? 'Collect' : 'Refund'}
                          </button>
                          <button type="button" onClick={() => { setPrinting(inv); setTimeout(() => window.print(), 150); }} className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Printer className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'expenses' && (
          expenses.length === 0 ? (
            <EmptyState title="No expenses recorded" description="Track clinic utilities, rent, supplies, and maintenance." actionLabel="Record Expense" onAction={() => setShowExp(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Date</th>
                    <th className="px-4 py-3 text-start font-medium">Category</th>
                    <th className="px-4 py-3 text-start font-medium">Title</th>
                    <th className="px-4 py-3 text-end font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="px-4 py-3 text-xs">{formatDate(ex.expense_date)}</td>
                      <td className="px-4 py-3 text-xs">{ex.category}</td>
                      <td className="px-4 py-3 font-medium">{ex.title}</td>
                      <td className="px-4 py-3 text-end font-mono">{formatMoney(ex.amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'commissions' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">Doctor</th>
                  <th className="px-4 py-3 text-end font-medium">Consultation Revenue</th>
                  <th className="px-4 py-3 text-end font-medium">Rate</th>
                  <th className="px-4 py-3 text-end font-medium">Commission Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {(summary?.doctorCommissions || []).map((dc) => (
                  <tr key={dc.id}>
                    <td className="px-4 py-3 font-medium">{dc.full_name}</td>
                    <td className="px-4 py-3 text-end">{formatMoney(dc.gross_revenue, currency)}</td>
                    <td className="px-4 py-3 text-end">{dc.commission_percent}%</td>
                    <td className="px-4 py-3 text-end font-semibold text-blue-700 dark:text-blue-400">{formatMoney(dc.commission_due, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {printing && (
        <div className="hidden print:block p-8 space-y-3 max-w-md mx-auto border">
          <h2 className="text-lg font-bold text-center">{clinicName}</h2>
          <p className="text-xs text-center font-mono">Receipt {printing.invoice_number} · {formatDate(printing.invoice_date)}</p>
          <p className="text-xs">Patient: {printing.patient_name || 'Walk-in'}</p>
          <div className="border-y py-2 text-xs space-y-1">
            {printing.items.map((it, i) => (
              <div key={i} className="flex justify-between"><span>{it.description} x{it.qty}</span><span>{formatMoney(it.total, currency)}</span></div>
            ))}
          </div>
          <div className="text-xs space-y-1 text-right tabular-nums">
            <p>Discount: {formatMoney(printing.discount, currency)}</p>
            <p className="font-bold text-sm">Total: {formatMoney(printing.total_amount, currency)}</p>
            <p>Paid: {formatMoney(printing.paid_amount, currency)} | Balance: {formatMoney(printing.balance_amount, currency)}</p>
          </div>
        </div>
      )}

      <Modal open={showInv} onClose={() => setShowInv(false)} title="Create Invoice" maxWidth="max-w-2xl">
        <form onSubmit={submitInvoice} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Patient</label><select className={inputCls} value={invForm.patient_id} onChange={(e) => setInvForm({ ...invForm, patient_id: e.target.value })}><option value="">Walk-in</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}</select></div>
            <div>
              <label className={labelCls}>Doctor</label>
              <select
                className={inputCls}
                value={invForm.doctor_id}
                onChange={(e) => {
                  const d = doctors.find((x) => String(x.id) === e.target.value);
                  setInvForm({ ...invForm, doctor_id: e.target.value });
                  if (d && invItems.length > 0 && /consultation/i.test(invItems[0].description)) {
                    setInvItems(invItems.map((it, idx) => (idx === 0 ? { ...it, price: String(d.consultation_fee) } : it)));
                  }
                }}
              >
                <option value="">None</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Invoice Type</label><select className={inputCls} value={invForm.invoice_type} onChange={(e) => setInvForm({ ...invForm, invoice_type: e.target.value })}><option value="consultation">Consultation</option><option value="laboratory">Laboratory</option><option value="registration">Registration</option><option value="pharmacy">Pharmacy</option><option value="procedure">Procedure / Misc</option></select></div>
            <div><label className={labelCls}>Payment Method</label><select className={inputCls} value={invForm.payment_method} onChange={(e) => setInvForm({ ...invForm, payment_method: e.target.value })}><option>Cash</option><option>Bank Transfer</option><option>Card</option><option>EasyPaisa / JazzCash</option></select></div>
          </div>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <label className={labelCls}>Line Items</label>
              <button
                type="button"
                onClick={() => setInvItems([...invItems, { description: '', qty: '1', price: '0' }])}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                + Add Item Row
              </button>
            </div>
            {invItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  className={`${inputCls} col-span-6`}
                  placeholder="Service / Medicine / Test *"
                  value={it.description}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  required
                />
                <input
                  type="number"
                  min={1}
                  className={`${inputCls} col-span-2`}
                  placeholder="Qty"
                  value={it.qty}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={`${inputCls} col-span-3`}
                  placeholder="Price"
                  value={it.price}
                  onChange={(e) => setInvItems(invItems.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)))}
                />
                <div className="col-span-1 text-end">
                  {invItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setInvItems(invItems.filter((_, i) => i !== idx))}
                      className="p-1.5 text-red-500 cursor-pointer"
                      aria-label="Remove row"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div><label className={labelCls}>Discount ({currency})</label><input type="number" min={0} className={inputCls} value={invForm.discount} onChange={(e) => setInvForm({ ...invForm, discount: e.target.value })} /></div>
            <div><label className={labelCls}>Paid Amount (blank = full paid)</label><input type="number" min={0} className={inputCls} value={invForm.paid_amount} onChange={(e) => setInvForm({ ...invForm, paid_amount: e.target.value })} /></div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 text-xs flex flex-wrap justify-between gap-2 tabular-nums">
            <span>Subtotal: <strong>{formatMoney(invSubtotal, currency)}</strong></span>
            <span>Discount: <strong>{formatMoney(invDiscount, currency)}</strong></span>
            <span>Net Total: <strong className="text-blue-700 dark:text-blue-400">{formatMoney(invTotal, currency)}</strong></span>
            <span>
              Balance:{' '}
              <strong>
                {formatMoney(Math.max(0, invTotal - (invForm.paid_amount === '' ? invTotal : Number(invForm.paid_amount))), currency)}
              </strong>
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowInv(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Invoice</button></div>
        </form>
      </Modal>

      <Modal open={!!payInv} onClose={() => setPayInv(null)} title={`Record Payment / Refund · ${payInv?.invoice_number || ''}`} maxWidth="max-w-md">
        <form onSubmit={submitPayment} className="space-y-3">
          <div><label className={labelCls}>Type</label><select className={inputCls} value={payForm.payment_type} onChange={(e) => setPayForm({ ...payForm, payment_type: e.target.value as 'payment' | 'refund' })}><option value="payment">Payment Collection</option><option value="refund">Refund</option></select></div>
          <div><label className={labelCls}>Amount ({currency})</label><input type="number" min={1} className={inputCls} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required /></div>
          <div><label className={labelCls}>Method</label><select className={inputCls} value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayInv(null)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Confirm</button></div>
        </form>
      </Modal>

      <Modal open={showExp} onClose={() => setShowExp(false)} title="Record Clinic Expense" maxWidth="max-w-md">
        <form onSubmit={submitExpense} className="space-y-3">
          <div><label className={labelCls}>Category</label><select className={inputCls} value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}><option>Utilities</option><option>Rent</option><option>Medical Supplies</option><option>Maintenance</option><option>Other</option></select></div>
          <div><label className={labelCls}>Title *</label><input className={inputCls} value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} required /></div>
          <div><label className={labelCls}>Amount ({currency}) *</label><input type="number" min={1} className={inputCls} value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} required /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowExp(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Expense</button></div>
        </form>
      </Modal>
    </div>
  );
};

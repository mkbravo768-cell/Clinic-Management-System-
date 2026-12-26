import { Plus, Search, ShoppingCart, Truck } from 'lucide-react';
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

interface Medicine {
  id: number;
  sku: string;
  barcode: string;
  brand_name: string;
  generic_name: string;
  manufacturer?: string;
  category: string;
  strength: string;
  batch_number: string;
  expiry_date: string;
  supplier_id?: number | null;
  supplier_name: string | null;
  purchase_price: number;
  sale_price: number;
  stock_qty: number;
  reorder_level: number;
  unit: string;
}

interface PharmacySummary {
  stockValuation: number;
  retailValuation: number;
  lowStockCount: number;
  expiringCount: number;
  totalItems: number;
}

export const PharmacyPage: React.FC<{ lang: Lang; currency: string }> = ({ lang, currency }) => {
  const [tab, setTab] = useState<'inventory' | 'transactions' | 'suppliers'>('inventory');
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [summary, setSummary] = useState<PharmacySummary>({ stockValuation: 0, retailValuation: 0, lowStockCount: 0, expiringCount: 0, totalItems: 0 });
  const [transactions, setTransactions] = useState<Array<{ id: number; tx_code: string; tx_type: string; brand_name: string; quantity: number; unit_price: number; total_amount: number; created_at: string; notes: string }>>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: number; name: string; contact_person: string; phone: string; address: string }>>([]);
  const [patients, setPatients] = useState<Array<{ id: number; patient_code: string; full_name: string }>>([]);
  const [q, setQ] = useState('');
  const [showMed, setShowMed] = useState(false);
  const [editingMedId, setEditingMedId] = useState<number | null>(null);
  const [showTx, setShowTx] = useState(false);
  const [showSup, setShowSup] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const blankMed = {
    brand_name: '', generic_name: '', manufacturer: '', category: 'Tablet', strength: '', batch_number: '',
    expiry_date: '', barcode: '', supplier_id: '', purchase_price: '', sale_price: '',
    stock_qty: '', reorder_level: '10', unit: 'Pack',
  };
  const [medForm, setMedForm] = useState({ ...blankMed });
  const [txForm, setTxForm] = useState({
    tx_type: 'sale' as 'sale' | 'purchase' | 'return' | 'adjustment',
    medicine_id: '',
    patient_id: '',
    quantity: '1',
    unit_price: '',
    notes: '',
    create_invoice: true,
  });
  const [supForm, setSupForm] = useState({ name: '', contact_person: '', phone: '', email: '', address: '' });

  const load = useCallback(async () => {
    const [mRes, tRes, sRes, pRes] = await Promise.all([
      apiRequest<{ medicines: Medicine[]; summary: PharmacySummary }>(`/api/pharmacy/medicines${q ? `?q=${encodeURIComponent(q)}` : ''}`),
      apiRequest<{ transactions: typeof transactions }>('/api/pharmacy/transactions'),
      apiRequest<{ suppliers: typeof suppliers }>('/api/pharmacy/suppliers'),
      apiRequest<{ patients: Array<{ id: number; patient_code: string; full_name: string }> }>('/api/patients').catch(() => ({ patients: [] })),
    ]);
    setMedicines(mRes.medicines);
    setSummary(mRes.summary);
    setTransactions(tRes.transactions);
    setSuppliers(sRes.suppliers);
    setPatients(pRes.patients);
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => load().catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [load]);

  const handleSaveMed = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingMedId) {
        await apiRequest(`/api/pharmacy/medicines/${editingMedId}`, { method: 'PUT', body: JSON.stringify(medForm) });
        setNotice({ kind: 'success', message: 'Medicine updated.' });
      } else {
        await apiRequest('/api/pharmacy/medicines', { method: 'POST', body: JSON.stringify(medForm) });
        setNotice({ kind: 'success', message: 'Medicine added to inventory.' });
      }
      setShowMed(false);
      setEditingMedId(null);
      setMedForm({ ...blankMed });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ tx_code: string; new_stock: number }>('/api/pharmacy/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...txForm,
          patient_id: txForm.patient_id ? Number(txForm.patient_id) : undefined,
          quantity: Number(txForm.quantity),
          unit_price: txForm.unit_price ? Number(txForm.unit_price) : undefined,
        }),
      });
      setNotice({ kind: 'success', message: `Recorded ${res.tx_code}. Updated stock: ${res.new_stock}.` });
      setShowTx(false);
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Transaction failed.' });
    }
  };

  const handleSaveSup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/pharmacy/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
      setNotice({ kind: 'success', message: 'Supplier saved.' });
      setShowSup(false);
      setSupForm({ name: '', contact_person: '', phone: '', email: '', address: '' });
      load();
    } catch (err) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'فارمیسی انوینٹری اور سیلز' : 'Pharmacy Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inventory, batch/expiry tracking, barcode lookup, suppliers, sales, returns &amp; stock valuation
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowTx(true)} className={btnPrimaryCls}>
            <ShoppingCart className="h-4 w-4" /> Sale / Stock Tx
          </button>
          <button type="button" onClick={() => { setEditingMedId(null); setMedForm({ ...blankMed }); setShowMed(true); }} className={btnSecondaryCls}>
            <Plus className="h-4 w-4" /> Add Medicine
          </button>
          <button type="button" onClick={() => setShowSup(true)} className={btnSecondaryCls}>
            <Truck className="h-4 w-4" /> Supplier
          </button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500">Inventory Items</p>
          <p className="text-2xl font-semibold mt-1 text-slate-900 dark:text-slate-100">{summary.totalItems}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500">Cost Valuation</p>
          <p className="text-2xl font-semibold mt-1 text-slate-900 dark:text-slate-100">{formatMoney(summary.stockValuation, currency)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500">Low Stock Alerts</p>
          <p className={`text-2xl font-semibold mt-1 ${summary.lowStockCount > 0 ? 'text-amber-600' : 'text-slate-900 dark:text-slate-100'}`}>{summary.lowStockCount}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-xs text-slate-500">Expiring (60d)</p>
          <p className={`text-2xl font-semibold mt-1 ${summary.expiringCount > 0 ? 'text-red-600' : 'text-slate-900 dark:text-slate-100'}`}>{summary.expiringCount}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
          {(['inventory', 'transactions', 'suppliers'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${tab === t ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 'inventory' && (
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input className={`${inputCls} ps-9`} placeholder="Search name, generic, barcode..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        {tab === 'inventory' && (
          medicines.length === 0 ? (
            <EmptyState title="Inventory is empty" description="Add medicines with batch numbers, expiry dates, and cost/sale pricing." actionLabel="Add First Medicine" onAction={() => setShowMed(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Medicine</th>
                    <th className="px-4 py-3 text-start font-medium">Batch / Expiry</th>
                    <th className="px-4 py-3 text-end font-medium">Cost / Sale</th>
                    <th className="px-4 py-3 text-end font-medium">Stock</th>
                    <th className="px-4 py-3 text-end font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {medicines.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{m.brand_name} {m.strength}</p>
                        <p className="text-xs text-slate-500">
                          {m.generic_name || m.category}
                          {m.manufacturer ? ` · ${m.manufacturer}` : ''} · {m.barcode || m.sku}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {m.batch_number || '—'} · {formatDate(m.expiry_date)}
                      </td>
                      <td className="px-4 py-3 text-end text-xs">
                        {formatMoney(m.purchase_price, currency)} / <strong>{formatMoney(m.sale_price, currency)}</strong>
                      </td>
                      <td className={`px-4 py-3 text-end font-mono font-semibold ${m.stock_qty <= m.reorder_level ? 'text-amber-600' : 'text-slate-900 dark:text-slate-100'}`}>
                        {m.stock_qty} {m.unit}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMedId(m.id);
                            setMedForm({
                              brand_name: m.brand_name || '',
                              generic_name: m.generic_name || '',
                              manufacturer: m.manufacturer || '',
                              category: m.category || 'Tablet',
                              strength: m.strength || '',
                              batch_number: m.batch_number || '',
                              expiry_date: m.expiry_date || '',
                              barcode: m.barcode || '',
                              supplier_id: m.supplier_id ? String(m.supplier_id) : '',
                              purchase_price: String(m.purchase_price ?? ''),
                              sale_price: String(m.sale_price ?? ''),
                              stock_qty: String(m.stock_qty ?? ''),
                              reorder_level: String(m.reorder_level ?? 10),
                              unit: m.unit || 'Pack',
                            });
                            setShowMed(true);
                          }}
                          className="rounded px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'transactions' && (
          transactions.length === 0 ? (
            <EmptyState title="No pharmacy transactions" description="Record medicine sales, supplier purchases, returns, or stock adjustments." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Code</th>
                    <th className="px-4 py-3 text-start font-medium">Type</th>
                    <th className="px-4 py-3 text-start font-medium">Medicine</th>
                    <th className="px-4 py-3 text-end font-medium">Qty</th>
                    <th className="px-4 py-3 text-end font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-mono text-xs">{t.tx_code}</td>
                      <td className="px-4 py-3 capitalize text-xs font-medium">{t.tx_type}</td>
                      <td className="px-4 py-3">{t.brand_name}</td>
                      <td className="px-4 py-3 text-end">{t.quantity}</td>
                      <td className="px-4 py-3 text-end font-medium">{formatMoney(t.total_amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'suppliers' && (
          suppliers.length === 0 ? (
            <EmptyState title="No suppliers added" description="Add medicine distributors to link purchase invoices." actionLabel="Add Supplier" onAction={() => setShowSup(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Supplier</th>
                    <th className="px-4 py-3 text-start font-medium">Contact</th>
                    <th className="px-4 py-3 text-start font-medium">Phone</th>
                    <th className="px-4 py-3 text-start font-medium">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium">{s.name}</td>
                      <td className="px-4 py-3">{s.contact_person || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs">{s.phone || '—'}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{s.address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Add / Edit Medicine Modal */}
      <Modal open={showMed} onClose={() => { setShowMed(false); setEditingMedId(null); }} title={editingMedId ? 'Edit Medicine' : 'Add Medicine to Inventory'}>
        <form onSubmit={handleSaveMed} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={labelCls}>Brand Name *</label><input className={inputCls} value={medForm.brand_name} onChange={(e) => setMedForm({ ...medForm, brand_name: e.target.value })} required /></div>
            <div><label className={labelCls}>Generic Name</label><input className={inputCls} value={medForm.generic_name} onChange={(e) => setMedForm({ ...medForm, generic_name: e.target.value })} /></div>
            <div><label className={labelCls}>Manufacturer / Company</label><input className={inputCls} placeholder="e.g. GSK, Sami, Getz" value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} /></div>
            <div><label className={labelCls}>Category</label><select className={inputCls} value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}><option>Tablet</option><option>Capsule</option><option>Syrup</option><option>Injection</option><option>Cream</option><option>Drops</option></select></div>
            <div><label className={labelCls}>Strength</label><input className={inputCls} placeholder="500mg" value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} /></div>
            <div><label className={labelCls}>Batch Number</label><input className={inputCls} value={medForm.batch_number} onChange={(e) => setMedForm({ ...medForm, batch_number: e.target.value })} /></div>
            <div><label className={labelCls}>Expiry Date</label><input type="date" className={inputCls} value={medForm.expiry_date} onChange={(e) => setMedForm({ ...medForm, expiry_date: e.target.value })} /></div>
            <div><label className={labelCls}>Purchase Price ({currency})</label><input type="number" step="0.01" className={inputCls} value={medForm.purchase_price} onChange={(e) => setMedForm({ ...medForm, purchase_price: e.target.value })} required /></div>
            <div><label className={labelCls}>Sale Price ({currency})</label><input type="number" step="0.01" className={inputCls} value={medForm.sale_price} onChange={(e) => setMedForm({ ...medForm, sale_price: e.target.value })} required /></div>
            <div><label className={labelCls}>Stock Qty</label><input type="number" className={inputCls} value={medForm.stock_qty} onChange={(e) => setMedForm({ ...medForm, stock_qty: e.target.value })} required /></div>
            <div><label className={labelCls}>Reorder Alert Level</label><input type="number" className={inputCls} value={medForm.reorder_level} onChange={(e) => setMedForm({ ...medForm, reorder_level: e.target.value })} /></div>
            <div><label className={labelCls}>Barcode (Optional)</label><input className={inputCls} value={medForm.barcode} onChange={(e) => setMedForm({ ...medForm, barcode: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={labelCls}>Supplier</label><select className={inputCls} value={medForm.supplier_id} onChange={(e) => setMedForm({ ...medForm, supplier_id: e.target.value })}><option value="">None</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowMed(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>{editingMedId ? 'Update Medicine' : 'Save Medicine'}</button></div>
        </form>
      </Modal>

      {/* Sale / Purchase / Return / Adjustment Modal */}
      <Modal open={showTx} onClose={() => setShowTx(false)} title="Pharmacy Sale / Stock Transaction" maxWidth="max-w-lg">
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Transaction Type</label><select className={inputCls} value={txForm.tx_type} onChange={(e) => setTxForm({ ...txForm, tx_type: e.target.value as typeof txForm.tx_type })}><option value="sale">Sale (Deduct Stock)</option><option value="purchase">Purchase (Add Stock)</option><option value="return">Customer Return (Add)</option><option value="adjustment">Adjustment</option></select></div>
            <div><label className={labelCls}>Quantity</label><input type="number" className={inputCls} value={txForm.quantity} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} required /></div>
          </div>
          <div><label className={labelCls}>Medicine *</label><select className={inputCls} value={txForm.medicine_id} onChange={(e) => setTxForm({ ...txForm, medicine_id: e.target.value })} required><option value="">Select medicine...</option>{medicines.map((m) => <option key={m.id} value={m.id}>{m.brand_name} (Stock: {m.stock_qty})</option>)}</select></div>
          {txForm.tx_type === 'sale' && (
            <div>
              <label className={labelCls}>Patient (Optional for walk-in)</label>
              <select className={inputCls} value={txForm.patient_id} onChange={(e) => setTxForm({ ...txForm, patient_id: e.target.value })}>
                <option value="">Walk-in Customer</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_code} · {p.full_name}</option>)}
              </select>
            </div>
          )}
          <div><label className={labelCls}>Unit Price Override ({currency})</label><input type="number" step="0.01" className={inputCls} placeholder="Auto from medicine record" value={txForm.unit_price} onChange={(e) => setTxForm({ ...txForm, unit_price: e.target.value })} /></div>
          <div><label className={labelCls}>Notes</label><input className={inputCls} value={txForm.notes} onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })} /></div>
          {txForm.tx_type === 'sale' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={txForm.create_invoice} onChange={(e) => setTxForm({ ...txForm, create_invoice: e.target.checked })} className="accent-blue-600" />
              Automatically post paid cash invoice to Billing &amp; Cashbook
            </label>
          )}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setShowTx(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Record Transaction</button></div>
        </form>
      </Modal>

      {/* Supplier Modal */}
      <Modal open={showSup} onClose={() => setShowSup(false)} title="Add Pharmacy Supplier" maxWidth="max-w-lg">
        <form onSubmit={handleSaveSup} className="space-y-3">
          <div><label className={labelCls}>Company Name *</label><input className={inputCls} value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Contact Person</label><input className={inputCls} value={supForm.contact_person} onChange={(e) => setSupForm({ ...supForm, contact_person: e.target.value })} /></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Address</label><input className={inputCls} value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowSup(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Supplier</button></div>
        </form>
      </Modal>
    </div>
  );
};

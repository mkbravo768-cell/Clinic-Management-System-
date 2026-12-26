import { Download, Printer } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, downloadAuthedFile } from '../lib/api';
import type { Lang } from '../lib/i18n';
import { btnPrimaryCls, btnSecondaryCls, cardCls, EmptyState, inputCls, labelCls } from '../components/ui';

const REPORT_TYPES = [
  { id: 'patients', label: 'Patients Report' },
  { id: 'tokens', label: 'Tokens Report' },
  { id: 'consultations', label: 'Consultations (EMR) Report' },
  { id: 'prescriptions', label: 'Prescriptions (Rx) Report' },
  { id: 'appointments', label: 'Appointments Report' },
  { id: 'doctors', label: 'Doctor-wise Report' },
  { id: 'revenue', label: 'Revenue & Billing Report' },
  { id: 'daily_income', label: 'Daily Income Summary' },
  { id: 'profit_loss', label: 'Profit & Loss Statement' },
  { id: 'expenses', label: 'Expenses Report' },
  { id: 'outstanding', label: 'Outstanding Balances' },
  { id: 'pharmacy', label: 'Pharmacy Stock Valuation' },
  { id: 'pharmacy_sales', label: 'Pharmacy Sales Report' },
  { id: 'medicine_expiry', label: 'Medicine Expiry Alert Report' },
  { id: 'lab', label: 'Laboratory Tests Report' },
  { id: 'staff', label: 'Staff & Payroll Directory' },
];

export const ReportsPage: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [type, setType] = useState('revenue');
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 7) + '-01');
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ rows: Record<string, unknown>[] }>(
        `/api/reports/${type}?from=${from}&to=${to}`
      );
      setRows(res.rows);
    } finally {
      setLoading(false);
    }
  }, [type, from, to]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'ایڈوانسڈ رپورٹس اور ایکسپورٹ' : 'Advanced Reports & Export'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time SQLite database reports with CSV/Excel export &amp; printable PDF layout
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadAuthedFile(`/api/reports/${type}?from=${from}&to=${to}&format=excel`, `paksoft-${type}.xls`)}
            className={btnPrimaryCls}
          >
            <Download className="h-4 w-4" /> Export Excel (.xls)
          </button>
          <button
            type="button"
            onClick={() => downloadAuthedFile(`/api/reports/${type}?from=${from}&to=${to}&format=csv`, `paksoft-${type}.csv`)}
            className={btnSecondaryCls}
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>
            <Printer className="h-4 w-4" /> Print / PDF
          </button>
        </div>
      </div>

      <div className={`${cardCls} p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 no-print`}>
        <div className="sm:col-span-2">
          <label className={labelCls}>Report Type</label>
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
            {REPORT_TYPES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>From Date</label>
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className={labelCls}>To Date</label>
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
          <h2 className="text-sm font-semibold capitalize">{REPORT_TYPES.find((r) => r.id === type)?.label}</h2>
          <span className="text-xs text-slate-500 tabular-nums">{rows.length} rows · {from} to {to}</span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Generating report...</div>
        ) : rows.length === 0 ? (
          <EmptyState title="No records in this date range" description="Adjust the start/end date or add records in the corresponding module." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  {headers.map((h) => (
                    <th key={h} className="px-4 py-2.5 text-start font-medium capitalize whitespace-nowrap">
                      {h.replaceAll('_', ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {rows.map((r, i) => (
                  <tr key={i}>
                    {headers.map((h) => (
                      <td key={h} className="px-4 py-2.5 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {String(r[h] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

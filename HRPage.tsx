import { Plus } from 'lucide-react';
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

interface StaffRow { id: number; employee_code: string; full_name: string; designation: string; phone: string; duty_shift: string; monthly_salary: number; join_date: string; status: string; }

export const HRPage: React.FC<{ lang: Lang; currency: string }> = ({ lang, currency }) => {
  const [tab, setTab] = useState<'staff' | 'attendance' | 'payroll' | 'leaves'>('staff');
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [attendance, setAttendance] = useState<Array<{ entity_id: number; person_name: string; status: string }>>([]);
  const [payroll, setPayroll] = useState<Array<{ id: number; staff_name: string; pay_month: string; basic_salary: number; bonus: number; advance_deduction: number; net_salary: number; status: string }>>([]);
  const [leaves, setLeaves] = useState<Array<{ id: number; staff_name: string; leave_type: string; start_date: string; end_date: string; status: string }>>([]);
  const [showStaff, setShowStaff] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [staffForm, setStaffForm] = useState({ full_name: '', designation: 'Receptionist', phone: '', cnic: '', monthly_salary: '35000', duty_shift: 'Morning' });
  const [payForm, setPayForm] = useState({ staff_id: '', pay_month: new Date().toISOString().slice(0, 7), basic_salary: '', bonus: '0', advance_deduction: '0', other_deduction: '0', status: 'paid' });
  const [leaveForm, setLeaveForm] = useState({ staff_id: '', leave_type: 'Casual', start_date: new Date().toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10), reason: '' });

  const load = useCallback(async () => {
    const [s, a, pr, l] = await Promise.all([
      apiRequest<{ staff: StaffRow[] }>('/api/staff'),
      apiRequest<{ attendance: typeof attendance }>('/api/attendance'),
      apiRequest<{ payroll: typeof payroll }>('/api/payroll'),
      apiRequest<{ leaves: typeof leaves }>('/api/leaves'),
    ]);
    setStaff(s.staff);
    setAttendance(a.attendance);
    setPayroll(pr.payroll);
    setLeaves(l.leaves);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const markAttendance = async (st: StaffRow, status: string) => {
    await apiRequest('/api/attendance', {
      method: 'POST',
      body: JSON.stringify({ entity_type: 'staff', entity_id: st.id, person_name: st.full_name, status }),
    });
    setNotice({ kind: 'success', message: `${st.full_name} marked ${status}.` });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'اسٹاف اور ہیومن ریسورس مینجمنٹ' : 'Staff & HR Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Employees, daily attendance, leave approvals, salary advances, deductions &amp; payroll
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowStaff(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> Add Staff</button>
          <button type="button" onClick={() => setShowPay(true)} className={btnSecondaryCls}><Plus className="h-4 w-4" /> Run Payroll</button>
          <button type="button" onClick={() => setShowLeave(true)} className={btnSecondaryCls}>Leave Request</button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {(['staff', 'attendance', 'payroll', 'leaves'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${tab === t ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>{t}</button>
        ))}
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        {tab === 'staff' && (
          staff.length === 0 ? (
            <EmptyState title="No staff members added" description="Register receptionists, nurses, pharmacists, lab technicians, and support staff." actionLabel="Add First Staff Member" onAction={() => setShowStaff(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Code</th>
                    <th className="px-4 py-3 text-start font-medium">Name &amp; Designation</th>
                    <th className="px-4 py-3 text-start font-medium">Shift / Phone</th>
                    <th className="px-4 py-3 text-end font-medium">Salary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {staff.map((st) => (
                    <tr key={st.id}>
                      <td className="px-4 py-3 font-mono text-xs text-blue-700 dark:text-blue-400">{st.employee_code}</td>
                      <td className="px-4 py-3 font-medium">{st.full_name}<br /><span className="text-xs text-slate-500 font-normal">{st.designation}</span></td>
                      <td className="px-4 py-3 text-xs">{st.duty_shift} · {st.phone || '—'}</td>
                      <td className="px-4 py-3 text-end font-mono">{formatMoney(st.monthly_salary, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'attendance' && (
          staff.length === 0 ? (
            <EmptyState title="Add staff to mark attendance" description="Once employees are registered, mark present, absent, or leave daily." />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {staff.map((st) => {
                const rec = attendance.find((a) => a.entity_id === st.id);
                return (
                  <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-sm font-medium">{st.full_name}</p>
                      <p className="text-xs text-slate-500">{st.designation} · Current: <strong>{rec?.status || 'Not marked'}</strong></p>
                    </div>
                    <div className="flex gap-2">
                      {(['present', 'absent', 'late', 'leave'] as const).map((status) => (
                        <button key={status} type="button" onClick={() => markAttendance(st, status)} className={`px-3 py-1.5 rounded text-xs font-medium capitalize border cursor-pointer ${rec?.status === status ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {tab === 'payroll' && (
          payroll.length === 0 ? (
            <EmptyState title="No payroll runs recorded" description="Calculate monthly net salary with bonuses, advances, and deductions." actionLabel="Run Payroll" onAction={() => setShowPay(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">Staff</th>
                    <th className="px-4 py-3 text-start font-medium">Month</th>
                    <th className="px-4 py-3 text-end font-medium">Basic / Bonus / Ded.</th>
                    <th className="px-4 py-3 text-end font-medium">Net Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {payroll.map((pr) => (
                    <tr key={pr.id}>
                      <td className="px-4 py-3 font-medium">{pr.staff_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{pr.pay_month}</td>
                      <td className="px-4 py-3 text-end text-xs">{pr.basic_salary} + {pr.bonus} - {pr.advance_deduction}</td>
                      <td className="px-4 py-3 text-end font-mono font-semibold text-blue-700 dark:text-blue-400">{formatMoney(pr.net_salary, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'leaves' && (
          leaves.length === 0 ? (
            <EmptyState title="No leave requests" description="Track casual, medical, and annual staff leave requests." />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaves.map((lv) => (
                <div key={lv.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium">{lv.staff_name} · {lv.leave_type}</p>
                    <p className="text-xs text-slate-500">{formatDate(lv.start_date)} to {formatDate(lv.end_date)} · {lv.status}</p>
                  </div>
                  {lv.status === 'pending' && (
                    <div className="flex gap-2">
                      <button type="button" onClick={async () => { await apiRequest(`/api/leaves/${lv.id}`, { method: 'PUT', body: JSON.stringify({ status: 'approved' }) }); load(); }} className="rounded bg-emerald-600 px-3 py-1 text-xs text-white cursor-pointer">Approve</button>
                      <button type="button" onClick={async () => { await apiRequest(`/api/leaves/${lv.id}`, { method: 'PUT', body: JSON.stringify({ status: 'rejected' }) }); load(); }} className="rounded bg-red-600 px-3 py-1 text-xs text-white cursor-pointer">Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}
      </div>

      <Modal open={showStaff} onClose={() => setShowStaff(false)} title="Register Staff Member" maxWidth="max-w-lg">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/staff', { method: 'POST', body: JSON.stringify(staffForm) }); setShowStaff(false); setNotice({ kind: 'success', message: 'Staff member registered.' }); load(); }} className="space-y-3">
          <div><label className={labelCls}>Full Name *</label><input className={inputCls} value={staffForm.full_name} onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Designation *</label><input className={inputCls} value={staffForm.designation} onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })} required /></div>
            <div><label className={labelCls}>Shift</label><select className={inputCls} value={staffForm.duty_shift} onChange={(e) => setStaffForm({ ...staffForm, duty_shift: e.target.value })}><option>Morning</option><option>Evening</option><option>Night</option></select></div>
            <div><label className={labelCls}>Phone</label><input className={inputCls} value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} /></div>
            <div><label className={labelCls}>Monthly Salary ({currency})</label><input type="number" className={inputCls} value={staffForm.monthly_salary} onChange={(e) => setStaffForm({ ...staffForm, monthly_salary: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowStaff(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Staff</button></div>
        </form>
      </Modal>

      <Modal open={showPay} onClose={() => setShowPay(false)} title="Record Payroll Payout" maxWidth="max-w-lg">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/payroll', { method: 'POST', body: JSON.stringify(payForm) }); setShowPay(false); setNotice({ kind: 'success', message: 'Payroll recorded.' }); load(); }} className="space-y-3">
          <div><label className={labelCls}>Staff Member *</label><select className={inputCls} value={payForm.staff_id} onChange={(e) => { const s = staff.find((x) => String(x.id) === e.target.value); setPayForm({ ...payForm, staff_id: e.target.value, basic_salary: s ? String(s.monthly_salary) : '' }); }} required><option value="">Select staff...</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({formatMoney(s.monthly_salary, currency)})</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Month</label><input type="month" className={inputCls} value={payForm.pay_month} onChange={(e) => setPayForm({ ...payForm, pay_month: e.target.value })} /></div>
            <div><label className={labelCls}>Basic Salary</label><input type="number" className={inputCls} value={payForm.basic_salary} onChange={(e) => setPayForm({ ...payForm, basic_salary: e.target.value })} /></div>
            <div><label className={labelCls}>Bonus</label><input type="number" className={inputCls} value={payForm.bonus} onChange={(e) => setPayForm({ ...payForm, bonus: e.target.value })} /></div>
            <div><label className={labelCls}>Advance Deduction</label><input type="number" className={inputCls} value={payForm.advance_deduction} onChange={(e) => setPayForm({ ...payForm, advance_deduction: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowPay(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Payroll</button></div>
        </form>
      </Modal>

      <Modal open={showLeave} onClose={() => setShowLeave(false)} title="New Leave Request" maxWidth="max-w-md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/leaves', { method: 'POST', body: JSON.stringify(leaveForm) }); setShowLeave(false); setNotice({ kind: 'success', message: 'Leave request submitted.' }); load(); }} className="space-y-3">
          <div><label className={labelCls}>Staff Member *</label><select className={inputCls} value={leaveForm.staff_id} onChange={(e) => setLeaveForm({ ...leaveForm, staff_id: e.target.value })} required><option value="">Select staff...</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Start Date</label><input type="date" className={inputCls} value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} /></div>
            <div><label className={labelCls}>End Date</label><input type="date" className={inputCls} value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Type</label><select className={inputCls} value={leaveForm.leave_type} onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}><option>Casual</option><option>Medical</option><option>Annual</option></select></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowLeave(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Submit</button></div>
        </form>
      </Modal>
    </div>
  );
};

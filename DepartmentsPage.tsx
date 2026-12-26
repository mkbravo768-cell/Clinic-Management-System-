import { Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  inputCls,
  labelCls,
  Modal,
  NoticeBanner,
} from '../components/ui';

interface Department { id: number; code: string; name: string; name_ur: string; token_prefix: string; description: string; room_count: number; doctor_count: number; }
interface Room { id: number; room_number: string; room_name: string; department_id: number | null; department_name: string | null; floor: string; status: string; }

export const DepartmentsPage: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [showDept, setShowDept] = useState(false);
  const [showRoom, setShowRoom] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [deptForm, setDeptForm] = useState({ code: '', name: '', name_ur: '', token_prefix: '', description: '' });
  const [roomForm, setRoomForm] = useState({ room_number: '', room_name: '', department_id: '', floor: 'Ground Floor' });

  const load = useCallback(async () => {
    const [d, r] = await Promise.all([
      apiRequest<{ departments: Department[] }>('/api/departments'),
      apiRequest<{ rooms: Room[] }>('/api/rooms'),
    ]);
    setDepartments(d.departments);
    setRooms(r.rooms);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {lang === 'ur' ? 'شعبہ جات اور کمروں کا انتظام' : 'Departments & Rooms'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {departments.length} departments · {rooms.length} configured rooms
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowDept(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> Add Department</button>
          <button type="button" onClick={() => setShowRoom(true)} className={btnSecondaryCls}><Plus className="h-4 w-4" /> Add Room</button>
        </div>
      </div>

      {notice && <NoticeBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((dp) => (
          <div key={dp.id} className={`${cardCls} p-4 flex flex-col justify-between`}>
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{dp.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dp.name_ur}</p>
                </div>
                <span className="font-mono text-xs font-medium text-blue-700 dark:text-blue-400">{dp.token_prefix}</span>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{dp.description}</p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span>{dp.room_count} rooms · {dp.doctor_count} doctors</span>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/departments/${dp.id}`, { method: 'DELETE' });
                  load();
                }}
                className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                aria-label="Delete department"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Clinic Rooms</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">Room #</th>
                <th className="px-4 py-2.5 text-start font-medium">Name</th>
                <th className="px-4 py-2.5 text-start font-medium">Department</th>
                <th className="px-4 py-2.5 text-start font-medium">Floor</th>
                <th className="px-4 py-2.5 text-end font-medium">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rooms.map((rm) => (
                <tr key={rm.id}>
                  <td className="px-4 py-2.5 font-mono text-xs text-blue-700 dark:text-blue-400">{rm.room_number}</td>
                  <td className="px-4 py-2.5 font-medium">{rm.room_name}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">{rm.department_name || '—'}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{rm.floor}</td>
                  <td className="px-4 py-2.5 text-end">
                    <button type="button" onClick={async () => { await apiRequest(`/api/rooms/${rm.id}`, { method: 'DELETE' }); load(); }} className="text-red-500 hover:text-red-700 p-1 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showDept} onClose={() => setShowDept(false)} title="Add Department" maxWidth="max-w-md">
        <form onSubmit={async (e) => { e.preventDefault(); try { await apiRequest('/api/departments', { method: 'POST', body: JSON.stringify(deptForm) }); setShowDept(false); setDeptForm({ code: '', name: '', name_ur: '', token_prefix: '', description: '' }); setNotice({ kind: 'success', message: 'Department created.' }); load(); } catch (err) { setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Failed.' }); } }} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Code *</label><input className={inputCls} placeholder="RAD" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} required /></div>
            <div><label className={labelCls}>Token Prefix</label><input className={inputCls} placeholder="R" value={deptForm.token_prefix} onChange={(e) => setDeptForm({ ...deptForm, token_prefix: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Name (English) *</label><input className={inputCls} value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} required /></div>
          <div><label className={labelCls}>Name (Urdu)</label><input className={inputCls} value={deptForm.name_ur} onChange={(e) => setDeptForm({ ...deptForm, name_ur: e.target.value })} /></div>
          <div><label className={labelCls}>Description</label><input className={inputCls} value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowDept(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save</button></div>
        </form>
      </Modal>

      <Modal open={showRoom} onClose={() => setShowRoom(false)} title="Add Consultation Room" maxWidth="max-w-md">
        <form onSubmit={async (e) => { e.preventDefault(); try { await apiRequest('/api/rooms', { method: 'POST', body: JSON.stringify(roomForm) }); setShowRoom(false); setRoomForm({ room_number: '', room_name: '', department_id: '', floor: 'Ground Floor' }); setNotice({ kind: 'success', message: 'Room created.' }); load(); } catch (err) { setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Failed.' }); } }} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Room Number *</label><input className={inputCls} placeholder="7" value={roomForm.room_number} onChange={(e) => setRoomForm({ ...roomForm, room_number: e.target.value })} required /></div>
            <div><label className={labelCls}>Floor</label><input className={inputCls} value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Room Name *</label><input className={inputCls} placeholder="Room 7 · ENT" value={roomForm.room_name} onChange={(e) => setRoomForm({ ...roomForm, room_name: e.target.value })} required /></div>
          <div><label className={labelCls}>Department</label><select className={inputCls} value={roomForm.department_id} onChange={(e) => setRoomForm({ ...roomForm, department_id: e.target.value })}><option value="">None</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowRoom(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save</button></div>
        </form>
      </Modal>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const ShiftManagementPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [shifts, setShifts] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Shift form
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [shiftType, setShiftType] = useState('CUSTOM');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [crossesMidnight, setCrossesMidnight] = useState(false);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(15);

  // Assign Shift form
  const [assignMode, setAssignMode] = useState<'INDIVIDUAL' | 'DEPARTMENT' | 'UNIT'>('INDIVIDUAL');
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [selectedStaffIds, setSelectedStaffIds] = useState<number[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [notes, setNotes] = useState('');

  const loadData = async () => {
    const [sh, st, dp] = await Promise.all([
      apiFetch<any[]>('/api/shifts'),
      apiFetch<any[]>('/api/staff'),
      apiFetch<any[]>('/api/departments'),
    ]);
    setShifts(sh);
    setStaffList(st);
    setDepartments(dp);
    if (sh[0] && !selectedShiftId) setSelectedShiftId(String(sh[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/shifts', {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          shiftType,
          startTime,
          endTime,
          crossesMidnight,
          gracePeriodMinutes,
          colorHex: shiftType === 'NIGHT' ? '#0B2A4A' : shiftType === 'AFTERNOON' ? '#D97706' : '#0284C7',
        }),
      });
      setCode('');
      setName('');
      setMessage({ type: 'success', text: 'Shift template created successfully.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to create shift.' });
    }
  };

  const handleAssignShifts = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const payload: any = {
        shiftId: Number(selectedShiftId),
        startDate,
        endDate,
        notes,
        isManualOverride: true,
      };
      if (assignMode === 'INDIVIDUAL') payload.staffIds = selectedStaffIds;
      if (assignMode === 'DEPARTMENT') payload.departmentId = Number(selectedDeptId);
      if (assignMode === 'UNIT') payload.unitId = Number(selectedUnitId);

      const res = await apiFetch<{ assignmentsCreated: number }>('/api/assignments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMessage({
        type: 'success',
        text: `${res.assignmentsCreated} shift assignment(s) saved and staff notified.`,
      });
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to assign shifts.' });
    }
  };

  const toggleStaffSelection = (id: number) => {
    setSelectedStaffIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allUnits = departments.flatMap((d) =>
    (d.units || []).map((u: any) => ({ ...u, deptName: d.name }))
  );

  return (
    <div className="space-y-8">
      {message && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Shift Assignment Panel */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <CalendarPlus className="w-5 h-5 text-[#0B2A4A]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Assign Shifts to Staff, Departments, or Units
            </h2>
          </div>

          <form onSubmit={handleAssignShifts} className="space-y-4">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1">
              {(['INDIVIDUAL', 'DEPARTMENT', 'UNIT'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAssignMode(m)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    assignMode === m ? 'bg-white text-[#0B2A4A] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {m === 'INDIVIDUAL' ? 'Selected Staff' : m === 'DEPARTMENT' ? 'Whole Department' : 'Specific Unit'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Type</label>
                <select
                  required
                  value={selectedShiftId}
                  onChange={(e) => setSelectedShiftId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime}–{s.endTime})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {assignMode === 'INDIVIDUAL' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Staff Members ({selectedStaffIds.length} selected)
                </label>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {staffList.map((st) => (
                    <label
                      key={st.id}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={selectedStaffIds.includes(st.id)}
                        onChange={() => toggleStaffSelection(st.id)}
                      />
                      <span className="font-mono text-xs text-slate-500">{st.staffCode}</span>
                      <span className="font-medium text-slate-900">{st.fullName}</span>
                      <span className="text-xs text-slate-500 ml-auto">{st.departmentName}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {assignMode === 'DEPARTMENT' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Department
                </label>
                <select
                  required
                  value={selectedDeptId}
                  onChange={(e) => setSelectedDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Choose department...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.staffCount} staff)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {assignMode === 'UNIT' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Hospital Unit
                </label>
                <select
                  required
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Choose unit...</option>
                  {allUnits.map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.deptName} — {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Roster Note (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Call duty coverage for surgical ward"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg transition-colors"
            >
              Publish Shift Assignment
            </button>
          </form>
        </section>

        {/* Create Custom Shift Panel */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <Plus className="w-5 h-5 text-sky-700" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Create Custom Hospital Shift
            </h2>
          </div>

          <form onSubmit={handleCreateShift} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Code</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. CALL_24"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="MORNING">Morning</option>
                  <option value="AFTERNOON">Afternoon</option>
                  <option value="NIGHT">Night</option>
                  <option value="GENERAL">General Duty</option>
                  <option value="CUSTOM">Custom Shift</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Theatre Extended Shift"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Grace (min)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={gracePeriodMinutes}
                  onChange={(e) => setGracePeriodMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={crossesMidnight}
                onChange={(e) => setCrossesMidnight(e.target.checked)}
              />
              <span>Shift crosses midnight (ends on following calendar day)</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
            >
              Save Shift Template
            </button>
          </form>
        </section>
      </div>

      {/* Configured Shifts Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display font-semibold text-base text-slate-900">
            Configured Hospital Shifts
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-6 py-3 font-semibold">Code</th>
                <th className="px-6 py-3 font-semibold">Shift Name</th>
                <th className="px-6 py-3 font-semibold">Type</th>
                <th className="px-6 py-3 font-semibold">Start – End</th>
                <th className="px-6 py-3 font-semibold">Midnight Span</th>
                <th className="px-6 py-3 font-semibold text-right">Grace Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shifts.map((sh) => (
                <tr key={sh.id} className="hover:bg-slate-50">
                  <td className="px-6 py-3 font-mono font-semibold text-[#0B2A4A]">{sh.code}</td>
                  <td className="px-6 py-3 font-medium text-slate-900">{sh.name}</td>
                  <td className="px-6 py-3 text-slate-600">{sh.shiftType}</td>
                  <td className="px-6 py-3 font-mono tabular-nums text-slate-800">
                    {sh.startTime} – {sh.endTime}
                  </td>
                  <td className="px-6 py-3 text-slate-600">
                    {sh.crossesMidnight ? 'Yes (+1 day)' : 'Same day'}
                  </td>
                  <td className="px-6 py-3 font-mono tabular-nums text-right text-slate-600">
                    {sh.gracePeriodMinutes} mins
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const DepartmentManagementPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [departments, setDepartments] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Department
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [headStaffId, setHeadStaffId] = useState('');
  const [defaultShiftId, setDefaultShiftId] = useState('');

  // Create Unit
  const [unitDeptId, setUnitDeptId] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');

  const loadData = async () => {
    const [dp, st, sh] = await Promise.all([
      apiFetch<any[]>('/api/departments'),
      apiFetch<any[]>('/api/staff'),
      apiFetch<any[]>('/api/shifts'),
    ]);
    setDepartments(dp);
    setStaffList(st);
    setShifts(sh);
    if (dp[0] && !unitDeptId) setUnitDeptId(String(dp[0].id));
    if (sh[0] && !defaultShiftId) setDefaultShiftId(String(sh[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({
          code: deptCode,
          name: deptName,
          description: deptDesc,
          headStaffId: headStaffId ? Number(headStaffId) : null,
          defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
        }),
      });
      setDeptCode('');
      setDeptName('');
      setDeptDesc('');
      setMessage({ type: 'success', text: 'Department created successfully.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to create department.' });
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/units', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(unitDeptId),
          code: unitCode,
          name: unitName,
        }),
      });
      setUnitCode('');
      setUnitName('');
      setMessage({ type: 'success', text: 'Hospital unit added successfully.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to add unit.' });
    }
  };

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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateDept}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#0B2A4A]" />
            <h2 className="font-display text-lg font-bold text-slate-900">Create Department</h2>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Code</label>
              <input
                type="text"
                required
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="e.g. RAD"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Department Name
              </label>
              <input
                type="text"
                required
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="e.g. Radiology & Imaging"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Head of Department
              </label>
              <select
                value={headStaffId}
                onChange={(e) => setHeadStaffId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Assign later...</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Default Shift
              </label>
              <select
                value={defaultShiftId}
                onChange={(e) => setDefaultShiftId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {shifts.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={deptDesc}
              onChange={(e) => setDeptDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
          >
            Save Department
          </button>
        </form>

        <form
          onSubmit={handleCreateUnit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-5 h-5 text-sky-700" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Create Clinical / Admin Unit
            </h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Parent Department
            </label>
            <select
              value={unitDeptId}
              onChange={(e) => setUnitDeptId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Code</label>
              <input
                type="text"
                required
                value={unitCode}
                onChange={(e) => setUnitCode(e.target.value)}
                placeholder="e.g. RAD-CT"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Name</label>
              <input
                type="text"
                required
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="e.g. CT & Ultrasound Suite"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
          >
            Add Unit
          </button>
        </form>
      </div>

      {/* Departments & Units Directory */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {departments.map((d) => (
          <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono text-sky-700 font-semibold">{d.code}</div>
                <h3 className="font-display font-bold text-base text-slate-900">{d.name}</h3>
              </div>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                {d.staffCount} Staff
              </span>
            </div>
            <p className="text-xs text-slate-600">{d.description}</p>
            <div className="text-xs text-slate-700 pt-1">
              Head: <span className="font-semibold">{d.headName}</span> · Default Shift:{' '}
              <span className="font-semibold">{d.defaultShiftName || 'Not set'}</span>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Units</div>
              <div className="flex flex-wrap gap-2">
                {(d.units || []).length === 0 ? (
                  <span className="text-xs text-slate-400">No units added</span>
                ) : (
                  d.units.map((u: any) => (
                    <span
                      key={u.id}
                      className="text-xs text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md"
                    >
                      {u.name}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

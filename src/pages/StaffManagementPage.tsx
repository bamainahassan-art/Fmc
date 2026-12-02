import React, { useEffect, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const StaffManagementPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [staffList, setStaffList] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Registration form
  const [staffCode, setStaffCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [designation, setDesignation] = useState('');
  const [employmentCategory, setEmploymentCategory] = useState('Clinical');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [officialEmail, setOfficialEmail] = useState('');
  const [dateOfEmployment, setDateOfEmployment] = useState(new Date().toISOString().slice(0, 10));
  const [defaultShiftId, setDefaultShiftId] = useState('');
  const [role, setRole] = useState('STAFF');
  const [portalPassword, setPortalPassword] = useState('');

  const loadData = async () => {
    const [st, dp, sh] = await Promise.all([
      apiFetch<any[]>('/api/staff'),
      apiFetch<any[]>('/api/departments'),
      apiFetch<any[]>('/api/shifts'),
    ]);
    setStaffList(st);
    setDepartments(dp);
    setShifts(sh);
    if (dp[0] && !departmentId) setDepartmentId(String(dp[0].id));
    if (sh[0] && !defaultShiftId) setDefaultShiftId(String(sh[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/staff', {
        method: 'POST',
        body: JSON.stringify({
          staffCode,
          fullName,
          departmentId: Number(departmentId),
          unitId: unitId ? Number(unitId) : null,
          designation,
          employmentCategory,
          phoneNumber,
          officialEmail,
          dateOfEmployment,
          defaultShiftId: Number(defaultShiftId),
          role,
          portalPassword,
        }),
      });
      setShowForm(false);
      setStaffCode('');
      setFullName('');
      setOfficialEmail('');
      setPortalPassword('');
      setMessage({ type: 'success', text: 'Staff member registered and portal account created.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Registration failed.' });
    }
  };

  const toggleStatus = async (s: any) => {
    const nextStatus = s.accountStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await apiFetch(`/api/staff/${s.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...s, accountStatus: nextStatus }),
    });
    await loadData();
  };

  const selectedDeptUnits =
    departments.find((d) => String(d.id) === departmentId)?.units || [];

  const filtered = staffList.filter((s) => {
    if (deptFilter && String(s.departmentId) !== deptFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.staffCode.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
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

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Staff ID, name, or designation..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
        >
          <UserPlus className="w-4 h-4" />
          <span>{showForm ? 'Close Form' : 'Register New Staff'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleRegister}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="font-display font-semibold text-base text-slate-900">
            New Staff Registration
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unique Staff ID
              </label>
              <input
                type="text"
                required
                value={staffCode}
                onChange={(e) => setStaffCode(e.target.value)}
                placeholder="e.g. FMCBK/NUR/015"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official Email
              </label>
              <input
                type="email"
                required
                value={officialEmail}
                onChange={(e) => setOfficialEmail(e.target.value)}
                placeholder="name@fmcbk.gov.ng"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <select
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setUnitId('');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">General Department Unit</option>
                {selectedDeptUnits.map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Designation</label>
              <input
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Senior Nursing Officer"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Employment Category
              </label>
              <select
                value={employmentCategory}
                onChange={(e) => setEmploymentCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Clinical">Clinical</option>
                <option value="Nursing">Nursing</option>
                <option value="Allied Health">Allied Health</option>
                <option value="Administrative">Administrative</option>
                <option value="Technical">Technical</option>
                <option value="Support">Support</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+234 803 ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date of Employment
              </label>
              <input
                type="date"
                required
                value={dateOfEmployment}
                onChange={(e) => setDateOfEmployment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Assigned Default Shift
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">System Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                disabled={user?.role !== 'SUPER_ADMIN'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="STAFF">Staff Member</option>
                <option value="HOD">Head of Department</option>
                <option value="HR_ADMIN">HR Administrator</option>
                <option value="SUPER_ADMIN">Super Administrator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Initial Portal Password (Optional)
              </label>
              <input
                type="password"
                minLength={8}
                value={portalPassword}
                onChange={(e) => setPortalPassword(e.target.value)}
                placeholder="Min 8 chars (or use Google SSO)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            Save Staff Record
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold">Staff</th>
                <th className="px-5 py-3 font-semibold">Department &amp; Unit</th>
                <th className="px-5 py-3 font-semibold">Designation</th>
                <th className="px-5 py-3 font-semibold">Default Shift</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {s.photoUrl ? (
                        <img
                          src={s.photoUrl}
                          alt={s.fullName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-sky-100 text-[#0B2A4A] font-bold text-xs flex items-center justify-center">
                          {s.fullName
                            .split(' ')
                            .slice(0, 2)
                            .map((w: string) => w[0])
                            .join('')}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-slate-900">{s.fullName}</div>
                        <div className="text-xs font-mono text-slate-500">{s.staffCode}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-slate-800">{s.departmentName}</div>
                    <div className="text-xs text-slate-500">{s.unitName}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-slate-800">{s.designation}</div>
                    <div className="text-xs text-slate-500">{s.employmentCategory}</div>
                  </td>
                  <td className="px-5 py-3 text-slate-700">{s.defaultShiftName}</td>
                  <td className="px-5 py-3 text-xs font-semibold text-[#0B2A4A]">
                    {String(s.role).replace(/_/g, ' ')}
                  </td>
                  <td className="px-5 py-3">
                    <StatusLabel status={s.accountStatus} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleStatus(s)}
                      className="text-xs font-semibold text-sky-700 hover:text-sky-900"
                    >
                      {s.accountStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

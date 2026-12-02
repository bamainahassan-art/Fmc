import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { exportToExcel, exportToPdf } from '../utils/exports.ts';

function addDays(base: string, days: number) {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const DutyRosterPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [anchorDate, setAnchorDate] = useState(today);
  const [deptFilter, setDeptFilter] = useState('');
  const [departments, setDepartments] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [restDays, setRestDays] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const rangeStart = viewMode === 'daily' ? anchorDate : viewMode === 'weekly' ? anchorDate : `${anchorDate.slice(0, 7)}-01`;
  const numDays = viewMode === 'daily' ? 1 : viewMode === 'weekly' ? 7 : 14;
  const rangeEnd = addDays(rangeStart, numDays - 1);

  const dates: string[] = [];
  for (let i = 0; i < numDays; i++) {
    dates.push(addDays(rangeStart, i));
  }

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ from: rangeStart, to: rangeEnd });
        if (deptFilter) qs.set('departmentId', deptFilter);
        const [asgs, rest, lvs, st, depts] = await Promise.all([
          apiFetch<any[]>(`/api/assignments?${qs.toString()}`),
          apiFetch<any[]>('/api/rest-days'),
          apiFetch<any[]>('/api/leaves'),
          apiFetch<any[]>('/api/staff'),
          apiFetch<any[]>('/api/departments'),
        ]);
        setAssignments(asgs);
        setRestDays(rest);
        setLeaves(lvs.filter((l) => l.status === 'APPROVED'));
        setStaffList(deptFilter ? st.filter((s) => String(s.departmentId) === deptFilter) : st);
        setDepartments(depts);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [anchorDate, viewMode, deptFilter]);

  const getCellInfo = (staffId: number, d: string) => {
    const lv = leaves.find((l) => l.staffId === staffId && l.startDate <= d && l.endDate >= d);
    if (lv) {
      return {
        label: `${lv.leaveType} LEAVE`,
        sub: 'Approved',
        cls: 'bg-purple-50 text-purple-900 border-purple-200',
      };
    }
    const asg = assignments.find((a) => a.staffId === staffId && a.dutyDate === d);
    if (asg) {
      const t = asg.shiftType;
      const cls =
        t === 'MORNING'
          ? 'bg-sky-50 text-sky-900 border-sky-200'
          : t === 'AFTERNOON'
          ? 'bg-amber-50 text-amber-900 border-amber-200'
          : t === 'NIGHT'
          ? 'bg-[#0B2A4A] text-white border-[#0B2A4A]'
          : 'bg-emerald-50 text-emerald-900 border-emerald-200';
      return {
        label: asg.shiftName.replace(' Shift', ''),
        sub: `${asg.startTime}–${asg.endTime}`,
        cls,
      };
    }
    const rd = restDays.find((r) => r.staffId === staffId && r.restDate === d);
    if (rd) {
      return {
        label: 'OFF DUTY',
        sub: rd.restType,
        cls: 'bg-slate-100 text-slate-600 border-slate-200',
      };
    }
    return {
      label: '—',
      sub: '',
      cls: 'bg-white text-slate-400 border-slate-100',
    };
  };

  const handleExportPdf = () => {
    exportToPdf({
      filename: `fmcbk-duty-roster-${rangeStart}`,
      reportTitle: `Hospital Duty Roster (${viewMode.toUpperCase()})`,
      dateRange: `${rangeStart} to ${rangeEnd}`,
      authorizedOfficer: user?.fullName || 'Hospital Administration',
      headers: ['Staff ID', 'Name', 'Department', ...dates.map((d) => d.slice(5))],
      rows: staffList.map((st) => [
        st.staffCode,
        st.fullName,
        st.departmentName,
        ...dates.map((d) => {
          const c = getCellInfo(st.id, d);
          return c.sub ? `${c.label} (${c.sub})` : c.label;
        }),
      ]),
    });
  };

  const handleExportExcel = () => {
    exportToExcel(
      `fmcbk-duty-roster-${rangeStart}`,
      ['Staff ID', 'Full Name', 'Department', 'Unit', ...dates],
      staffList.map((st) => [
        st.staffCode,
        st.fullName,
        st.departmentName,
        st.unitName,
        ...dates.map((d) => {
          const c = getCellInfo(st.id, d);
          return c.sub ? `${c.label} (${c.sub})` : c.label;
        }),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1">
            {(['daily', 'weekly', 'monthly'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize ${
                  viewMode === m ? 'bg-white text-[#0B2A4A] shadow-sm' : 'text-slate-600'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
          />

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Accessible Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg"
          >
            <Printer className="w-4 h-4" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
          >
            <FileText className="w-4 h-4" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-sky-100 border border-sky-300" /> Morning Shift
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" /> Afternoon Shift
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[#0B2A4A]" /> Night Shift
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-slate-200 border border-slate-300" /> Off-Duty / Rest
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-purple-100 border border-purple-300" /> Approved Leave
        </span>
      </div>

      {/* Roster Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="px-4 py-3 font-semibold min-w-[200px] sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                  Staff Member
                </th>
                {dates.map((d) => (
                  <th key={d} className="px-3 py-3 font-semibold font-mono tabular-nums min-w-[112px] text-center">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={dates.length + 1} className="px-6 py-10 text-center text-slate-500">
                    Loading duty roster...
                  </td>
                </tr>
              ) : staffList.length === 0 ? (
                <tr>
                  <td colSpan={dates.length + 1} className="px-6 py-10 text-center text-slate-500">
                    No staff matched this filter.
                  </td>
                </tr>
              ) : (
                staffList.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <div className="font-semibold text-slate-900">{st.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {st.staffCode} · {st.unitName || st.departmentName}
                      </div>
                    </td>
                    {dates.map((d) => {
                      const cell = getCellInfo(st.id, d);
                      return (
                        <td key={d} className="p-1.5">
                          <div className={`px-2 py-1.5 rounded border text-center ${cell.cls}`}>
                            <div className="font-semibold truncate">{cell.label}</div>
                            {cell.sub && (
                              <div className="text-[10px] opacity-85 font-mono tabular-nums">
                                {cell.sub}
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

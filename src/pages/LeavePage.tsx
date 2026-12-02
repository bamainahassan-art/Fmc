import React, { useEffect, useState } from 'react';
import { CalendarOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const LeavePage: React.FC = () => {
  const { user, staff, apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [restDays, setRestDays] = useState<any[]>([]);
  const [leaveType, setLeaveType] = useState('ANNUAL');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [documentRef, setDocumentRef] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isHod = ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'].includes(user?.role || '');
  const isHr = ['SUPER_ADMIN', 'HR_ADMIN'].includes(user?.role || '');

  const loadData = async () => {
    const [lv, hl, rd] = await Promise.all([
      apiFetch<any[]>('/api/leaves'),
      apiFetch<any[]>('/api/holidays'),
      apiFetch<any[]>('/api/rest-days'),
    ]);
    setLeaves(lv);
    setHolidays(hl);
    setRestDays(rd);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify({ leaveType, startDate, endDate, reason, documentRef }),
      });
      setReason('');
      setDocumentRef('');
      setMessage({ type: 'success', text: 'Leave application submitted for Department Head review.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to submit leave application.' });
    }
  };

  const handleHodReview = async (id: number, recommend: boolean) => {
    await apiFetch(`/api/leaves/${id}/hod-review`, {
      method: 'POST',
      body: JSON.stringify({ recommend }),
    });
    await loadData();
  };

  const handleHrDecide = async (id: number, approve: boolean) => {
    await apiFetch(`/api/leaves/${id}/hr-decide`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    });
    await loadData();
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

      {/* Leave Balances */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Annual Leave Balance</div>
          <div className="font-display text-2xl font-bold text-[#0B2A4A] mt-1 tabular-nums">
            {staff?.annualLeaveBalance ?? 30} days
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Casual Leave Balance</div>
          <div className="font-display text-2xl font-bold text-sky-700 mt-1 tabular-nums">
            {staff?.casualLeaveBalance ?? 7} days
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Sick Leave Entitlement</div>
          <div className="font-display text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {staff?.sickLeaveBalance ?? 14} days
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <CalendarOff className="w-5 h-5 text-[#0B2A4A]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Submit Leave Application
            </h2>
          </div>

          <form onSubmit={handleApply} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ANNUAL">Annual Leave</option>
                <option value="CASUAL">Casual Leave</option>
                <option value="SICK">Sick Leave</option>
                <option value="MATERNITY">Maternity Leave</option>
                <option value="STUDY">Study Leave</option>
                <option value="EMERGENCY">Emergency Leave</option>
                <option value="OTHER">Other Approved Leave</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supporting Document Reference (Optional)
              </label>
              <input
                type="text"
                value={documentRef}
                onChange={(e) => setDocumentRef(e.target.value)}
                placeholder="e.g. Medical Certificate / Conference Invite Ref"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain your leave request..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
            >
              Submit Application
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display font-semibold text-base text-slate-900">
              Leave Requests &amp; Two-Stage Approvals
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {leaves.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No leave requests found.</div>
            ) : (
              leaves.map((lv) => (
                <div key={lv.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{lv.fullName}</span>
                      <span className="text-xs font-mono text-slate-500 ml-2">
                        {lv.staffCode} · {lv.departmentName}
                      </span>
                    </div>
                    <StatusLabel status={lv.status} />
                  </div>
                  <div className="text-xs font-semibold text-sky-800">
                    {lv.leaveType} LEAVE · {lv.startDate} to {lv.endDate} ({lv.totalDays} days)
                  </div>
                  <p className="text-xs text-slate-600">{lv.reason}</p>

                  <div className="flex flex-wrap gap-2 pt-2">
                    {lv.status === 'PENDING_HOD' && isHod && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleHodReview(lv.id, true)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
                        >
                          HOD Recommend to HR
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHodReview(lv.id, false)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                          Decline
                        </button>
                      </>
                    )}

                    {lv.status === 'PENDING_HR' && isHr && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleHrDecide(lv.id, true)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          HR Final Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHrDecide(lv.id, false)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                          HR Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Holidays & Rest Days Reference */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-3">
            Public &amp; Hospital Holidays
          </h3>
          <div className="divide-y divide-slate-100">
            {holidays.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-800">{h.name}</span>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {h.holidayDate} · {h.holidayType}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-3">
            Scheduled Rest Days
          </h3>
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {restDays.slice(0, 12).map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-slate-800">{r.fullName}</span>
                  <span className="text-xs text-slate-500 ml-2">{r.restType}</span>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-600">{r.restDate}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

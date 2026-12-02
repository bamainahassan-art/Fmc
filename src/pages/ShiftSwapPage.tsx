import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const ShiftSwapPage: React.FC = () => {
  const { user, staff, apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [tab, setTab] = useState<'swaps' | 'replacements'>('swaps');
  const [swaps, setSwaps] = useState<any[]>([]);
  const [replacements, setReplacements] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Swap form
  const [myAsgId, setMyAsgId] = useState('');
  const [targetStaffId, setTargetStaffId] = useState('');
  const [targetAsgId, setTargetAsgId] = useState('');
  const [swapReason, setSwapReason] = useState('');

  // Replacement form (Admin/HOD)
  const [origStaffId, setOrigStaffId] = useState('');
  const [repStaffId, setRepStaffId] = useState('');
  const [repDate, setRepDate] = useState(today);
  const [repShiftId, setRepShiftId] = useState('');
  const [repReason, setRepReason] = useState('');
  const [isEmergency, setIsEmergency] = useState(true);

  const isManager = ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'].includes(user?.role || '');

  const loadData = async () => {
    const end = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const [sw, rp, asg, st, sh] = await Promise.all([
      apiFetch<any[]>('/api/swaps'),
      apiFetch<any[]>('/api/replacements'),
      apiFetch<any[]>(`/api/assignments?from=${today}&to=${end}`),
      apiFetch<any[]>('/api/staff'),
      apiFetch<any[]>('/api/shifts'),
    ]);
    setSwaps(sw);
    setReplacements(rp);
    setAssignments(asg);
    setStaffList(st);
    setShifts(sh);
    if (sh[0] && !repShiftId) setRepShiftId(String(sh[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const myAssignments = assignments.filter((a) => a.staffId === staff?.id);
  const peerAssignments = assignments.filter(
    (a) => String(a.staffId) === targetStaffId
  );

  const handleRequestSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/swaps', {
        method: 'POST',
        body: JSON.stringify({
          requesterAssignmentId: Number(myAsgId),
          targetStaffId: Number(targetStaffId),
          targetAssignmentId: Number(targetAsgId),
          reason: swapReason,
        }),
      });
      setSwapReason('');
      setMessage({ type: 'success', text: 'Shift swap request sent to colleague for acceptance.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Swap eligibility check failed.' });
    }
  };

  const handlePeerRespond = async (id: number, accept: boolean) => {
    setMessage(null);
    try {
      await apiFetch(`/api/swaps/${id}/peer-respond`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message });
    }
  };

  const handleHodDecide = async (id: number, approve: boolean) => {
    setMessage(null);
    try {
      await apiFetch(`/api/swaps/${id}/hod-decide`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      setMessage({
        type: 'success',
        text: approve ? 'Shift swap approved and roster updated automatically.' : 'Shift swap rejected.',
      });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message });
    }
  };

  const handleAssignReplacement = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/replacements', {
        method: 'POST',
        body: JSON.stringify({
          originalStaffId: Number(origStaffId),
          replacementStaffId: Number(repStaffId),
          dutyDate: repDate,
          shiftId: Number(repShiftId),
          reason: repReason,
          isEmergency,
        }),
      });
      setRepReason('');
      setMessage({ type: 'success', text: 'Replacement staff assigned and notified.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to assign replacement.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex p-1 bg-slate-200/70 rounded-lg gap-1">
        <button
          type="button"
          onClick={() => setTab('swaps')}
          className={`px-4 py-2 text-xs font-semibold rounded-md ${
            tab === 'swaps' ? 'bg-white text-[#0B2A4A] shadow-sm' : 'text-slate-600'
          }`}
        >
          Shift Swap Requests
        </button>
        <button
          type="button"
          onClick={() => setTab('replacements')}
          className={`px-4 py-2 text-xs font-semibold rounded-md ${
            tab === 'replacements' ? 'bg-white text-[#0B2A4A] shadow-sm' : 'text-slate-600'
          }`}
        >
          Emergency &amp; Staff Replacements
        </button>
      </div>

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

      {tab === 'swaps' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <ArrowLeftRight className="w-5 h-5 text-[#0B2A4A]" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Request a Shift Swap
              </h2>
            </div>

            <form onSubmit={handleRequestSwap} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  My Scheduled Shift
                </label>
                <select
                  required
                  value={myAsgId}
                  onChange={(e) => setMyAsgId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select your shift...</option>
                  {myAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.dutyDate} — {a.shiftName} ({a.startTime}–{a.endTime})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Colleague to Swap With
                </label>
                <select
                  required
                  value={targetStaffId}
                  onChange={(e) => {
                    setTargetStaffId(e.target.value);
                    setTargetAsgId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select colleague...</option>
                  {staffList
                    .filter((s) => s.id !== staff?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.staffCode})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Colleague&apos;s Scheduled Shift
                </label>
                <select
                  required
                  value={targetAsgId}
                  onChange={(e) => setTargetAsgId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select colleague&apos;s shift...</option>
                  {peerAssignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.dutyDate} — {a.shiftName} ({a.startTime}–{a.endTime})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                <textarea
                  required
                  rows={3}
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="Provide reason for shift swap..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
              >
                Submit Swap Request
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display font-semibold text-base text-slate-900">
                Shift Swap Queue &amp; Approvals
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {swaps.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No shift swap requests found.
                </div>
              ) : (
                swaps.map((sw) => (
                  <div key={sw.id} className="p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900">
                        {sw.requesterName} ({sw.dutyDate} · {sw.requesterShiftName}) ↔{' '}
                        {sw.targetName} ({sw.targetDutyDate} · {sw.targetShiftName})
                      </div>
                      <StatusLabel status={sw.status} />
                    </div>
                    <p className="text-xs text-slate-600">{sw.reason}</p>

                    <div className="flex flex-wrap gap-2 pt-2">
                      {sw.status === 'PENDING_PEER' && sw.targetStaffId === staff?.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePeerRespond(sw.id, true)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                          >
                            Accept Swap
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePeerRespond(sw.id, false)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                          >
                            Decline
                          </button>
                        </>
                      )}

                      {sw.status === 'PENDING_HOD' && isManager && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleHodDecide(sw.id, true)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                          >
                            Approve &amp; Update Roster
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHodDecide(sw.id, false)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                          >
                            Reject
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
      )}

      {tab === 'replacements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isManager && (
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <ShieldAlert className="w-5 h-5 text-red-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Assign Emergency / Duty Replacement
                </h2>
              </div>

              <form onSubmit={handleAssignReplacement} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Original Staff Being Replaced
                  </label>
                  <select
                    required
                    value={origStaffId}
                    onChange={(e) => setOrigStaffId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Choose staff...</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.staffCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Replacement Staff
                  </label>
                  <select
                    required
                    value={repStaffId}
                    onChange={(e) => setRepStaffId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Choose replacement...</option>
                    {staffList
                      .filter((s) => String(s.id) !== origStaffId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} ({s.staffCode})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Duty Date
                    </label>
                    <input
                      type="date"
                      required
                      value={repDate}
                      onChange={(e) => setRepDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Shift</label>
                    <select
                      required
                      value={repShiftId}
                      onChange={(e) => setRepShiftId(e.target.value)}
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

                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={isEmergency}
                    onChange={(e) => setIsEmergency(e.target.checked)}
                  />
                  <span>Mark as Emergency Duty Call-Up</span>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                  <textarea
                    required
                    rows={2}
                    value={repReason}
                    onChange={(e) => setRepReason(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
                >
                  Assign Replacement &amp; Notify
                </button>
              </form>
            </section>
          )}

          <section
            className={`${
              isManager ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-slate-200 rounded-xl overflow-hidden`}
          >
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display font-semibold text-base text-slate-900">
                Staff Replacement Log
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Date</th>
                    <th className="px-5 py-3 font-semibold">Original Staff</th>
                    <th className="px-5 py-3 font-semibold">Replacement</th>
                    <th className="px-5 py-3 font-semibold">Shift</th>
                    <th className="px-5 py-3 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {replacements.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3 font-mono tabular-nums">{r.dutyDate}</td>
                      <td className="px-5 py-3">{r.originalStaffName}</td>
                      <td className="px-5 py-3 font-medium text-[#0B2A4A]">
                        {r.replacementStaffName}
                      </td>
                      <td className="px-5 py-3">{r.shiftName}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {r.isEmergency ? '[Emergency] ' : ''}
                        {r.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

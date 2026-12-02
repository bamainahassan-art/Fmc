import React, { useEffect, useState } from 'react';
import { Play, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const ShiftRotationPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [rules, setRules] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [frequency, setFrequency] = useState('WEEKLY');
  const [intervalDays, setIntervalDays] = useState(7);
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [respectManualOverrides, setRespectManualOverrides] = useState(true);
  const [patternShiftIds, setPatternShiftIds] = useState<string[]>([]);

  const loadData = async () => {
    const [r, d, s] = await Promise.all([
      apiFetch<any[]>('/api/rotations'),
      apiFetch<any[]>('/api/departments'),
      apiFetch<any[]>('/api/shifts'),
    ]);
    setRules(r);
    setDepartments(d);
    setShifts(s);
    if (s.length >= 3 && patternShiftIds.length === 0) {
      setPatternShiftIds([String(s[0].id), String(s[1].id), String(s[2].id), 'REST']);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const pattern = patternShiftIds.map((val) => {
        if (val === 'REST') return { shiftId: null, label: 'Rest Day', isRest: true };
        const sh = shifts.find((x) => String(x.id) === val);
        return { shiftId: Number(val), label: sh?.name || 'Shift' };
      });
      await apiFetch('/api/rotations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          departmentId: departmentId ? Number(departmentId) : null,
          frequency,
          intervalDays,
          effectiveFrom,
          respectManualOverrides,
          pattern,
        }),
      });
      setName('');
      setMessage({ type: 'success', text: 'Automatic rotation rule created.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to save rotation rule.' });
    }
  };

  const handleRunRule = async (ruleId: number) => {
    setMessage(null);
    try {
      const end = new Date(Date.now() + 27 * 86400000).toISOString().slice(0, 10);
      const res = await apiFetch<any>(`/api/rotations/${ruleId}/run`, {
        method: 'POST',
        body: JSON.stringify({ startDate: today, endDate: end }),
      });
      setMessage({
        type: 'success',
        text: `Executed "${res.ruleName}": ${res.assignedCount} shifts scheduled across ${res.staffProcessed} staff (${res.skippedManualCount} manual overrides & ${res.skippedLeaveCount} approved leaves preserved).`,
      });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Rotation execution failed.' });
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <Plus className="w-5 h-5 text-[#0B2A4A]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Configure Automatic Shift Rotation
            </h2>
          </div>

          <form onSubmit={handleCreateRule} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rule Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. ICU Weekly 3-Shift Cycle"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Hospital Staff</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Frequency</label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="DAILY">Daily Rotation</option>
                  <option value="WEEKLY">Weekly Rotation</option>
                  <option value="MONTHLY">Monthly Rotation</option>
                  <option value="CUSTOM">Custom Interval (Days)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Effective From
                </label>
                <input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {frequency === 'CUSTOM' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Interval Days
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Rotation Sequence</label>
                <button
                  type="button"
                  onClick={() =>
                    setPatternShiftIds((prev) => [...prev, shifts[0] ? String(shifts[0].id) : 'REST'])
                  }
                  className="text-xs font-semibold text-sky-700"
                >
                  + Add Step
                </button>
              </div>
              <div className="space-y-2">
                {patternShiftIds.map((val, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500 w-16">
                      Step {idx + 1}
                    </span>
                    <select
                      value={val}
                      onChange={(e) => {
                        const next = [...patternShiftIds];
                        next[idx] = e.target.value;
                        setPatternShiftIds(next);
                      }}
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {shifts.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name} ({s.startTime}–{s.endTime})
                        </option>
                      ))}
                      <option value="REST">Rotational Rest / Off-Duty Day</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={respectManualOverrides}
                onChange={(e) => setRespectManualOverrides(e.target.checked)}
              />
              <span>Protect approved manual changes &amp; leave schedules from overwrite</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
            >
              Create Rotation Rule
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display font-semibold text-base text-slate-900">
              Active Rotation Schedules
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {rules.map((r) => {
              const steps = JSON.parse(r.patternJson || '[]');
              return (
                <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">
                      {r.departmentName} · {r.frequency} cycle · Effective {r.effectiveFrom}
                    </div>
                    <div className="text-xs text-sky-800 font-medium pt-1">
                      Pattern: {steps.map((s: any) => s.label).join(' → ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRunRule(r.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run 28-Day Rotation</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const SettingsPage: React.FC = () => {
  const { user, apiFetch, refreshSession } = useAuth();
  const [form, setForm] = useState<any>(null);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    const [s, h] = await Promise.all([
      apiFetch<any>('/api/settings'),
      apiFetch<any[]>('/api/holidays'),
    ]);
    setForm(s);
    setHolidays(h);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await refreshSession();
      setMessage({ type: 'success', text: 'Hospital attendance & security settings saved.' });
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Only Super Administrators can save settings.' });
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/holidays', {
        method: 'POST',
        body: JSON.stringify({ name: newHolidayName, holidayDate: newHolidayDate, holidayType: 'PUBLIC' }),
      });
      setNewHolidayName('');
      setNewHolidayDate('');
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message });
    }
  };

  const handleDeleteHoliday = async (id: number) => {
    await apiFetch(`/api/holidays/${id}`, { method: 'DELETE' });
    await loadData();
  };

  if (!form) return <div className="p-8 text-sm text-slate-500">Loading system settings...</div>;

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  return (
    <div className="space-y-8 max-w-5xl">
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

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Attendance Rules, Geofencing &amp; Security Policy
            </h2>
            <p className="text-xs text-slate-500">
              Configure hospital verification perimeters, shift tolerances, and NDPA security controls.
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
            >
              <Save className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Geofence Latitude (Birnin Kudu)
            </label>
            <input
              type="number"
              step="0.0001"
              disabled={!isSuperAdmin}
              value={form.geofenceLat}
              onChange={(e) => setForm({ ...form, geofenceLat: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Geofence Longitude
            </label>
            <input
              type="number"
              step="0.0001"
              disabled={!isSuperAdmin}
              value={form.geofenceLng}
              onChange={(e) => setForm({ ...form, geofenceLng: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Perimeter Radius (meters)
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.geofenceRadiusMeters}
              onChange={(e) => setForm({ ...form, geofenceRadiusMeters: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Late Grace (mins)
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.lateGraceMinutes}
              onChange={(e) => setForm({ ...form, lateGraceMinutes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Early Exit Grace (m)
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.earlyDepartureGraceMinutes}
              onChange={(e) => setForm({ ...form, earlyDepartureGraceMinutes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Overtime Threshold (m)
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.overtimeThresholdMinutes}
              onChange={(e) => setForm({ ...form, overtimeThresholdMinutes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Min Rest Hours
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.minRestHoursBetweenShifts}
              onChange={(e) => setForm({ ...form, minRestHoursBetweenShifts: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Session Timeout (m)
            </label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={form.sessionTimeoutMinutes}
              onChange={(e) => setForm({ ...form, sessionTimeoutMinutes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {[
            { key: 'requireGpsForCheckIn', label: 'Require GPS Geofence for Check-In' },
            { key: 'allowQrCheckIn', label: 'Enable QR Code Duty Station Check-In' },
            { key: 'biometricIntegrationEnabled', label: 'Enable Biometric Bridge Mode' },
            { key: 'requireAdminMfa', label: 'Require 2FA/MFA for Administrators' },
            { key: 'emailNotificationsEnabled', label: 'Enable Email Alerts' },
            { key: 'smsNotificationsEnabled', label: 'Enable SMS Gateway Alerts' },
          ].map((item) => (
            <label key={item.key} className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={Boolean(form[item.key])}
                onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </form>

      {/* Public Holidays Management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display font-semibold text-base text-slate-900">
          Public &amp; Institutional Holidays
        </h3>
        <form onSubmit={handleAddHoliday} className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={newHolidayName}
            onChange={(e) => setNewHolidayName(e.target.value)}
            placeholder="Holiday Name"
            className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            required
            value={newHolidayDate}
            onChange={(e) => setNewHolidayDate(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
          >
            Add Holiday
          </button>
        </form>
        <div className="divide-y divide-slate-100">
          {holidays.map((h) => (
            <div key={h.id} className="py-2.5 flex items-center justify-between text-sm">
              <div>
                <span className="font-medium text-slate-900">{h.name}</span>
                <span className="font-mono text-xs text-slate-500 ml-3">{h.holidayDate}</span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteHoliday(h.id)}
                className="text-xs font-semibold text-red-600 hover:text-red-800"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

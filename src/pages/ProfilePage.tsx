import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';

export const ProfilePage: React.FC = () => {
  const { user, staff, apiFetch, refreshSession } = useAuth();
  const [phoneNumber, setPhoneNumber] = useState(staff?.phoneNumber || '');
  const [mfaEnabled, setMfaEnabled] = useState(user?.mfaEnabled ?? false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          phoneNumber,
          mfaEnabled,
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      await refreshSession();
      setMessage({ type: 'success', text: 'Profile and security settings updated.' });
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Failed to update profile.' });
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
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

      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        {staff?.photoUrl ? (
          <img
            src={staff.photoUrl}
            alt={user?.fullName}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl object-cover border border-slate-200"
          />
        ) : (
          <div className="w-20 h-20 rounded-xl bg-[#0B2A4A] text-white font-display text-2xl font-bold flex items-center justify-center">
            {user?.fullName?.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{user?.fullName}</h2>
          <div className="text-sm text-slate-600 mt-0.5">
            {staff?.designation || user?.role} · {staff?.departmentName || 'Administration'}
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1">
            Staff ID: {staff?.staffCode || 'N/A'} · Email: {user?.email}
          </div>
        </div>
      </section>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display font-semibold text-base text-slate-900">
          Contact &amp; Account Security
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              type="text"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={mfaEnabled}
                onChange={(e) => setMfaEnabled(e.target.checked)}
              />
              <span>Enable Two-Factor Verification on Portal Sign-In</span>
            </label>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Password (if changing)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Portal Password (min 8 chars)
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
        >
          Update Profile
        </button>
      </form>
    </div>
  );
};

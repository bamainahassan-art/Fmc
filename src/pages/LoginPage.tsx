import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, setPortalToken, error: authError } = useAuth();
  const [view, setView] = useState<'login' | 'forgot' | 'mfa'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaEmail, setMfaEmail] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaHint, setMfaHint] = useState('');

  // First-run admin claim state
  const [requiresClaim, setRequiresClaim] = useState(false);
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');

  // Forgot password state
  const [fpStaffCode, setFpStaffCode] = useState('');
  const [fpEmail, setFpEmail] = useState('');
  const [fpEmploymentDate, setFpEmploymentDate] = useState('');
  const [fpNewPassword, setFpNewPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/claim-status')
      .then((r) => r.json())
      .then((data) => {
        if (data?.requiresFirstRunClaim) {
          setRequiresClaim(true);
        }
      })
      .catch(() => {});
  }, []);

  const handleGoogleSignIn = async () => {
    setErrMsg(null);
    setMessage(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setErrMsg(err?.message || 'Google Sign-In failed.');
    }
  };

  const handlePortalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed.');

      if (data.mfaRequired) {
        setMfaEmail(data.email);
        setMfaHint(data.mfaChallengeHint || '');
        setView('mfa');
        return;
      }

      await setPortalToken(data.token);
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: mfaEmail, code: mfaCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'MFA verification failed.');
      await setPortalToken(data.token);
    } catch (err: any) {
      setErrMsg(err?.message || 'Invalid MFA code.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (claimPassword !== claimConfirm) {
      setErrMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/claim-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: claimPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Claim failed.');
      setRequiresClaim(false);
      setIdentifier('FMCBK/ADM/001');
      setMessage('Super Administrator portal password configured. You may now sign in with Staff ID FMCBK/ADM/001 or Google Sign-In.');
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to configure administrator password.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffCode: fpStaffCode,
          officialEmail: fpEmail,
          dateOfEmployment: fpEmploymentDate,
          newPassword: fpNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password reset failed.');
      setMessage(data.message);
      setView('login');
    } catch (err: any) {
      setErrMsg(err?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Institutional Panel */}
      <div className="relative lg:col-span-6 bg-[#0B2A4A] text-white flex flex-col justify-between p-8 lg:p-14 overflow-hidden">
        <img
          src="/src/assets/images/fmc_campus_hero_1796228661577.jpg"
          alt="Federal Medical Centre Birnin Kudu Campus"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#0B2A4A]/95 via-[#0B2A4A]/85 to-sky-950/90" />

        <div className="relative z-10 flex items-center gap-4">
          <img
            src="/src/assets/images/fmc_hospital_emblem_1796228660390.jpg"
            alt="FMC Birnin Kudu Emblem"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-xl bg-white p-1 object-contain shrink-0"
          />
          <div>
            <div className="text-xs font-semibold tracking-wider text-sky-300">
              JIGAWA STATE · NIGERIA
            </div>
            <div className="font-display text-lg font-bold text-white">
              FEDERAL MEDICAL CENTRE, BIRNIN KUDU
            </div>
          </div>
        </div>

        <div className="relative z-10 my-10 max-w-xl">
          <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-white">
            Staff Attendance &amp; Shift Management System
          </h1>
          <p className="mt-4 text-base text-sky-100 leading-relaxed">
            Centralized digital platform for clinical and administrative duty rosters, verified
            attendance check-in, automatic shift rotation, leave approvals, and departmental
            workforce reporting.
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/15 pt-6">
            <div>
              <div className="text-xs text-sky-300">Verification</div>
              <div className="text-sm font-semibold text-white mt-0.5">GPS Geofence &amp; QR</div>
            </div>
            <div>
              <div className="text-xs text-sky-300">Shift Engine</div>
              <div className="text-sm font-semibold text-white mt-0.5">24/7 Night Duty Ready</div>
            </div>
            <div>
              <div className="text-xs text-sky-300">Data Protection</div>
              <div className="text-sm font-semibold text-white mt-0.5">NDPA Compliant Audit</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-sky-200/80">
          Federal Ministry of Health · Federal Medical Centre, Birnin Kudu
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          {(errMsg || authError) && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {errMsg || authError}
            </div>
          )}
          {message && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {message}
            </div>
          )}

          {view === 'login' && (
            <>
              <div className="mb-6">
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Staff Portal Sign-In
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Access your duty roster, attendance terminal, and leave records.
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-[#0B2A4A] hover:bg-sky-900 text-white font-semibold text-sm rounded-lg transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Sign in with Institutional Google Account</span>
              </button>

              <div className="my-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-500">or sign in with Staff ID</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              {requiresClaim && (
                <form
                  onSubmit={handleClaimAdmin}
                  className="mb-6 p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0B2A4A]">
                    <KeyRound className="w-4 h-4" />
                    <span>First-Run Super Admin Setup (FMCBK/ADM/001)</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Set the initial portal password for the Chief Medical Director / Super Administrator account.
                  </p>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    placeholder="Choose admin password (min 8 chars)"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={claimConfirm}
                    onChange={(e) => setClaimConfirm(e.target.value)}
                    placeholder="Confirm admin password"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 px-4 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors"
                  >
                    Claim &amp; Activate Admin Credentials
                  </button>
                </form>
              )}

              <form onSubmit={handlePortalLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Staff ID or Official Email
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. FMCBK/ADM/001 or name@fmcbk.gov.ng"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Portal Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setErrMsg(null);
                        setMessage(null);
                        setView('forgot');
                      }}
                      className="text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-lg transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>{busy ? 'Signing in...' : 'Sign In with Staff Credentials'}</span>
                </button>
              </form>
            </>
          )}

          {view === 'mfa' && (
            <form onSubmit={handleMfaVerify} className="space-y-4">
              <button
                type="button"
                onClick={() => setView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign-In</span>
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Administrator Two-Factor Verification
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Enter the 6-digit verification code for {mfaEmail}.
                </p>
                {mfaHint && (
                  <p className="mt-2 p-2.5 rounded-lg bg-sky-50 text-xs text-sky-900 border border-sky-200">
                    {mfaHint}
                  </p>
                )}
              </div>
              <input
                type="text"
                required
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="6-digit OTP code"
                className="w-full px-3.5 py-2.5 text-center font-mono text-lg tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-[#0B2A4A] hover:bg-sky-900 text-white font-semibold text-sm rounded-lg transition-colors"
              >
                {busy ? 'Verifying...' : 'Verify & Open Dashboard'}
              </button>
            </form>
          )}

          {view === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setErrMsg(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign-In</span>
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Reset Portal Password
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Verify your Staff ID, official email, and employment date to set a new password.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Staff ID</label>
                <input
                  type="text"
                  required
                  value={fpStaffCode}
                  onChange={(e) => setFpStaffCode(e.target.value)}
                  placeholder="e.g. FMCBK/NUR/002"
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
                  value={fpEmail}
                  onChange={(e) => setFpEmail(e.target.value)}
                  placeholder="name@fmcbk.gov.ng"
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
                  value={fpEmploymentDate}
                  onChange={(e) => setFpEmploymentDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={fpNewPassword}
                  onChange={(e) => setFpNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-[#0B2A4A] hover:bg-sky-900 text-white font-semibold text-sm rounded-lg transition-colors"
              >
                {busy ? 'Resetting...' : 'Verify & Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

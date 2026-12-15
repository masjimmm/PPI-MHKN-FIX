import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import { MayapadaLogo } from '../MayapadaLogo';

type LoginMode = 'choose' | 'pin' | 'staff';

const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
    <path fill="none" d="M0 0h48v48H0z" />
  </svg>
);

export const PpiLoginScreen: React.FC = () => {
  const { authStatus, loginWithGoogle, loginWithPin, login } = usePpiStore();

  const [mode, setMode] = useState<LoginMode>('choose');
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [submittingPin, setSubmittingPin] = useState(false);
  const [submittingStaff, setSubmittingStaff] = useState(false);

  // PIN form state
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Staff RBAC login state (preserves multi-role staff accounts)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (mode === 'pin') {
      const id = window.setTimeout(() => pinInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [mode]);

  useEffect(() => {
    if (!lockedUntil || lockedUntil <= Date.now()) {
      setCountdownSec(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setCountdownSec(remaining);
      if (remaining === 0) {
        setLockedUntil(0);
        setErrorMsg('');
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [lockedUntil]);

  const switchMode = (next: LoginMode) => {
    setMode(next);
    setErrorMsg('');
    if (next !== 'pin') {
      setPin('');
      setShowPin(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setSubmittingGoogle(true);
    const res = await loginWithGoogle();
    setSubmittingGoogle(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Akses ditolak. Akun Google Anda belum terdaftar.');
    }
  };

  const handlePinChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 6);
    setPin(digitsOnly);
    if (errorMsg && countdownSec === 0) {
      setErrorMsg('');
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (countdownSec > 0) return;

    if (pin.length !== 6) {
      setErrorMsg('PIN harus terdiri dari tepat 6 digit angka.');
      return;
    }

    setErrorMsg('');
    setSubmittingPin(true);
    const res = await loginWithPin(pin);
    setSubmittingPin(false);

    if (!res.ok) {
      setPin('');
      if (res.lockedUntil && res.lockedUntil > Date.now()) {
        setLockedUntil(res.lockedUntil);
        setRemainingAttempts(0);
      } else if (typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
        setLockedUntil(Date.now() + res.retryAfterSeconds * 1000);
        setRemainingAttempts(0);
      } else if (typeof res.remainingAttempts === 'number') {
        setRemainingAttempts(res.remainingAttempts);
      }
      setErrorMsg(res.error || 'PIN yang Anda masukkan salah.');
      pinInputRef.current?.focus();
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmittingStaff(true);
    const res = await login(username.trim(), password, rememberMe);
    setSubmittingStaff(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Username atau password salah.');
    }
  };

  const isLocked = countdownSec > 0;
  const anyBusy = submittingGoogle || submittingPin || submittingStaff;

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      {/* Light-blue, white & turquoise medical glassmorphic atmosphere */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(140deg, #FFFFFF 0%, #EFF8FC 36%, #E3F5F8 68%, #DCF4F0 100%)',
          }}
        />
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-[#1687B8]/18 blur-[110px]" />
        <div className="absolute top-1/4 -right-28 w-[480px] h-[480px] rounded-full bg-[#159D98]/20 blur-[115px]" />
        <div className="absolute -bottom-36 left-1/3 w-[440px] h-[440px] rounded-full bg-[#36C99B]/18 blur-[110px]" />
      </div>

      {/* Centered Glassmorphic Login Stage */}
      <div className="relative z-10 w-full max-w-[460px]">
        <div className="glass-header p-7 sm:p-9">
          {/* Institutional Branding Header */}
          <div className="flex flex-col items-center text-center mb-7">
            <MayapadaLogo
              variant="full"
              customLogoUrl={authStatus.logoDataUrl}
              className="mb-5"
            />
            <h1 className="text-[22px] sm:text-2xl font-extrabold tracking-tight text-[#064B78] font-display text-balance">
              AUDIT SUPERVISI PPI
            </h1>
            <p className="text-[13px] sm:text-sm font-medium text-[#163B55]/85 mt-2 max-w-[36ch] leading-relaxed text-balance">
              Sistem Monitoring &amp; Evaluasi Kepatuhan Pencegahan dan Pengendalian Infeksi
            </p>
            <p className="text-xs font-semibold text-[#159D98] mt-1.5">
              {authStatus.hospitalName || 'Mayapada Hospital Kuningan'}
            </p>
          </div>

          {/* Shared Error Alert */}
          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-[16px] bg-[#F04452]/10 border border-[#F04452]/25 px-4 py-3 flex items-start gap-2.5 text-left"
            >
              <AlertCircle className="w-4 h-4 text-[#C81E2B] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#B91C28] leading-relaxed">{errorMsg}</p>
                {mode === 'pin' && remainingAttempts !== null && remainingAttempts > 0 && !isLocked && (
                  <p className="text-[11px] text-[#B91C28]/80 mt-0.5 tabular-nums">
                    Sisa percobaan sebelum jeda sementara: {remainingAttempts} kali.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Cooldown Lockout Notice */}
          {mode === 'pin' && isLocked && (
            <div
              role="status"
              className="mb-5 rounded-[16px] bg-[#F5A623]/12 border border-[#F5A623]/30 px-4 py-3 flex items-center gap-2.5"
            >
              <Clock className="w-4 h-4 text-[#B4690E] shrink-0" />
              <p className="text-xs font-semibold text-[#92510A] tabular-nums">
                Akses PIN ditahan sementara. Coba kembali dalam{' '}
                <span className="font-mono font-bold">{countdownSec} detik</span>.
              </p>
            </div>
          )}

          {/* MODE 1: PRIMARY LOGIN SELECTION */}
          {mode === 'choose' && (
            <div className="space-y-4">
              {/* Official Sign in with Google Button */}
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                disabled={anyBusy}
                className="w-full min-h-[48px] px-5 py-3 rounded-[16px] bg-white hover:bg-[#F8FCFE] active:scale-[0.99] border border-[#064B78]/15 shadow-[0_6px_20px_rgba(6,75,120,0.08)] hover:shadow-[0_10px_24px_rgba(6,75,120,0.13)] transition-all duration-150 flex items-center justify-center gap-3 text-sm font-bold text-[#163B55] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#159D98] focus-visible:ring-offset-2"
              >
                <GoogleLogoSvg className="w-5 h-5 shrink-0" />
                <span className="whitespace-nowrap">
                  {submittingGoogle ? 'Memverifikasi Akun Google...' : 'Sign in with Google'}
                </span>
              </button>

              {/* Divider */}
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#064B78]/12" />
                <span className="mx-3 text-xs font-medium text-[#78909C]">atau</span>
                <div className="flex-grow border-t border-[#064B78]/12" />
              </div>

              {/* Login dengan PIN Button */}
              <button
                type="button"
                onClick={() => switchMode('pin')}
                disabled={anyBusy}
                className="glass-btn-primary w-full min-h-[48px] py-3 px-5 rounded-[16px] text-sm font-bold cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#159D98] focus-visible:ring-offset-2"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Login dengan PIN</span>
              </button>

              {/* Access Scope Footnote + Staff RBAC Access Link */}
              <div className="pt-2 text-center space-y-2.5">
                <p className="text-[11.5px] text-[#78909C] leading-relaxed">
                  Akses terbatas untuk akun Google terdaftar &amp; PIN resmi Komite PPI.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('staff')}
                  className="text-xs font-semibold text-[#1687B8] hover:text-[#064B78] underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  Masuk dengan akun staff (Username &amp; Password)
                </button>
              </div>
            </div>
          )}

          {/* MODE 2: 6-DIGIT PIN LOGIN */}
          {mode === 'pin' && (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div className="text-center">
                <h2 className="text-sm font-bold text-[#064B78] font-display">Login dengan PIN</h2>
                <p className="text-xs text-[#78909C] mt-1">
                  Masukkan 6 digit angka PIN akses Dashboard Audit Supervisi PPI.
                </p>
              </div>

              <div>
                <label
                  htmlFor="ppi-pin-input"
                  className="block text-xs font-semibold text-[#163B55] mb-1.5"
                >
                  PIN Akses (6 Digit)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#78909C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={pinInputRef}
                    id="ppi-pin-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    required
                    disabled={isLocked || submittingPin}
                    value={pin}
                    onChange={(e) => handlePinChange(e.target.value)}
                    placeholder="••••••"
                    aria-label="Masukkan 6 digit PIN akses"
                    className="glass-input w-full min-h-[48px] pl-10 pr-12 py-3 text-center text-lg font-mono font-bold tracking-[0.55em] tabular-nums placeholder:tracking-[0.45em] placeholder:text-[#78909C]/60 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    disabled={isLocked}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[#78909C] hover:text-[#064B78] hover:bg-[#064B78]/6 transition-colors cursor-pointer"
                    aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                    title={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Clean 6-digit fill indicator */}
                <div className="mt-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2" aria-hidden="true">
                    {Array.from({ length: 6 }).map((_, idx) => {
                      const filled = idx < pin.length;
                      return (
                        <span
                          key={idx}
                          className={`h-2 w-6 rounded-full transition-colors duration-150 ${
                            filled ? 'bg-[#159D98]' : 'bg-[#064B78]/12'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-[#78909C] tabular-nums">
                    {pin.length}/6 digit
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingPin || isLocked || pin.length !== 6}
                className="glass-btn-primary w-full min-h-[48px] py-3 px-5 rounded-[16px] text-sm font-bold cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
              >
                <span>
                  {submittingPin
                    ? 'Memverifikasi PIN...'
                    : isLocked
                    ? `Tunggu ${countdownSec} detik`
                    : 'Masuk ke Dashboard'}
                </span>
                {!submittingPin && !isLocked && <ArrowRight className="w-4 h-4 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={() => switchMode('choose')}
                disabled={submittingPin}
                className="glass-btn w-full min-h-[44px] py-2.5 px-4 rounded-[14px] text-xs font-semibold text-[#163B55] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali ke pilihan login</span>
              </button>
            </form>
          )}

          {/* MODE 3: STAFF RBAC LOGIN (Username & Password) */}
          {mode === 'staff' && (
            <form onSubmit={handleStaffSubmit} className="space-y-4">
              <div className="text-center">
                <h2 className="text-sm font-bold text-[#064B78] font-display">Login Akun Staff PPI</h2>
                <p className="text-xs text-[#78909C] mt-1">
                  Untuk akun Super Admin, Admin / IPCN, Auditor, atau Viewer terdaftar.
                </p>
              </div>

              <div>
                <label
                  htmlFor="ppi-staff-username"
                  className="block text-xs font-semibold text-[#163B55] mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#78909C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ppi-staff-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    className="glass-input w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ppi-staff-password"
                  className="block text-xs font-semibold text-[#163B55] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#78909C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ppi-staff-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="glass-input w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#78909C] hover:text-[#064B78] cursor-pointer"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#163B55] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-[#064B78]/25 accent-[#159D98]"
                  />
                  <span>Ingat sesi login</span>
                </label>
                <span className="text-[11px] font-medium text-[#78909C]">Super Admin · IPCN · Auditor · Viewer</span>
              </div>

              <button
                type="submit"
                disabled={submittingStaff}
                className="glass-btn-primary w-full min-h-[46px] py-3 px-5 rounded-[16px] text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                <span>{submittingStaff ? 'Memverifikasi...' : 'Masuk ke Dashboard'}</span>
                {!submittingStaff && <ArrowRight className="w-4 h-4 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={() => switchMode('choose')}
                disabled={submittingStaff}
                className="glass-btn w-full min-h-[44px] py-2.5 px-4 rounded-[14px] text-xs font-semibold text-[#163B55] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali ke pilihan login</span>
              </button>
            </form>
          )}

          {/* Institutional Footer */}
          <div className="mt-7 pt-4 border-t border-[#064B78]/10 flex items-center justify-between gap-2 text-[11px] text-[#78909C]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#163B55]/75">
              <ShieldCheck className="w-3.5 h-3.5 text-[#159D98] shrink-0" />
              Sesi Terlindungi Server
            </span>
            <span>© {new Date().getFullYear()} Komite PPI</span>
          </div>
        </div>
      </div>
    </div>
  );
};

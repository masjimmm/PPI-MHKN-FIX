import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appendLog,
  createDefaultDocumentPortalAccess,
  generateAuditNumber,
  getAllowedGoogleEmails,
  getSessionRecord,
  hashPassword,
  isSessionIdRevoked,
  isSessionTokenRevoked,
  loadDatabase,
  revokeSessionId,
  revokeSessionsByUserId,
  revokeSessionToken,
  sanitizeUser,
  saveDatabase,
  saveSessionRecord,
  verifyAccessPin,
  verifyPassword,
  type PersistedDatabase,
  type StoredUser,
} from './store.ts';
import {
  isAdminRole,
  mapUserRoleToSessionRole,
  normalizeAnswer,
  type ActiveSessionRecord,
  type AuditDetailItem,
  type AuditFindingEntry,
  type AuditRecord,
  type AuditShift,
  type AuditStatus,
  type DigitalSignatureRecord,
  type DocumentActionType,
  type DocumentCategory,
  type DocumentLogRecord,
  type DocumentValidationStatus,
  type FollowUpStatus,
  type MasterCategory,
  type MasterChecklistItem,
  type MasterUnit,
  type SavedDocumentFormat,
  type SavedDocumentRecord,
  type UserRole,
} from '../src/types/ppi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const IS_VERCEL = Boolean(process.env.VERCEL);

const SESSION_COOKIE_NAME = 'mhk_ppi_session';
const SETTINGS_COOKIE_NAME = 'mhk_ppi_cfg';
const SESSION_TTL_STANDARD_MS = 1000 * 60 * 60 * 12; // 12 hours
const SESSION_TTL_REMEMBER_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const SETTINGS_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year

// Load Firebase web config for server-side Google ID token verification (public client config)
interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
  appId?: string;
}

function loadFirebaseClientConfig(): FirebaseClientConfig {
  const candidates = [
    path.resolve(PROJECT_ROOT, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, 'utf-8')) as FirebaseClientConfig;
      }
    } catch {
      // try next
    }
  }
  return {};
}

const firebaseClientConfig = loadFirebaseClientConfig();
const RUNTIME_RANDOM_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSigningSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  if (IS_VERCEL) {
    // Deterministic across serverless instances of the same Vercel project/deployment
    const seed =
      process.env.VERCEL_PROJECT_ID ||
      process.env.VERCEL_GIT_REPO_ID ||
      firebaseClientConfig.appId ||
      'mhk-ppi-vercel-runtime';
    const scope = process.env.VERCEL_ENV || 'production';
    return crypto.createHmac('sha256', seed).update(`mhk-ppi-session:${scope}`).digest('hex');
  }
  return RUNTIME_RANDOM_SECRET;
}

interface SignedSessionPayload {
  jti: string;
  uid: string;
  u: string;
  fn: string;
  r: UserRole;
  un: string;
  em: string;
  ap?: 'google' | 'pin' | 'password';
  av?: string;
  iat: number;
  exp: number;
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure || IS_VERCEL) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https');
}

function setSessionCookie(req: Request, res: Response, token: string, ttlMs: number): void {
  const maxAgeSec = Math.max(60, Math.floor(ttlMs / 1000));
  const attrs = isSecureRequest(req)
    ? `Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`;
  res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = isSecureRequest(req)
    ? 'Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax';
  res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attrs}`);
}

interface SignedSettingsCookiePayload {
  hn?: string;
  ha?: string;
  an?: string;
  apl?: string;
  ct?: number;
  gas?: string;
  sn?: string;
  su?: string;
  as?: boolean;
  lsa?: string;
  lss?: 'idle' | 'syncing' | 'success' | 'error';
  lsm?: string;
  ua: number;
}

function setSettingsCookie(req: Request, res: Response, settings: PersistedDatabase['settings']): void {
  const payload: SignedSettingsCookiePayload = {
    hn: (settings.hospitalName || '').slice(0, 140),
    ha: (settings.hospitalAddress || '').slice(0, 240),
    an: (settings.appName || '').slice(0, 120),
    apl: (settings.auditPeriodLabel || '').slice(0, 80),
    ct: settings.complianceTarget,
    gas: (settings.gasWebAppUrl || '').slice(0, 1200),
    sn: (settings.spreadsheetName || '').slice(0, 120),
    su: (settings.spreadsheetUrl || '').slice(0, 1200),
    as: Boolean(settings.autoSyncGas),
    lsa: settings.lastGasSyncAt || undefined,
    lss: settings.lastGasSyncStatus || 'idle',
    lsm: (settings.lastGasSyncMessage || '').slice(0, 180) || undefined,
    ua: settings.updatedAt || Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(`cfg:${encoded}`)
    .digest('base64url');
  const value = `v1.${encoded}.${sig}`;
  if (value.length > 3800) return;
  const attrs = isSecureRequest(req)
    ? `Path=/; Max-Age=${SETTINGS_COOKIE_MAX_AGE_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `Path=/; Max-Age=${SETTINGS_COOKIE_MAX_AGE_SEC}; HttpOnly; SameSite=Lax`;
  res.append('Set-Cookie', `${SETTINGS_COOKIE_NAME}=${encodeURIComponent(value)}; ${attrs}`);
}

function rehydrateSettingsFromCookie(req: Request, db: PersistedDatabase): void {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SETTINGS_COOKIE_NAME];
  if (!raw) return;
  const parts = raw.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(`cfg:${encoded}`)
    .digest('base64url');
  try {
    const a = Buffer.from(sig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return;
  } catch {
    return;
  }

  let parsed: SignedSettingsCookiePayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SignedSettingsCookiePayload;
  } catch {
    return;
  }

  const cookieUpdatedAt = typeof parsed.ua === 'number' && Number.isFinite(parsed.ua) ? parsed.ua : 0;
  const dbUpdatedAt = typeof db.settings.updatedAt === 'number' && Number.isFinite(db.settings.updatedAt) ? db.settings.updatedAt : 0;
  if (cookieUpdatedAt <= dbUpdatedAt) return;

  db.settings = {
    ...db.settings,
    hospitalName: parsed.hn || db.settings.hospitalName,
    hospitalAddress: parsed.ha ?? db.settings.hospitalAddress,
    appName: parsed.an || db.settings.appName,
    auditPeriodLabel: parsed.apl ?? db.settings.auditPeriodLabel,
    complianceTarget:
      typeof parsed.ct === 'number' && Number.isFinite(parsed.ct) ? parsed.ct : db.settings.complianceTarget,
    gasWebAppUrl: parsed.gas !== undefined ? parsed.gas : db.settings.gasWebAppUrl,
    spreadsheetName: parsed.sn !== undefined ? parsed.sn : db.settings.spreadsheetName,
    spreadsheetUrl: parsed.su !== undefined ? parsed.su : db.settings.spreadsheetUrl,
    autoSyncGas: parsed.as !== undefined ? Boolean(parsed.as) : db.settings.autoSyncGas,
    lastGasSyncAt: parsed.lsa ?? db.settings.lastGasSyncAt,
    lastGasSyncStatus: parsed.lss ?? db.settings.lastGasSyncStatus,
    lastGasSyncMessage: parsed.lsm ?? db.settings.lastGasSyncMessage,
    updatedAt: cookieUpdatedAt,
  };
  saveDatabase(db);
}

function parseUserAgentDevice(userAgent?: string): { deviceOs: string; browser: string } {
  const ua = String(userAgent || '');
  let deviceOs = 'Desktop - OS';
  if (/iPad/i.test(ua)) deviceOs = 'iPad - iPadOS';
  else if (/iPhone/i.test(ua)) deviceOs = 'iPhone - iOS';
  else if (/Android/i.test(ua)) deviceOs = /Mobile/i.test(ua) ? 'Android Phone - Android' : 'Android Tablet - Android';
  else if (/Windows/i.test(ua)) deviceOs = 'Windows PC - Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) deviceOs = 'MacBook - macOS';
  else if (/Linux/i.test(ua)) deviceOs = 'Linux PC - Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return { deviceOs, browser };
}

function isEmailBlocked(db: PersistedDatabase, email?: string): boolean {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return false;
  return Array.isArray(db.blockedEmails) && db.blockedEmails.includes(normalized);
}

function registerActiveSession(
  db: PersistedDatabase,
  sessionId: string,
  user: StoredUser,
  req: Request,
  currentPage = 'Dashboard'
): ActiveSessionRecord {
  const now = new Date().toISOString();
  const parsed = parseUserAgentDevice(String(req.headers['user-agent'] || ''));
  const existingIdx = db.activeSessions.findIndex((s) => s.session_id === sessionId);
  const record: ActiveSessionRecord = {
    session_id: sessionId,
    user_id: user.id,
    user_name: user.fullName || user.username,
    user_email: user.email || `${user.username}@mayapadahospital.com`,
    role: mapUserRoleToSessionRole(user.role),
    unit_name: user.unit || 'Komite PPI',
    status: 'Online',
    device_os: parsed.deviceOs,
    browser: parsed.browser,
    current_page: currentPage,
    last_active_at: now,
    created_at: existingIdx >= 0 ? db.activeSessions[existingIdx].created_at || now : now,
  };
  if (existingIdx >= 0) {
    db.activeSessions[existingIdx] = record;
  } else {
    db.activeSessions.unshift(record);
  }
  if (db.activeSessions.length > 120) {
    db.activeSessions = db.activeSessions.slice(0, 120);
  }
  return record;
}

function refreshSessionStatuses(db: PersistedDatabase): ActiveSessionRecord[] {
  const now = Date.now();
  const STALE_MS = 90 * 1000; // 90 seconds without heartbeat -> Tidak Aktif
  return (db.activeSessions || []).map((sess) => {
    if (sess.status === 'Blocked') return sess;
    if (isSessionIdRevoked(sess.session_id)) {
      return { ...sess, status: 'Tidak Aktif' as const };
    }
    const lastMs = Date.parse(sess.last_active_at || '');
    if (sess.status === 'Online' && (!Number.isFinite(lastMs) || now - lastMs > STALE_MS)) {
      return { ...sess, status: 'Tidak Aktif' as const };
    }
    return sess;
  });
}

function createSessionToken(
  user: StoredUser,
  authMethod: 'google' | 'pin' | 'password',
  rememberMe = false
): { token: string; ttlMs: number; sessionId: string } {
  const ttlMs = rememberMe ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_STANDARD_MS;
  const now = Date.now();
  const expiresAt = now + ttlMs;
  const sessionId = crypto.randomBytes(16).toString('hex');
  const payload: SignedSessionPayload = {
    jti: sessionId,
    uid: user.id,
    u: user.username,
    fn: user.fullName,
    r: user.role,
    un: user.unit,
    em: user.email,
    ap: authMethod,
    av: user.avatarUrl || '',
    iat: now,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encoded)
    .digest('base64url');
  const token = `v1.${encoded}.${sig}`;
  saveSessionRecord(token, user.id, authMethod, expiresAt);
  return { token, ttlMs, sessionId };
}

const ADMIN_ROLES: UserRole[] = ['super_admin', 'admin'];
const AUDITOR_AND_UP: UserRole[] = ['super_admin', 'admin', 'auditor'];
const VALID_ROLES: UserRole[] = ['super_admin', 'admin', 'auditor', 'viewer'];

const VALID_DOC_CATEGORIES: DocumentCategory[] = [
  'Pedoman & Kebijakan PPI',
  'SPO / SOP',
  'Laporan Audit Supervisi',
  'Surveilans HAIs',
  'ICRA',
  'Bundle PPI',
  'Evaluasi & RTL',
];

const VALID_DOC_ACTIONS: DocumentActionType[] = [
  'Unggah Dokumen',
  'Unduh File',
  'Ekspor PDF',
  'Ekspor Excel',
  'Validasi Komite',
  'Revisi SPO',
];

const VALID_DOC_FORMATS: SavedDocumentFormat[] = ['PDF', 'DOCX', 'XLSX'];
const VALID_DOC_STATUSES: DocumentValidationStatus[] = ['Disetujui', 'Menunggu', 'Revisi'];

function verifySessionToken(token: string): { user: StoredUser; sessionId: string } | null {
  if (!token || token.length < 24) return null;
  if (isSessionTokenRevoked(token)) return null;

  const parts = token.split('.');
  if (parts.length === 3 && parts[0] === 'v1') {
    const [, encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(encoded)
      .digest('base64url');
    try {
      const a = Buffer.from(sig, 'utf-8');
      const b = Buffer.from(expectedSig, 'utf-8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return null;
      }
    } catch {
      return null;
    }

    let payload: SignedSessionPayload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SignedSessionPayload;
    } catch {
      return null;
    }

    if (!payload?.uid || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    if (!VALID_ROLES.includes(payload.r)) {
      return null;
    }
    if (payload.jti && isSessionIdRevoked(payload.jti)) {
      return null;
    }

    // On stateful non-Vercel servers, also require session record presence so revocations/restarts are enforced
    if (!IS_VERCEL) {
      const rec = getSessionRecord(token);
      if (!rec) return null;
    }

    // Extra defense-in-depth: re-verify Google whitelist on Google sessions
    if (payload.ap === 'google') {
      const allowed = getAllowedGoogleEmails();
      if (!payload.em || !allowed.has(payload.em.trim().toLowerCase())) {
        return null;
      }
    }

    const db = loadDatabase();
    if (isEmailBlocked(db, payload.em)) {
      return null;
    }
    const trackedSession = payload.jti
      ? db.activeSessions.find((s) => s.session_id === payload.jti)
      : undefined;
    if (trackedSession && trackedSession.status === 'Blocked') {
      return null;
    }

    const existing = db.users.find((u) => u.id === payload.uid);
    if (existing) {
      if (!existing.active || isEmailBlocked(db, existing.email)) return null;
      return { user: existing, sessionId: payload.jti || '' };
    }

    // Cold Vercel serverless container: rehydrate verified user from server-signed token claims
    if (IS_VERCEL) {
      const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
      const hydrated: StoredUser = {
        id: payload.uid,
        username: payload.u || 'ppi.user',
        fullName: payload.fn || 'Pengguna PPI',
        role: payload.r,
        unit: payload.un || 'Komite PPI',
        email: payload.em || '',
        active: true,
        createdAt: new Date(payload.iat || Date.now()).toISOString(),
        lastLoginAt: new Date().toISOString(),
        authProvider: payload.ap,
        avatarUrl: payload.av || undefined,
        passwordHash: hash,
        passwordSalt: salt,
      };
      db.users.push(hydrated);
      saveDatabase(db);
      return { user: hydrated, sessionId: payload.jti || '' };
    }

    return null;
  }

  // Fallback for legacy opaque tokens stored in local session store
  const session = getSessionRecord(token);
  if (!session) return null;
  const db = loadDatabase();
  const user = db.users.find((u) => u.id === session.userId && u.active);
  if (!user || isEmailBlocked(db, user.email)) return null;
  return { user, sessionId: session.tokenHash.slice(0, 24) };
}

function extractRequestToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieTok = cookies[SESSION_COOKIE_NAME] || '';
  if (cookieTok) return { token: cookieTok, viaCookie: true };
  return { token: '', viaCookie: false };
}

function isSameOriginMutationAllowed(req: Request): boolean {
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

interface RateLimitEntry {
  failures: number;
  lockCount: number;
  lockedUntil: number;
  lastAttemptAt: number;
}

const loginRateLimits = new Map<string, RateLimitEntry>();
const PIN_MAX_FAILURES = 3;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

function getRateLimitKey(req: Request, scope: 'pin' | 'password'): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  const ip = forwarded || req.ip || req.socket?.remoteAddress || 'unknown';
  return `${scope}:${ip}`;
}

function checkRateLimit(key: string): { locked: boolean; retryAfterSeconds: number; lockedUntil: number } {
  const now = Date.now();
  const entry = loginRateLimits.get(key);
  if (!entry) return { locked: false, retryAfterSeconds: 0, lockedUntil: 0 };
  if (entry.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
      lockedUntil: entry.lockedUntil,
    };
  }
  if (now - entry.lastAttemptAt > RATE_LIMIT_WINDOW_MS) {
    loginRateLimits.delete(key);
  }
  return { locked: false, retryAfterSeconds: 0, lockedUntil: 0 };
}

function recordFailedLoginAttempt(key: string, maxFailures = PIN_MAX_FAILURES): {
  locked: boolean;
  retryAfterSeconds: number;
  lockedUntil: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const prev = loginRateLimits.get(key);
  const entry: RateLimitEntry =
    prev && now - prev.lastAttemptAt <= RATE_LIMIT_WINDOW_MS
      ? prev
      : { failures: 0, lockCount: 0, lockedUntil: 0, lastAttemptAt: now };

  entry.failures += 1;
  entry.lastAttemptAt = now;

  if (entry.failures >= maxFailures) {
    entry.lockCount += 1;
    entry.failures = 0;
    const lockoutSeconds = entry.lockCount === 1 ? 30 : entry.lockCount === 2 ? 60 : 120;
    entry.lockedUntil = now + lockoutSeconds * 1000;
    loginRateLimits.set(key, entry);
    return {
      locked: true,
      retryAfterSeconds: lockoutSeconds,
      lockedUntil: entry.lockedUntil,
      remainingAttempts: 0,
    };
  }

  loginRateLimits.set(key, entry);
  return {
    locked: false,
    retryAfterSeconds: 0,
    lockedUntil: 0,
    remainingAttempts: Math.max(0, maxFailures - entry.failures),
  };
}

function clearRateLimit(key: string): void {
  loginRateLimits.delete(key);
}

interface VerifiedGoogleProfile {
  email: string;
  name: string;
  picture: string;
}

async function verifyGoogleTokensServerSide(
  accessToken: string,
  idToken: string
): Promise<{ ok: true; profile: VerifiedGoogleProfile } | { ok: false; error: string }> {
  let accessProfile: VerifiedGoogleProfile | null = null;
  let idProfile: VerifiedGoogleProfile | null = null;

  if (accessToken) {
    try {
      const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (resp.ok) {
        const info = (await resp.json()) as {
          email?: string;
          email_verified?: boolean;
          name?: string;
          picture?: string;
        };
        if (info.email && info.email_verified === true) {
          accessProfile = {
            email: info.email.trim().toLowerCase(),
            name: (info.name || info.email.split('@')[0] || 'Pengguna Google').trim(),
            picture: typeof info.picture === 'string' && info.picture.startsWith('https://') ? info.picture : '',
          };
        }
      }
    } catch {
      // Fall through to idToken check if available
    }
  }

  if (idToken && firebaseClientConfig.apiKey) {
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseClientConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (resp.ok) {
        const payload = (await resp.json()) as {
          users?: Array<{
            email?: string;
            emailVerified?: boolean;
            displayName?: string;
            photoUrl?: string;
            providerUserInfo?: Array<{ providerId?: string }>;
          }>;
        };
        const account = payload.users?.[0];
        const hasGoogleProvider = Array.isArray(account?.providerUserInfo)
          ? account!.providerUserInfo.some((p) => p.providerId === 'google.com')
          : false;
        if (account?.email && account.emailVerified === true && hasGoogleProvider) {
          idProfile = {
            email: account.email.trim().toLowerCase(),
            name: (account.displayName || account.email.split('@')[0] || 'Pengguna Google').trim(),
            picture:
              typeof account.photoUrl === 'string' && account.photoUrl.startsWith('https://')
                ? account.photoUrl
                : '',
          };
        }
      }
    } catch {
      // Ignore network failure if accessToken succeeded
    }
  }

  if (accessProfile && idProfile && accessProfile.email !== idProfile.email) {
    return { ok: false, error: 'Token Google tidak konsisten. Silakan login ulang.' };
  }

  const verified = accessProfile || idProfile;
  if (!verified) {
    return {
      ok: false,
      error: 'Verifikasi token Google gagal atau email belum terverifikasi. Silakan login kembali.',
    };
  }

  return { ok: true, profile: verified };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
  authSessionId?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Sesi tidak ditemukan. Silakan login kembali.' });
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    if (!isSameOriginMutationAllowed(req)) {
      return res.status(403).json({ ok: false, error: 'Permintaan lintas origin tidak diizinkan.' });
    }
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    return res.status(401).json({ ok: false, error: 'Sesi telah berakhir atau dihentikan oleh administrator. Silakan login ulang.' });
  }
  req.authUser = verified.user;
  req.authToken = token;
  req.authSessionId = verified.sessionId;
  next();
}

function requireRole(roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      return res.status(403).json({
        ok: false,
        error: 'Akses ditolak. Peran akun Anda tidak memiliki kewenangan untuk tindakan ini.',
      });
    }
    next();
  };
}

const ALLOWED_GAS_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

function normalizeSafeHttpUrl(rawUrl: string, maxLen = 2000): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = rawUrl.trim().replace(/^["']+|["']+$/g, '').trim().slice(0, maxLen);
  if (!cleaned) {
    return { ok: true, value: '' };
  }
  if (/^(javascript|data|vbscript|file):/i.test(cleaned)) {
    return { ok: false, error: 'Protokol tautan tidak diizinkan. Gunakan tautan https:// atau http://.' };
  }
  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Tautan wajib menggunakan protokol https:// atau http://.' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { ok: false, error: 'Format tautan tidak valid. Contoh: https://docs.google.com/spreadsheets/d/...' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Format tautan tidak valid. Pastikan URL lengkap dan benar.' };
  }
}

function validateAppsScriptUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  const normalized = normalizeSafeHttpUrl(rawUrl, 2000);
  if (!normalized.ok || !normalized.value) {
    return { ok: false, error: 'Format URL Google Apps Script tidak valid.' };
  }
  try {
    const parsed = new URL(normalized.value);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'URL Google Apps Script wajib menggunakan protokol HTTPS.' };
    }
    if (!ALLOWED_GAS_HOSTS.has(parsed.hostname)) {
      return {
        ok: false,
        error: 'Sinkronisasi otomatis memerlukan URL resmi Google Apps Script (https://script.google.com/macros/s/.../exec).',
      };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Format URL Google Apps Script tidak valid.' };
  }
}

function validateSpreadsheetUrl(rawUrl: string): string {
  const normalized = normalizeSafeHttpUrl(rawUrl, 2000);
  return normalized.ok ? normalized.value : '';
}

function validateImageDataUrl(value: unknown, maxBytes = 4 * 1024 * 1024): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  const allowedPrefixes = ['data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,'];
  if (!allowedPrefixes.some((p) => trimmed.startsWith(p))) {
    return '';
  }
  if (trimmed.length > maxBytes) {
    return '';
  }
  return trimmed;
}

function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeStringList(value: unknown, maxItems = 10, maxItemLen = 1000): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeFindingEntries(
  raw: unknown,
  categories: MasterCategory[],
  fallbackCategory: { id: string; name: string }
): AuditFindingEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: AuditFindingEntry[] = [];
  for (let i = 0; i < Math.min(raw.length, 10); i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const findings = sanitizeStringList(obj.findings, 10, 1000);
    const recommendations = sanitizeStringList(obj.recommendations, 10, 1000);
    const repairNotes = sanitizeStringList(obj.repairNotes, 10, 1000);
    const photoDataUrl = validateImageDataUrl(obj.photoDataUrl, 3 * 1024 * 1024) || undefined;
    const photoCaption = sanitizeText(obj.photoCaption, 200) || undefined;
    const repairPhotoDataUrl = validateImageDataUrl(obj.repairPhotoDataUrl, 3 * 1024 * 1024) || undefined;
    const repairPhotoCaption = sanitizeText(obj.repairPhotoCaption, 200) || undefined;

    const hasContent =
      findings.length > 0 ||
      recommendations.length > 0 ||
      repairNotes.length > 0 ||
      Boolean(photoDataUrl) ||
      Boolean(repairPhotoDataUrl);
    if (!hasContent) continue;

    const requestedCatId = sanitizeText(obj.categoryId, 64);
    const matchedCat = categories.find((c) => c.id === requestedCatId);
    const categoryId = matchedCat?.id || requestedCatId || fallbackCategory.id;
    const categoryName =
      matchedCat?.name || sanitizeText(obj.categoryName, 120) || fallbackCategory.name;

    result.push({
      id: sanitizeText(obj.id, 80) || `ENTRY-${i + 1}`,
      categoryId,
      categoryName,
      findings,
      recommendations,
      photoDataUrl,
      photoCaption,
      repairNotes,
      repairPhotoDataUrl,
      repairPhotoCaption,
    });
  }
  return result;
}

function formatNumberedList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  return items.map((item, idx) => `${idx + 1}. ${item}`).join('\n');
}

function computeComplianceMetrics(
  details: AuditDetailItem[],
  findingsSummary: string,
  findingsList?: string[],
  repairNotesList?: string[]
) {
  const totalCompliant = details.filter((d) => d.answer === 'Patuh').length;
  const totalNonCompliant = details.filter((d) => d.answer === 'Tidak Patuh').length;
  const totalNeedsImprovement = details.filter((d) => d.answer === 'Perlu Perbaikan').length;

  if (details.length > 0) {
    const totalApplicable = totalCompliant + totalNonCompliant + totalNeedsImprovement;
    const complianceRate =
      totalApplicable > 0 ? Math.round((totalCompliant / totalApplicable) * 1000) / 10 : 0;
    return {
      totalCompliant,
      totalFindings: totalNonCompliant,
      totalNeedsImprovement,
      totalApplicable,
      complianceRate,
    };
  }

  const filledFindings = (findingsList || []).filter((f) => f.trim().length > 0);
  const filledRepairs = (repairNotesList || []).filter((r) => r.trim().length > 0);
  const findingsCount = filledFindings.length > 0 ? filledFindings.length : findingsSummary ? 1 : 0;
  if (findingsCount === 0) {
    return {
      totalCompliant: 1,
      totalFindings: 0,
      totalNeedsImprovement: 0,
      totalApplicable: 1,
      complianceRate: 100,
    };
  }
  const resolvedCount = Math.min(filledRepairs.length, findingsCount);
  const openFindings = Math.max(0, findingsCount - resolvedCount);
  const complianceRate = Math.round((resolvedCount / findingsCount) * 1000) / 10;
  return {
    totalCompliant: resolvedCount,
    totalFindings: openFindings,
    totalNeedsImprovement: resolvedCount > 0 && openFindings > 0 ? openFindings : 0,
    totalApplicable: findingsCount,
    complianceRate,
  };
}

function buildPublicState(db: PersistedDatabase, requester: StoredUser) {
  const isAdmin = isAdminRole(requester.role);
  return {
    users: isAdmin
      ? db.users.map(sanitizeUser)
      : db.users.map((u) => ({
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          role: u.role,
          unit: u.unit,
          email: '',
          active: u.active,
          createdAt: u.createdAt,
        })),
    units: db.units,
    categories: db.categories,
    checklists: db.checklists,
    audits: db.audits,
    logs: isAdmin ? db.logs : db.logs.filter((l) => l.userId === requester.id).slice(0, 60),
    settings: db.settings,
    activeSessions: isAdmin ? refreshSessionStatuses(db) : [],
    documentLogs: isAdmin
      ? db.documentLogs
      : db.documentLogs.filter(
          (l) => l.user_email.toLowerCase() === (requester.email || '').toLowerCase()
        ),
    savedDocuments: db.savedDocuments,
  };
}

function buildGasPayload(db: PersistedDatabase) {
  const dataAuditRows = db.audits.map((a) => ({
    id: a.id,
    auditNumber: a.auditNumber,
    auditDate: a.auditDate,
    auditTime: a.auditTime || '',
    shift: a.shift || '',
    auditorId: a.auditorId,
    auditorName: a.auditorName,
    unitId: a.unitId,
    unitName: a.unitName,
    auditedStaffName: a.auditedStaffName,
    categoryId: a.categoryId,
    categoryName: a.categoryName,
    status: a.status,
    notes: a.notes || '',
    findingsSummary: a.findingsSummary,
    recommendation: a.recommendation,
    photoDataUrl: a.photoDataUrl || '',
    photoCaption: a.photoCaption || '',
    repairNotes: a.repairNotes || '',
    repairPhotoDataUrl: a.repairPhotoDataUrl || '',
    repairPhotoCaption: a.repairPhotoCaption || '',
    totalApplicable: a.totalApplicable,
    totalCompliant: a.totalCompliant,
    totalFindings: a.totalFindings,
    totalNeedsImprovement: a.totalNeedsImprovement,
    complianceRate: a.complianceRate,
    followUpStatus: a.followUpStatus,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }));

  const detailAuditRows = db.audits.flatMap((a) => a.details);
  const signatureRows = db.audits.flatMap((a) => {
    const rows: DigitalSignatureRecord[] = [];
    if (a.signatures.auditor) rows.push(a.signatures.auditor);
    if (a.signatures.unitPic) rows.push(a.signatures.unitPic);
    return rows;
  });
  const followUpRows = db.audits.flatMap((a) => (a.followUp ? [a.followUp] : []));

  return {
    users: db.users.map(sanitizeUser),
    units: db.units,
    categories: db.categories,
    checklists: db.checklists,
    audits: dataAuditRows,
    details: detailAuditRows,
    signatures: signatureRows,
    followUps: followUpRows,
    logs: db.logs.slice(0, 250),
    activeSessions: refreshSessionStatuses(db).slice(0, 120),
    documentLogs: (db.documentLogs || []).slice(0, 500),
    savedDocuments: (db.savedDocuments || []).slice(0, 500),
    settings: {
      hospitalName: db.settings.hospitalName,
      hospitalAddress: db.settings.hospitalAddress,
      appName: db.settings.appName,
      auditPeriodLabel: db.settings.auditPeriodLabel,
      auditPeriodStart: db.settings.auditPeriodStart,
      auditPeriodEnd: db.settings.auditPeriodEnd,
      complianceTarget: db.settings.complianceTarget,
      spreadsheetName: db.settings.spreadsheetName || '',
    },
  };
}

async function syncToGas(
  urlStr: string,
  action: 'test' | 'init' | 'push' | 'pull' | 'pull_all',
  actor: StoredUser,
  db: PersistedDatabase
) {
  const validated = validateAppsScriptUrl(urlStr);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const syncSecret = (process.env.GAS_SYNC_SECRET ?? '').trim();

  try {
    let upstream: globalThis.Response;
    if (action === 'pull_all') {
      const targetUrl = new URL(validated.url.toString());
      targetUrl.searchParams.set('action', 'pull_all');
      if (syncSecret) {
        targetUrl.searchParams.set('secret', syncSecret);
      }
      upstream = await fetch(targetUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
      });
    } else {
      const payload = {
        action,
        secret: syncSecret || undefined,
        actor: {
          id: actor.id,
          username: actor.username,
          fullName: actor.fullName,
          role: actor.role,
        },
        data: action === 'push' ? buildGasPayload(db) : undefined,
      };
      upstream = await fetch(validated.url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
      });
    }
    const text = await upstream.text();
    try {
      const parsed = JSON.parse(text);
      return parsed;
    } catch {
      return {
        ok: false,
        error:
          'Respon Google Apps Script bukan JSON valid. Pastikan Web App di-deploy ulang dengan akses "Anyone" dan kode Code.gs terbaru.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.',
    };
  }
}

function isValidGasExecUrlServer(url: string): boolean {
  const trimmed = (url || '').trim();
  return trimmed.startsWith('https://script.google.com/macros/s/') && trimmed.endsWith('/exec');
}

async function triggerAutoSyncIfEnabled(db: PersistedDatabase, actor: StoredUser) {
  const targetUrl = (db.settings.gasWebAppUrl || '').trim();
  if (!db.settings.autoSyncGas || !isValidGasExecUrlServer(targetUrl)) return;
  const result = await syncToGas(targetUrl, 'push', actor, db);
  db.settings.lastGasSyncAt = new Date().toISOString();
  db.settings.lastGasSyncStatus = result?.ok ? 'success' : 'error';
  db.settings.lastGasSyncMessage = result?.ok
    ? 'Sinkronisasi otomatis ke Google Sheets berhasil.'
    : result?.error || 'Sinkronisasi otomatis gagal.';
  db.settings.updatedAt = Date.now();
  saveDatabase(db);
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '18mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers.cookie && req.headers.cookie.includes(`${SETTINGS_COOKIE_NAME}=`)) {
      const db = loadDatabase();
      rehydrateSettingsFromCookie(req, db);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, runtime: IS_VERCEL ? 'vercel' : 'node' });
  });

  // Public auth status check
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const hasStaffPasswordAccounts = db.users.some(
      (u) => u.active && u.authProvider !== 'google' && u.authProvider !== 'pin'
    );
    res.json({
      ok: true,
      needsInitialSetup: false,
      googleAuthEnabled: true,
      pinAuthEnabled: true,
      hasStaffAccounts: hasStaffPasswordAccounts,
      hospitalName: db.settings.hospitalName,
      appName: db.settings.appName,
      logoDataUrl: db.settings.logoDataUrl,
    });
  });

  // Official Google OAuth server-side verification & whitelist check
  app.post('/api/auth/google', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = req.headers.authorization || '';
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const accessToken =
      typeof req.body?.accessToken === 'string' && req.body.accessToken.trim()
        ? req.body.accessToken.trim()
        : headerToken;
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';

    if (!accessToken && !idToken) {
      return res.status(400).json({ ok: false, error: 'Token autentikasi Google tidak ditemukan.' });
    }

    const verified = await verifyGoogleTokensServerSide(accessToken, idToken);
    if (!verified.ok) {
      return res.status(401).json({ ok: false, error: verified.error });
    }

    const { email, name, picture } = verified.profile;
    const allowedEmails = getAllowedGoogleEmails();
    const db = loadDatabase();

    if (!allowedEmails.has(email)) {
      appendLog(
        db,
        { id: 'SYSTEM', username: email, role: 'viewer' },
        'LOGIN_GOOGLE_DENIED',
        'SESSION',
        email,
        `Akses Google ditolak untuk email tidak terdaftar: ${email}`
      );
      saveDatabase(db);
      clearSessionCookie(req, res);
      return res.status(403).json({
        ok: false,
        code: 'EMAIL_NOT_WHITELISTED',
        error: 'Akses ditolak. Akun Google Anda belum terdaftar.',
      });
    }

    const now = new Date().toISOString();
    let user = db.users.find((u) => u.email.trim().toLowerCase() === email);

    if (user) {
      if (!user.active) {
        clearSessionCookie(req, res);
        return res.status(403).json({
          ok: false,
          error: 'Akun Anda sedang dinonaktifkan. Hubungi Super Admin Komite PPI.',
        });
      }
      user.lastLoginAt = now;
      user.authProvider = 'google';
      if (picture) user.avatarUrl = picture;
      if (!user.fullName || user.fullName.toLowerCase() === user.username.toLowerCase()) {
        user.fullName = name;
      }
    } else {
      const baseUsername =
        email
          .split('@')[0]
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '')
          .slice(0, 32) || 'google.user';
      let uniqueUsername = baseUsername;
      let suffix = 1;
      while (db.users.some((u) => u.username.toLowerCase() === uniqueUsername)) {
        uniqueUsername = `${baseUsername}${suffix}`;
        suffix += 1;
      }
      const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
      const stableHash = crypto.createHash('sha256').update(email).digest('hex').slice(0, 10).toUpperCase();
      user = {
        id: `USR-GGL-${stableHash}`,
        username: uniqueUsername,
        fullName: name,
        role: 'super_admin',
        unit: 'Komite PPI',
        email,
        active: true,
        createdAt: now,
        lastLoginAt: now,
        authProvider: 'google',
        avatarUrl: picture || undefined,
        passwordHash: hash,
        passwordSalt: salt,
      };
      db.users.push(user);
    }

    if (isEmailBlocked(db, user.email)) {
      clearSessionCookie(req, res);
      return res.status(403).json({
        ok: false,
        error: 'Akun Anda sedang diblokir oleh administrator Komite PPI.',
      });
    }

    const { token, ttlMs, sessionId } = createSessionToken(user, 'google', true);
    registerActiveSession(db, sessionId, user, req, 'Dashboard');
    appendLog(db, user, 'LOGIN_GOOGLE', 'SESSION', user.id, `Login Google berhasil (${email}) sebagai ${user.role}`);
    saveDatabase(db);

    setSessionCookie(req, res, token, ttlMs);
    return res.json({
      ok: true,
      token,
      sessionId,
      user: sanitizeUser(user),
    });
  });

  // Server-side 6-digit PIN login with brute-force rate limiting
  app.post('/api/auth/pin', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rateKey = getRateLimitKey(req, 'pin');
    const currentLock = checkRateLimit(rateKey);
    if (currentLock.locked) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${currentLock.retryAfterSeconds} detik.`,
        retryAfterSeconds: currentLock.retryAfterSeconds,
        lockedUntil: currentLock.lockedUntil,
      });
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        ok: false,
        error: 'PIN harus terdiri dari tepat 6 digit angka.',
      });
    }

    const db = loadDatabase();
    if (!verifyAccessPin(pin)) {
      const failState = recordFailedLoginAttempt(rateKey, PIN_MAX_FAILURES);
      appendLog(
        db,
        { id: 'SYSTEM', username: 'pin-attempt', role: 'viewer' },
        'LOGIN_PIN_FAILED',
        'SESSION',
        rateKey,
        failState.locked
          ? `Percobaan PIN gagal berulang — dikunci sementara ${failState.retryAfterSeconds} detik`
          : `Percobaan PIN salah (sisa percobaan: ${failState.remainingAttempts})`
      );
      saveDatabase(db);

      if (failState.locked) {
        return res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `PIN yang Anda masukkan salah. Terlalu banyak percobaan gagal, coba lagi dalam ${failState.retryAfterSeconds} detik.`,
          retryAfterSeconds: failState.retryAfterSeconds,
          lockedUntil: failState.lockedUntil,
          remainingAttempts: 0,
        });
      }

      return res.status(401).json({
        ok: false,
        code: 'INVALID_PIN',
        error: 'PIN yang Anda masukkan salah.',
        remainingAttempts: failState.remainingAttempts,
      });
    }

    clearRateLimit(rateKey);
    const now = new Date().toISOString();
    let pinUser = db.users.find((u) => u.id === 'USR-PIN-PPI');
    if (pinUser) {
      if (!pinUser.active) {
        return res.status(403).json({
          ok: false,
          error: 'Akses akun PIN sedang dinonaktifkan oleh administrator.',
        });
      }
      pinUser.lastLoginAt = now;
      pinUser.authProvider = 'pin';
    } else {
      const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
      pinUser = {
        id: 'USR-PIN-PPI',
        username: 'ipcn.pin',
        fullName: 'Tim Supervisi PPI',
        role: 'super_admin',
        unit: 'Komite PPI',
        email: 'ppi.kuningan@mayapadahospital.com',
        active: true,
        createdAt: now,
        lastLoginAt: now,
        authProvider: 'pin',
        passwordHash: hash,
        passwordSalt: salt,
      };
      db.users.push(pinUser);
    }

    if (isEmailBlocked(db, pinUser.email)) {
      clearSessionCookie(req, res);
      return res.status(403).json({
        ok: false,
        error: 'Akses akun PIN sedang diblokir oleh administrator Komite PPI.',
      });
    }

    const { token, ttlMs, sessionId } = createSessionToken(pinUser, 'pin', true);
    registerActiveSession(db, sessionId, pinUser, req, 'Dashboard');
    appendLog(db, pinUser, 'LOGIN_PIN', 'SESSION', pinUser.id, `Login PIN berhasil sebagai ${pinUser.role}`);
    saveDatabase(db);

    setSessionCookie(req, res, token, ttlMs);
    return res.json({
      ok: true,
      token,
      sessionId,
      user: sanitizeUser(pinUser),
    });
  });

  // One-time atomic first-run Super Admin bootstrap
  app.post('/api/auth/bootstrap-admin', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    if (db.users.some((u) => isAdminRole(u.role))) {
      return res.status(409).json({
        ok: false,
        error: 'Akun Super Admin awal sudah dikonfigurasi. Silakan masuk menggunakan halaman login.',
      });
    }

    const username = sanitizeText(req.body?.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const fullName = sanitizeText(req.body?.fullName, 100);
    const email = sanitizeText(req.body?.email, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || username.length < 3) {
      return res.status(400).json({ ok: false, error: 'Username minimal 3 karakter (huruf/angka).' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ ok: false, error: 'Nama lengkap wajib diisi.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ ok: false, error: 'Password minimal 8 karakter demi keamanan.' });
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `USR-${Date.now()}`,
      username,
      fullName,
      role: 'super_admin',
      unit: 'Komite PPI',
      email: email || `${username}@mayapadahospital.com`,
      active: true,
      createdAt: now,
      lastLoginAt: now,
      authProvider: 'password',
      passwordHash: hash,
      passwordSalt: salt,
    };

    db.users.push(adminUser);
    const { token, ttlMs, sessionId } = createSessionToken(adminUser, 'password', true);
    registerActiveSession(db, sessionId, adminUser, req, 'Dashboard');
    appendLog(db, adminUser, 'BOOTSTRAP_SUPER_ADMIN', 'USERS', adminUser.id, `Aktivasi Super Admin awal (${username})`);
    saveDatabase(db);

    setSessionCookie(req, res, token, ttlMs);
    return res.status(201).json({
      ok: true,
      token,
      sessionId,
      user: sanitizeUser(adminUser),
    });
  });

  // Staff username/password login endpoint (preserves multi-role RBAC staff accounts)
  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rateKey = getRateLimitKey(req, 'password');
    const currentLock = checkRateLimit(rateKey);
    if (currentLock.locked) {
      return res.status(429).json({
        ok: false,
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${currentLock.retryAfterSeconds} detik.`,
        retryAfterSeconds: currentLock.retryAfterSeconds,
        lockedUntil: currentLock.lockedUntil,
      });
    }

    const username = sanitizeText(req.body?.username, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'Username dan password wajib diisi.' });
    }

    const db = loadDatabase();
    const user = db.users.find((u) => u.username.toLowerCase() === username);

    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      recordFailedLoginAttempt(rateKey, 5);
      return res.status(401).json({ ok: false, error: 'Username atau password salah. Silakan periksa kembali.' });
    }

    if (!user.active) {
      return res.status(403).json({
        ok: false,
        error: 'Akun Anda sedang dinonaktifkan. Hubungi Admin / Super Admin PPI untuk aktivasi.',
      });
    }

    if (isEmailBlocked(db, user.email)) {
      return res.status(403).json({
        ok: false,
        error: 'Akun Anda sedang diblokir oleh administrator Komite PPI.',
      });
    }

    clearRateLimit(rateKey);
    user.lastLoginAt = new Date().toISOString();
    const { token, ttlMs, sessionId } = createSessionToken(user, 'password', rememberMe);
    registerActiveSession(db, sessionId, user, req, 'Dashboard');
    appendLog(db, user, 'LOGIN', 'SESSION', user.id, `Login berhasil sebagai ${user.role}`);
    saveDatabase(db);

    setSessionCookie(req, res, token, ttlMs);
    return res.json({
      ok: true,
      token,
      sessionId,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { token, viaCookie } = extractRequestToken(req);
    if (viaCookie && !isSameOriginMutationAllowed(req)) {
      return res.status(403).json({ ok: false, error: 'Permintaan lintas origin tidak diizinkan.' });
    }
    if (token) {
      const verified = verifySessionToken(token);
      revokeSessionToken(token);
      if (verified) {
        if (verified.sessionId) revokeSessionId(verified.sessionId);
        const db = loadDatabase();
        const sess = db.activeSessions.find((s) => s.session_id === verified.sessionId);
        if (sess && sess.status !== 'Blocked') {
          sess.status = 'Tidak Aktif';
          sess.last_active_at = new Date().toISOString();
        }
        appendLog(db, verified.user, 'LOGOUT', 'SESSION', verified.user.id, 'Logout dari aplikasi');
        saveDatabase(db);
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      user: sanitizeUser(req.authUser!),
      token: req.authToken,
      sessionId: req.authSessionId,
    });
  });

  // Self-service change own username and/or password (requires current password)
  app.post('/api/auth/change-credentials', requireAuth, async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = db.users.find((u) => u.id === req.authUser!.id);
    if (!actor) return res.status(404).json({ ok: false, error: 'Akun tidak ditemukan.' });

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!currentPassword || !verifyPassword(currentPassword, actor.passwordHash, actor.passwordSalt)) {
      return res.status(401).json({ ok: false, error: 'Password saat ini tidak sesuai.' });
    }

    const rawUsername = sanitizeText(req.body?.newUsername, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!rawUsername && !newPassword) {
      return res.status(400).json({ ok: false, error: 'Isi username baru atau password baru untuk memperbarui akun.' });
    }

    const changes: string[] = [];
    if (rawUsername && rawUsername !== actor.username.toLowerCase()) {
      if (rawUsername.length < 3) {
        return res.status(400).json({ ok: false, error: 'Username baru minimal 3 karakter (huruf/angka/._-).' });
      }
      if (db.users.some((u) => u.id !== actor.id && u.username.toLowerCase() === rawUsername)) {
        return res.status(409).json({ ok: false, error: 'Username baru sudah digunakan oleh akun lain.' });
      }
      actor.username = rawUsername;
      changes.push(`username -> ${rawUsername}`);
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ ok: false, error: 'Password baru minimal 6 karakter.' });
      }
      const { hash, salt } = hashPassword(newPassword);
      actor.passwordHash = hash;
      actor.passwordSalt = salt;
      changes.push('password diperbarui');
    }

    appendLog(db, actor, 'CHANGE_CREDENTIALS', 'USERS', actor.id, changes.join(', ') || 'Perbarui kredensial');
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    return res.json({ ok: true, user: sanitizeUser(actor) });
  });

  // Get full application state (filtered by role)
  app.get('/api/state', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    res.json({
      ok: true,
      data: buildPublicState(db, req.authUser!),
      nextAuditNumber: generateAuditNumber(db, new Date().toISOString().slice(0, 10)),
    });
  });

  // Non-destructive state hydration from permanent cloud (Firestore) / local IndexedDB vault
  // Ensures records inputted on prior days survive container restarts and never vanish after refresh
  app.post('/api/state/hydrate', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const body = req.body ?? {};
    let restoredCount = 0;

    if (Array.isArray(body.audits)) {
      const existingById = new Map(db.audits.map((a, idx) => [a.id, idx]));
      for (const raw of body.audits.slice(0, 250)) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        const id = sanitizeText(r.id, 128);
        const auditNumber = sanitizeText(r.auditNumber, 64);
        const auditDate = sanitizeText(r.auditDate, 20);
        if (!id || !auditNumber || !auditDate) continue;

        const incomingUpdatedAt = sanitizeText(r.updatedAt, 40) || new Date().toISOString();
        const existingIdx = existingById.get(id);

        if (existingIdx !== undefined) {
          const current = db.audits[existingIdx];
          if (new Date(incomingUpdatedAt).getTime() <= new Date(current.updatedAt || 0).getTime()) {
            continue;
          }
        }

        const findingsList = sanitizeStringList(r.findingsList, 40, 1000);
        const recommendationsList = sanitizeStringList(r.recommendationsList, 40, 1000);
        const repairNotesList = sanitizeStringList(r.repairNotesList, 40, 1000);
        const restoredCategoryId = sanitizeText(r.categoryId, 64) || 'CAT-HH';
        const restoredCategoryName = sanitizeText(r.categoryName, 120) || 'Hand Hygiene';
        const findingEntries = sanitizeFindingEntries(r.findingEntries, db.categories, {
          id: restoredCategoryId,
          name: restoredCategoryName,
        });
        const findingsSummary =
          sanitizeText(r.findingsSummary, 5000) || formatNumberedList(findingsList);
        const recommendation =
          sanitizeText(r.recommendation, 5000) || formatNumberedList(recommendationsList);
        const repairNotes =
          sanitizeText(r.repairNotes, 5000) || formatNumberedList(repairNotesList);

        const details: AuditDetailItem[] = Array.isArray(r.details)
          ? r.details.slice(0, 60).map((item: unknown, i: number) => {
              const d = (item ?? {}) as Record<string, unknown>;
              return {
                id: sanitizeText(d.id, 80) || `DTL-${id}-${i + 1}`,
                auditId: id,
                checklistId: sanitizeText(d.checklistId, 60) || `ITEM-${i + 1}`,
                categoryId: sanitizeText(d.categoryId, 60) || sanitizeText(r.categoryId, 60),
                question: sanitizeText(d.question, 500),
                answer: normalizeAnswer(typeof d.answer === 'string' ? d.answer : ''),
                note: sanitizeText(d.note, 400),
                finding: sanitizeText(d.finding, 500) || undefined,
                recommendation: sanitizeText(d.recommendation, 500) || undefined,
                photoDataUrl: validateImageDataUrl(d.photoDataUrl, 3 * 1024 * 1024) || undefined,
              };
            })
          : [];

        const metrics = computeComplianceMetrics(details, findingsSummary, findingsList, repairNotesList);
        const restored: AuditRecord = {
          id,
          auditNumber,
          auditDate,
          auditTime: sanitizeText(r.auditTime, 10) || undefined,
          shift: (['Pagi', 'Siang', 'Malam'] as AuditShift[]).includes(r.shift as AuditShift)
            ? (r.shift as AuditShift)
            : 'Pagi',
          auditorId: sanitizeText(r.auditorId, 128) || actor.id,
          auditorName: sanitizeText(r.auditorName, 120) || actor.fullName,
          unitId: sanitizeText(r.unitId, 64) || 'UNIT-001',
          unitName: sanitizeText(r.unitName, 120) || 'Unit RS',
          auditedStaffName: sanitizeText(r.auditedStaffName, 120) || 'Penanggung Jawab Unit',
          categoryId: restoredCategoryId,
          categoryName: restoredCategoryName,
          status: r.status === 'Draft' ? 'Draft' : 'Terkirim',
          notes: sanitizeText(r.notes, 1500) || undefined,
          findingEntries: findingEntries.length > 0 ? findingEntries : undefined,
          findingsList: findingsList.length > 0 ? findingsList : undefined,
          findingsSummary,
          recommendationsList: recommendationsList.length > 0 ? recommendationsList : undefined,
          recommendation,
          photoDataUrl: validateImageDataUrl(r.photoDataUrl, 5 * 1024 * 1024) || undefined,
          photoCaption: sanitizeText(r.photoCaption, 200) || undefined,
          repairNotesList: repairNotesList.length > 0 ? repairNotesList : undefined,
          repairNotes: repairNotes || undefined,
          repairPhotoDataUrl: validateImageDataUrl(r.repairPhotoDataUrl, 5 * 1024 * 1024) || undefined,
          repairPhotoCaption: sanitizeText(r.repairPhotoCaption, 200) || undefined,
          totalApplicable: Number.isFinite(Number(r.totalApplicable)) ? Number(r.totalApplicable) : metrics.totalApplicable,
          totalCompliant: Number.isFinite(Number(r.totalCompliant)) ? Number(r.totalCompliant) : metrics.totalCompliant,
          totalFindings: Number.isFinite(Number(r.totalFindings)) ? Number(r.totalFindings) : metrics.totalFindings,
          totalNeedsImprovement: Number.isFinite(Number(r.totalNeedsImprovement))
            ? Number(r.totalNeedsImprovement)
            : metrics.totalNeedsImprovement,
          complianceRate: Number.isFinite(Number(r.complianceRate)) ? Number(r.complianceRate) : metrics.complianceRate,
          followUpStatus: (
            ['Belum Ditindaklanjuti', 'Dalam Proses', 'Menunggu Verifikasi', 'Selesai'] as FollowUpStatus[]
          ).includes(r.followUpStatus as FollowUpStatus)
            ? (r.followUpStatus as FollowUpStatus)
            : 'Belum Ditindaklanjuti',
          createdAt: sanitizeText(r.createdAt, 40) || incomingUpdatedAt,
          updatedAt: incomingUpdatedAt,
          details,
          signatures:
            r.signatures && typeof r.signatures === 'object'
              ? (r.signatures as AuditRecord['signatures'])
              : {},
          followUp:
            r.followUp && typeof r.followUp === 'object'
              ? (r.followUp as AuditRecord['followUp'])
              : undefined,
        };

        if (existingIdx !== undefined) {
          db.audits[existingIdx] = restored;
        } else {
          db.audits.unshift(restored);
          existingById.set(id, 0);
        }
        restoredCount += 1;
      }
      db.audits.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    if (Array.isArray(body.savedDocuments)) {
      const existingDocIds = new Set((db.savedDocuments || []).map((d) => d.doc_id));
      for (const raw of body.savedDocuments.slice(0, 250)) {
        if (!raw || typeof raw !== 'object') continue;
        const d = raw as Record<string, unknown>;
        const docId = sanitizeText(d.doc_id, 128);
        const docTitle = sanitizeText(d.doc_title, 300);
        if (!docId || !docTitle || existingDocIds.has(docId)) continue;
        const driveUrlCheck = normalizeSafeHttpUrl(sanitizeText(d.drive_url, 2000), 2000);
        db.savedDocuments.unshift({
          doc_id: docId,
          doc_number: sanitizeText(d.doc_number, 100) || docId,
          doc_title: docTitle,
          category: (sanitizeText(d.category, 80) as DocumentCategory) || 'Pedoman & Kebijakan PPI',
          unit_owner: sanitizeText(d.unit_owner, 120) || 'Komite PPI',
          uploaded_by: sanitizeText(d.uploaded_by, 120) || actor.fullName,
          updated_at: sanitizeText(d.updated_at, 40) || new Date().toISOString(),
          file_format: (['PDF', 'DOCX', 'XLSX'].includes(String(d.file_format))
            ? d.file_format
            : 'PDF') as SavedDocumentFormat,
          validation_status: (['Disetujui', 'Menunggu', 'Revisi'].includes(String(d.validation_status))
            ? d.validation_status
            : 'Menunggu') as DocumentValidationStatus,
          drive_url: driveUrlCheck.ok ? driveUrlCheck.value : '',
          notes: sanitizeText(d.notes, 1000) || undefined,
        });
        existingDocIds.add(docId);
        restoredCount += 1;
      }
    }

    if (Array.isArray(body.documentLogs)) {
      const existingLogIds = new Set((db.documentLogs || []).map((l) => l.log_id));
      for (const raw of body.documentLogs.slice(0, 250)) {
        if (!raw || typeof raw !== 'object') continue;
        const l = raw as Record<string, unknown>;
        const logId = sanitizeText(l.log_id, 128);
        const docTitle = sanitizeText(l.document_title, 300);
        if (!logId || !docTitle || existingLogIds.has(logId)) continue;
        db.documentLogs.unshift({
          log_id: logId,
          timestamp: sanitizeText(l.timestamp, 40) || new Date().toISOString(),
          user_name: sanitizeText(l.user_name, 120) || actor.fullName,
          user_email: sanitizeText(l.user_email, 120) || actor.email || '',
          role: (sanitizeText(l.role, 60) as DocumentLogRecord['role']) || mapUserRoleToSessionRole(actor.role),
          unit_name: sanitizeText(l.unit_name, 120) || 'Komite PPI',
          device_info: sanitizeText(l.device_info, 160) || 'Web Browser',
          document_category: (sanitizeText(l.document_category, 80) as DocumentCategory) || 'Laporan Audit Supervisi',
          action_type: (sanitizeText(l.action_type, 60) as DocumentActionType) || 'Unggah Dokumen',
          doc_number: sanitizeText(l.doc_number, 100) || undefined,
          document_title: docTitle,
          document_metadata: sanitizeText(l.document_metadata, 500),
          compliance_or_status: sanitizeText(l.compliance_or_status, 120) || 'Terverifikasi',
          file_url_or_payload: sanitizeText(l.file_url_or_payload, 2000),
        });
        existingLogIds.add(logId);
        restoredCount += 1;
      }
      db.documentLogs = db.documentLogs.slice(0, 500);
    }

    if (restoredCount > 0) {
      saveDatabase(db);
    }

    res.json({
      ok: true,
      restoredCount,
      data: buildPublicState(db, actor),
      nextAuditNumber: generateAuditNumber(db, new Date().toISOString().slice(0, 10)),
    });
  });

  app.get('/api/audits/next-number', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const dateParam = sanitizeText(req.query.date, 20) || new Date().toISOString().slice(0, 10);
    res.json({ ok: true, auditNumber: generateAuditNumber(db, dateParam) });
  });

  // Create audit (Super Admin, Admin/IPCN, Auditor)
  app.post('/api/audits', requireAuth, requireRole(AUDITOR_AND_UP), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const body = req.body ?? {};

    const auditDate = sanitizeText(body.auditDate, 20);
    const auditTime = sanitizeText(body.auditTime, 10) || new Date().toTimeString().slice(0, 5);
    const shiftRaw = sanitizeText(body.shift, 15);
    const shift: AuditShift = (['Pagi', 'Siang', 'Malam'] as AuditShift[]).includes(shiftRaw as AuditShift)
      ? (shiftRaw as AuditShift)
      : 'Pagi';
    const unitId = sanitizeText(body.unitId, 50);
    const categoryId = sanitizeText(body.categoryId, 50);
    const status: AuditStatus = body.status === 'Draft' ? 'Draft' : 'Terkirim';
    const notes = sanitizeText(body.notes, 1500);
    const findingsList = sanitizeStringList(body.findingsList, 40, 1000);
    const recommendationsList = sanitizeStringList(body.recommendationsList, 40, 1000);
    const repairNotesList = sanitizeStringList(body.repairNotesList, 40, 1000);
    const findingsSummary =
      sanitizeText(body.findingsSummary, 5000) || formatNumberedList(findingsList);
    const recommendation =
      sanitizeText(body.recommendation, 5000) || formatNumberedList(recommendationsList);
    const photoDataUrl = validateImageDataUrl(body.photoDataUrl, 5 * 1024 * 1024);
    const photoCaption = sanitizeText(body.photoCaption, 200);
    const repairNotes =
      sanitizeText(body.repairNotes, 5000) || formatNumberedList(repairNotesList);
    const repairPhotoDataUrl = validateImageDataUrl(body.repairPhotoDataUrl, 5 * 1024 * 1024);
    const repairPhotoCaption = sanitizeText(body.repairPhotoCaption, 200);

    if (!auditDate || !/^\d{4}-\d{2}-\d{2}$/.test(auditDate)) {
      return res.status(400).json({ ok: false, error: 'Tanggal audit tidak valid (format YYYY-MM-DD).' });
    }
    const unit = db.units.find((u) => u.id === unitId);
    if (!unit) {
      return res.status(400).json({ ok: false, error: 'Unit yang diaudit wajib dipilih.' });
    }
    const category = db.categories.find((c) => c.id === categoryId);
    if (!category) {
      return res.status(400).json({ ok: false, error: 'Kategori audit wajib dipilih.' });
    }
    const findingEntries = sanitizeFindingEntries(body.findingEntries, db.categories, {
      id: category.id,
      name: category.name,
    });

    const auditedStaffName = sanitizeText(body.auditedStaffName, 120) || unit.picName || 'Penanggung Jawab Unit';

    const rawDetails = Array.isArray(body.details) ? body.details : [];
    const auditId = `AUD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const requestedAuditNumber = sanitizeText(body.auditNumber, 40);
    const auditNumber =
      requestedAuditNumber && !db.audits.some((a) => a.auditNumber === requestedAuditNumber)
        ? requestedAuditNumber
        : generateAuditNumber(db, auditDate);

    // Duplicate guard within 45s
    const duplicate = db.audits.find(
      (a) =>
        a.auditDate === auditDate &&
        a.unitId === unitId &&
        a.categoryId === categoryId &&
        a.auditorId === actor.id &&
        a.auditedStaffName.toLowerCase() === auditedStaffName.toLowerCase() &&
        Date.now() - new Date(a.createdAt).getTime() < 45_000
    );
    if (duplicate) {
      return res.status(409).json({
        ok: false,
        error: `Data audit serupa baru saja tersimpan (${duplicate.auditNumber}). Duplikasi dicegah.`,
      });
    }

    const details: AuditDetailItem[] = rawDetails.map((item: Record<string, unknown>, idx: number) => ({
      id: `DTL-${auditId}-${idx + 1}`,
      auditId,
      checklistId: sanitizeText(item.checklistId, 60) || `ITEM-${idx + 1}`,
      categoryId,
      question: sanitizeText(item.question, 500),
      answer: normalizeAnswer(typeof item.answer === 'string' ? item.answer : ''),
      note: sanitizeText(item.note, 400),
      finding: sanitizeText(item.finding, 500) || undefined,
      recommendation: sanitizeText(item.recommendation, 500) || undefined,
      photoDataUrl: validateImageDataUrl(item.photoDataUrl, 3 * 1024 * 1024) || undefined,
    }));

    if (status === 'Terkirim' && details.length > 0) {
      const unanswered = details.filter((d) => !d.answer).length;
      if (unanswered > 0) {
        return res.status(400).json({
          ok: false,
          error: `Masih terdapat ${unanswered} item checklist yang belum dinilai. Lengkapi seluruh penilaian atau simpan sebagai Draft.`,
        });
      }
    }

    const metrics = computeComplianceMetrics(details, findingsSummary, findingsList, repairNotesList);

    const auditorSigPng = validateImageDataUrl(body.signatures?.auditor?.signaturePng, 2 * 1024 * 1024);
    const unitPicSigPng = validateImageDataUrl(body.signatures?.unitPic?.signaturePng, 2 * 1024 * 1024);

    if (status === 'Terkirim' && (!auditorSigPng || !unitPicSigPng)) {
      return res.status(400).json({
        ok: false,
        error: 'Untuk mengirim audit final, tanda tangan Auditor/IPCN dan Penanggung Jawab Unit wajib dibubuhkan.',
      });
    }

    const now = new Date().toISOString();
    const signatures: AuditRecord['signatures'] = {};
    if (auditorSigPng) {
      signatures.auditor = {
        id: `SIG-AUD-${auditId}`,
        auditId,
        signerType: 'auditor',
        signerName: sanitizeText(body.signatures?.auditor?.signerName, 120) || actor.fullName,
        signerTitle: sanitizeText(body.signatures?.auditor?.signerTitle, 100) || 'IPCN / Auditor PPI',
        unitName: sanitizeText(body.signatures?.auditor?.unitName, 100) || actor.unit || 'Komite PPI',
        signedAt: sanitizeText(body.signatures?.auditor?.signedAt, 40) || now,
        signaturePng: auditorSigPng,
      };
    }
    if (unitPicSigPng) {
      signatures.unitPic = {
        id: `SIG-PIC-${auditId}`,
        auditId,
        signerType: 'unit_pic',
        signerName: sanitizeText(body.signatures?.unitPic?.signerName, 120) || auditedStaffName,
        signerTitle: sanitizeText(body.signatures?.unitPic?.signerTitle, 100) || 'Penanggung Jawab Unit',
        unitName: sanitizeText(body.signatures?.unitPic?.unitName, 100) || unit.name,
        signedAt: sanitizeText(body.signatures?.unitPic?.signedAt, 40) || now,
        signaturePng: unitPicSigPng,
      };
    }

    const hasIssues = metrics.totalFindings > 0 || metrics.totalNeedsImprovement > 0;
    const followUpStatus: FollowUpStatus = hasIssues ? 'Belum Ditindaklanjuti' : 'Selesai';

    const newAudit: AuditRecord = {
      id: auditId,
      auditNumber,
      auditDate,
      auditTime,
      shift,
      auditorId: actor.id,
      auditorName: sanitizeText(body.auditorName, 120) || actor.fullName,
      unitId: unit.id,
      unitName: unit.name,
      auditedStaffName,
      categoryId: category.id,
      categoryName: category.name,
      status,
      notes: notes || undefined,
      findingEntries: findingEntries.length > 0 ? findingEntries : undefined,
      findingsList: findingsList.length > 0 ? findingsList : undefined,
      findingsSummary,
      recommendationsList: recommendationsList.length > 0 ? recommendationsList : undefined,
      recommendation,
      photoDataUrl: photoDataUrl || undefined,
      photoCaption: photoCaption || undefined,
      repairNotesList: repairNotesList.length > 0 ? repairNotesList : undefined,
      repairNotes: repairNotes || undefined,
      repairPhotoDataUrl: repairPhotoDataUrl || undefined,
      repairPhotoCaption: repairPhotoCaption || undefined,
      totalApplicable: metrics.totalApplicable,
      totalCompliant: metrics.totalCompliant,
      totalFindings: metrics.totalFindings,
      totalNeedsImprovement: metrics.totalNeedsImprovement,
      complianceRate: metrics.complianceRate,
      followUpStatus,
      createdAt: now,
      updatedAt: now,
      details,
      signatures,
      followUp: {
        id: `FU-${auditId}`,
        auditId,
        status: followUpStatus,
        actionTaken: hasIssues ? '' : 'Seluruh item patuh — tidak memerlukan tindak lanjut.',
        picName: auditedStaffName,
        targetDate: '',
        completedDate: hasIssues ? '' : auditDate,
        updatedBy: actor.fullName,
        updatedAt: now,
        history: [
          {
            timestamp: now,
            actorName: actor.fullName,
            status: followUpStatus,
            note: hasIssues
              ? `Audit dicatat dengan ${metrics.totalFindings} tidak patuh & ${metrics.totalNeedsImprovement} perlu perbaikan.`
              : 'Audit selesai tanpa temuan.',
          },
        ],
      },
    };

    db.audits.unshift(newAudit);
    appendLog(
      db,
      actor,
      status === 'Draft' ? 'CREATE_AUDIT_DRAFT' : 'SUBMIT_AUDIT',
      'AUDIT_HEADER',
      newAudit.id,
      `${newAudit.auditNumber} — ${unit.name} (${category.name}), Kepatuhan ${metrics.complianceRate}%`
    );
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    return res.status(201).json({ ok: true, audit: newAudit });
  });

  // Update audit (Super Admin & Admin can edit any; Auditor can edit own audits)
  app.put('/api/audits/:id', requireAuth, requireRole(AUDITOR_AND_UP), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.audits.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Data audit tidak ditemukan.' });
    }
    const existing = db.audits[idx];
    if (actor.role === 'auditor' && existing.auditorId !== actor.id) {
      return res.status(403).json({
        ok: false,
        error: 'Auditor hanya dapat mengubah data audit miliknya sendiri.',
      });
    }

    const body = req.body ?? {};
    const unitId = sanitizeText(body.unitId, 50) || existing.unitId;
    const categoryId = sanitizeText(body.categoryId, 50) || existing.categoryId;
    const unit = db.units.find((u) => u.id === unitId) ?? { id: existing.unitId, name: existing.unitName };
    const category = db.categories.find((c) => c.id === categoryId) ?? {
      id: existing.categoryId,
      name: existing.categoryName,
    };
    const status: AuditStatus = body.status === 'Draft' ? 'Draft' : 'Terkirim';
    const auditedStaffName = sanitizeText(body.auditedStaffName, 120) || existing.auditedStaffName;
    const auditDate = sanitizeText(body.auditDate, 20) || existing.auditDate;
    const auditTime = sanitizeText(body.auditTime, 10) || existing.auditTime || '';
    const shiftRaw = sanitizeText(body.shift, 15);
    const shift: AuditShift | undefined = (['Pagi', 'Siang', 'Malam'] as AuditShift[]).includes(shiftRaw as AuditShift)
      ? (shiftRaw as AuditShift)
      : existing.shift;

    const details: AuditDetailItem[] =
      Array.isArray(body.details) && body.details.length > 0
        ? body.details.map((item: Record<string, unknown>, i: number) => ({
            id: sanitizeText(item.id, 80) || `DTL-${existing.id}-${i + 1}`,
            auditId: existing.id,
            checklistId: sanitizeText(item.checklistId, 60) || `ITEM-${i + 1}`,
            categoryId: category.id,
            question: sanitizeText(item.question, 500),
            answer: normalizeAnswer(typeof item.answer === 'string' ? item.answer : ''),
            note: sanitizeText(item.note, 400),
            finding: sanitizeText(item.finding, 500) || undefined,
            recommendation: sanitizeText(item.recommendation, 500) || undefined,
            photoDataUrl: validateImageDataUrl(item.photoDataUrl, 3 * 1024 * 1024) || undefined,
          }))
        : existing.details;

    if (status === 'Terkirim' && details.length > 0) {
      const unanswered = details.filter((d) => !d.answer).length;
      if (unanswered > 0) {
        return res.status(400).json({
          ok: false,
          error: `Masih ada ${unanswered} item checklist yang belum dinilai.`,
        });
      }
    }

    const nextFindingsList =
      body.findingsList !== undefined
        ? sanitizeStringList(body.findingsList, 40, 1000)
        : existing.findingsList;
    const nextRecommendationsList =
      body.recommendationsList !== undefined
        ? sanitizeStringList(body.recommendationsList, 40, 1000)
        : existing.recommendationsList;
    const nextRepairNotesList =
      body.repairNotesList !== undefined
        ? sanitizeStringList(body.repairNotesList, 40, 1000)
        : existing.repairNotesList;
    const nextFindingEntries =
      body.findingEntries !== undefined
        ? sanitizeFindingEntries(body.findingEntries, db.categories, {
            id: category.id,
            name: category.name,
          })
        : existing.findingEntries;

    const nextFindingsSummary =
      body.findingsSummary !== undefined
        ? sanitizeText(body.findingsSummary, 5000) || formatNumberedList(nextFindingsList || [])
        : nextFindingsList && nextFindingsList.length > 0
        ? formatNumberedList(nextFindingsList)
        : existing.findingsSummary;
    const nextRecommendation =
      body.recommendation !== undefined
        ? sanitizeText(body.recommendation, 5000) || formatNumberedList(nextRecommendationsList || [])
        : nextRecommendationsList && nextRecommendationsList.length > 0
        ? formatNumberedList(nextRecommendationsList)
        : existing.recommendation;
    const nextRepairNotes =
      body.repairNotes !== undefined
        ? sanitizeText(body.repairNotes, 5000) || formatNumberedList(nextRepairNotesList || [])
        : nextRepairNotesList && nextRepairNotesList.length > 0
        ? formatNumberedList(nextRepairNotesList)
        : existing.repairNotes;

    const metrics = computeComplianceMetrics(details, nextFindingsSummary, nextFindingsList, nextRepairNotesList);

    const auditorSigPng =
      validateImageDataUrl(body.signatures?.auditor?.signaturePng, 2 * 1024 * 1024) ||
      existing.signatures.auditor?.signaturePng ||
      '';
    const unitPicSigPng =
      validateImageDataUrl(body.signatures?.unitPic?.signaturePng, 2 * 1024 * 1024) ||
      existing.signatures.unitPic?.signaturePng ||
      '';

    if (status === 'Terkirim' && (!auditorSigPng || !unitPicSigPng)) {
      return res.status(400).json({
        ok: false,
        error: 'Tanda tangan Auditor dan Penanggung Jawab Unit wajib lengkap untuk status Terkirim.',
      });
    }

    const now = new Date().toISOString();
    const hasIssues = metrics.totalFindings > 0 || metrics.totalNeedsImprovement > 0;
    const updated: AuditRecord = {
      ...existing,
      auditDate,
      auditTime,
      shift,
      unitId: unit.id,
      unitName: unit.name,
      auditedStaffName,
      categoryId: category.id,
      categoryName: category.name,
      status,
      notes: body.notes !== undefined ? sanitizeText(body.notes, 1500) : existing.notes,
      findingEntries:
        nextFindingEntries && nextFindingEntries.length > 0 ? nextFindingEntries : undefined,
      findingsList: nextFindingsList && nextFindingsList.length > 0 ? nextFindingsList : undefined,
      findingsSummary: nextFindingsSummary,
      recommendationsList:
        nextRecommendationsList && nextRecommendationsList.length > 0 ? nextRecommendationsList : undefined,
      recommendation: nextRecommendation,
      photoDataUrl:
        body.photoDataUrl === null
          ? undefined
          : validateImageDataUrl(body.photoDataUrl, 5 * 1024 * 1024) || existing.photoDataUrl,
      photoCaption: body.photoCaption !== undefined ? sanitizeText(body.photoCaption, 200) : existing.photoCaption,
      repairNotesList:
        nextRepairNotesList && nextRepairNotesList.length > 0 ? nextRepairNotesList : undefined,
      repairNotes: nextRepairNotes,
      repairPhotoDataUrl:
        body.repairPhotoDataUrl === null
          ? undefined
          : validateImageDataUrl(body.repairPhotoDataUrl, 5 * 1024 * 1024) || existing.repairPhotoDataUrl,
      repairPhotoCaption:
        body.repairPhotoCaption !== undefined ? sanitizeText(body.repairPhotoCaption, 200) : existing.repairPhotoCaption,
      totalApplicable: metrics.totalApplicable,
      totalCompliant: metrics.totalCompliant,
      totalFindings: metrics.totalFindings,
      totalNeedsImprovement: metrics.totalNeedsImprovement,
      complianceRate: metrics.complianceRate,
      followUpStatus: !hasIssues
        ? 'Selesai'
        : existing.followUpStatus === 'Selesai'
        ? 'Belum Ditindaklanjuti'
        : existing.followUpStatus,
      updatedAt: now,
      details,
      signatures: {
        auditor: auditorSigPng
          ? {
              id: existing.signatures.auditor?.id || `SIG-AUD-${existing.id}`,
              auditId: existing.id,
              signerType: 'auditor',
              signerName:
                sanitizeText(body.signatures?.auditor?.signerName, 120) ||
                existing.signatures.auditor?.signerName ||
                existing.auditorName,
              signerTitle:
                sanitizeText(body.signatures?.auditor?.signerTitle, 100) ||
                existing.signatures.auditor?.signerTitle ||
                'IPCN / Auditor PPI',
              unitName:
                sanitizeText(body.signatures?.auditor?.unitName, 100) ||
                existing.signatures.auditor?.unitName ||
                'Komite PPI',
              signedAt:
                sanitizeText(body.signatures?.auditor?.signedAt, 40) ||
                existing.signatures.auditor?.signedAt ||
                now,
              signaturePng: auditorSigPng,
            }
          : undefined,
        unitPic: unitPicSigPng
          ? {
              id: existing.signatures.unitPic?.id || `SIG-PIC-${existing.id}`,
              auditId: existing.id,
              signerType: 'unit_pic',
              signerName:
                sanitizeText(body.signatures?.unitPic?.signerName, 120) ||
                existing.signatures.unitPic?.signerName ||
                auditedStaffName,
              signerTitle:
                sanitizeText(body.signatures?.unitPic?.signerTitle, 100) ||
                existing.signatures.unitPic?.signerTitle ||
                'Penanggung Jawab Unit',
              unitName:
                sanitizeText(body.signatures?.unitPic?.unitName, 100) ||
                existing.signatures.unitPic?.unitName ||
                unit.name,
              signedAt:
                sanitizeText(body.signatures?.unitPic?.signedAt, 40) ||
                existing.signatures.unitPic?.signedAt ||
                now,
              signaturePng: unitPicSigPng,
            }
          : undefined,
      },
    };

    db.audits[idx] = updated;
    appendLog(db, actor, 'UPDATE_AUDIT', 'AUDIT_HEADER', updated.id, `Perbarui audit ${updated.auditNumber}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true, audit: updated });
  });

  // Update follow-up status (Super Admin, Admin/IPCN, Auditor)
  app.patch('/api/audits/:id/followup', requireAuth, requireRole(AUDITOR_AND_UP), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const audit = db.audits.find((a) => a.id === req.params.id);
    if (!audit) {
      return res.status(404).json({ ok: false, error: 'Data audit tidak ditemukan.' });
    }

    const validStatuses = new Set<FollowUpStatus>([
      'Belum Ditindaklanjuti',
      'Dalam Proses',
      'Menunggu Verifikasi',
      'Selesai',
    ]);
    let status: FollowUpStatus = validStatuses.has(req.body?.status)
      ? (req.body.status as FollowUpStatus)
      : audit.followUpStatus;

    if (status === 'Selesai' && !isAdminRole(actor.role)) {
      status = 'Menunggu Verifikasi';
    }

    const now = new Date().toISOString();
    const evidencePhoto =
      req.body?.evidencePhotoDataUrl === null
        ? undefined
        : validateImageDataUrl(req.body?.evidencePhotoDataUrl, 5 * 1024 * 1024) ||
          audit.followUp?.evidencePhotoDataUrl;

    const actionTaken = sanitizeText(req.body?.actionTaken, 2000);
    const picName = sanitizeText(req.body?.picName, 120) || audit.followUp?.picName || audit.auditedStaffName;
    const targetDate = sanitizeText(req.body?.targetDate, 20) || audit.followUp?.targetDate || '';
    const history = Array.isArray(audit.followUp?.history) ? [...audit.followUp!.history!] : [];
    history.unshift({
      timestamp: now,
      actorName: actor.fullName,
      status,
      note: actionTaken || `Status diperbarui menjadi ${status}`,
    });

    audit.followUpStatus = status;
    audit.updatedAt = now;
    if (evidencePhoto) {
      audit.repairPhotoDataUrl = evidencePhoto;
    }
    if (actionTaken) {
      audit.repairNotes = actionTaken;
    }

    audit.followUp = {
      id: audit.followUp?.id || `FU-${audit.id}`,
      auditId: audit.id,
      status,
      actionTaken,
      picName,
      targetDate,
      completedDate: status === 'Selesai' ? sanitizeText(req.body?.completedDate, 20) || now.slice(0, 10) : '',
      evidencePhotoDataUrl: evidencePhoto,
      verifiedBy: status === 'Selesai' && isAdminRole(actor.role) ? actor.fullName : audit.followUp?.verifiedBy,
      verifiedAt: status === 'Selesai' && isAdminRole(actor.role) ? now : audit.followUp?.verifiedAt,
      verificationNotes: sanitizeText(req.body?.verificationNotes, 800) || audit.followUp?.verificationNotes,
      updatedBy: actor.fullName,
      updatedAt: now,
      history: history.slice(0, 30),
    };

    appendLog(db, actor, 'UPDATE_FOLLOWUP', 'FOLLOW_UP', audit.id, `${audit.auditNumber} -> ${status}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true, audit });
  });

  // IPCN / Admin Verification endpoint
  app.patch('/api/audits/:id/verify-followup', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const audit = db.audits.find((a) => a.id === req.params.id);
    if (!audit) {
      return res.status(404).json({ ok: false, error: 'Data audit tidak ditemukan.' });
    }

    const approved = req.body?.approved !== false;
    const verificationNotes = sanitizeText(req.body?.verificationNotes, 1000);
    const now = new Date().toISOString();
    const nextStatus: FollowUpStatus = approved ? 'Selesai' : 'Dalam Proses';

    const history = Array.isArray(audit.followUp?.history) ? [...audit.followUp!.history!] : [];
    history.unshift({
      timestamp: now,
      actorName: actor.fullName,
      status: nextStatus,
      note: approved
        ? `Verifikasi IPCN disetujui. ${verificationNotes}`.trim()
        : `Verifikasi IPCN dikembalikan untuk perbaikan ulang. ${verificationNotes}`.trim(),
    });

    audit.followUpStatus = nextStatus;
    audit.updatedAt = now;
    audit.followUp = {
      id: audit.followUp?.id || `FU-${audit.id}`,
      auditId: audit.id,
      status: nextStatus,
      actionTaken: audit.followUp?.actionTaken || audit.repairNotes || '',
      picName: audit.followUp?.picName || audit.auditedStaffName,
      targetDate: audit.followUp?.targetDate || '',
      completedDate: approved ? now.slice(0, 10) : '',
      evidencePhotoDataUrl: audit.followUp?.evidencePhotoDataUrl || audit.repairPhotoDataUrl,
      verifiedBy: actor.fullName,
      verifiedAt: now,
      verificationNotes,
      updatedBy: actor.fullName,
      updatedAt: now,
      history: history.slice(0, 30),
    };

    appendLog(
      db,
      actor,
      approved ? 'VERIFY_FOLLOWUP_APPROVED' : 'VERIFY_FOLLOWUP_REJECTED',
      'FOLLOW_UP',
      audit.id,
      `${audit.auditNumber} — ${approved ? 'Terverifikasi Selesai' : 'Dikembalikan ke Dalam Proses'}`
    );
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true, audit });
  });

  // Delete audit
  app.delete('/api/audits/:id', requireAuth, requireRole(AUDITOR_AND_UP), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.audits.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Data audit tidak ditemukan.' });
    }
    const target = db.audits[idx];
    if (actor.role === 'auditor' && (target.auditorId !== actor.id || target.status !== 'Draft')) {
      return res.status(403).json({
        ok: false,
        error: 'Hanya Admin / Super Admin yang dapat menghapus audit terkirim. Auditor hanya dapat menghapus draft miliknya.',
      });
    }

    db.audits.splice(idx, 1);
    appendLog(db, actor, 'DELETE_AUDIT', 'AUDIT_HEADER', target.id, `Hapus audit ${target.auditNumber}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true });
  });

  // ==========================
  // ADMIN PANEL: USERS CRUD
  // ==========================
  app.post('/api/users', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const username = sanitizeText(req.body?.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const fullName = sanitizeText(req.body?.fullName, 100);
    const requestedRole: UserRole = VALID_ROLES.includes(req.body?.role) ? req.body.role : 'viewer';
    const unit = sanitizeText(req.body?.unit, 80) || 'Komite PPI';
    const email = sanitizeText(req.body?.email, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (requestedRole === 'super_admin' && actor.role !== 'super_admin') {
      return res.status(403).json({ ok: false, error: 'Hanya Super Admin yang dapat membuat akun Super Admin.' });
    }
    if (!username || username.length < 3) {
      return res.status(400).json({ ok: false, error: 'Username minimal 3 karakter.' });
    }
    if (!fullName) {
      return res.status(400).json({ ok: false, error: 'Nama lengkap wajib diisi.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ ok: false, error: 'Password minimal 6 karakter.' });
    }
    if (db.users.some((u) => u.username.toLowerCase() === username)) {
      return res.status(409).json({ ok: false, error: 'Username sudah terdaftar.' });
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: `USR-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      username,
      fullName,
      role: requestedRole,
      unit,
      email,
      active: req.body?.active !== false,
      createdAt: new Date().toISOString(),
      authProvider: 'password',
      passwordHash: hash,
      passwordSalt: salt,
    };

    db.users.push(newUser);
    appendLog(db, actor, 'CREATE_USER', 'USERS', newUser.id, `Tambah pengguna ${username} (${requestedRole})`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.status(201).json({ ok: true, user: sanitizeUser(newUser) });
  });

  app.put('/api/users/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });

    const newRole: UserRole = VALID_ROLES.includes(req.body?.role) ? req.body.role : user.role;
    const newActive = typeof req.body?.active === 'boolean' ? req.body.active : user.active;

    if ((user.role === 'super_admin' || newRole === 'super_admin') && actor.role !== 'super_admin') {
      return res.status(403).json({ ok: false, error: 'Hanya Super Admin yang dapat mengubah akun Super Admin.' });
    }

    const otherActiveAdmins = db.users.filter((u) => u.id !== user.id && isAdminRole(u.role) && u.active);
    if (isAdminRole(user.role) && (!isAdminRole(newRole) || !newActive) && otherActiveAdmins.length === 0) {
      return res.status(400).json({ ok: false, error: 'Minimal satu akun Admin / Super Admin aktif harus dipertahankan.' });
    }

    const rawNewUsername =
      typeof req.body?.username === 'string'
        ? sanitizeText(req.body.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '')
        : '';
    if (rawNewUsername && rawNewUsername !== user.username.toLowerCase()) {
      if (rawNewUsername.length < 3) {
        return res.status(400).json({ ok: false, error: 'Username minimal 3 karakter.' });
      }
      if (db.users.some((u) => u.id !== user.id && u.username.toLowerCase() === rawNewUsername)) {
        return res.status(409).json({ ok: false, error: 'Username sudah terdaftar pada akun lain.' });
      }
      user.username = rawNewUsername;
    }

    user.fullName = sanitizeText(req.body?.fullName, 100) || user.fullName;
    user.unit = sanitizeText(req.body?.unit, 80) || user.unit;
    user.email = sanitizeText(req.body?.email, 120);
    user.role = newRole;
    user.active = newActive;

    appendLog(db, actor, 'UPDATE_USER', 'USERS', user.id, `Perbarui akun ${user.username} (${user.role}, aktif: ${user.active})`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true, user: sanitizeUser(user) });
  });

  app.post('/api/users/:id/reset-password', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });

    if (user.role === 'super_admin' && actor.role !== 'super_admin') {
      return res.status(403).json({ ok: false, error: 'Hanya Super Admin yang dapat mereset kredensial Super Admin.' });
    }

    const newUsername =
      typeof req.body?.newUsername === 'string'
        ? sanitizeText(req.body.newUsername, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '')
        : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!newUsername && !newPassword) {
      return res.status(400).json({ ok: false, error: 'Isi username baru atau password baru.' });
    }

    const changes: string[] = [];
    if (newUsername && newUsername !== user.username.toLowerCase()) {
      if (newUsername.length < 3) {
        return res.status(400).json({ ok: false, error: 'Username baru minimal 3 karakter.' });
      }
      if (db.users.some((u) => u.id !== user.id && u.username.toLowerCase() === newUsername)) {
        return res.status(409).json({ ok: false, error: 'Username baru sudah digunakan oleh akun lain.' });
      }
      user.username = newUsername;
      changes.push(`username -> ${newUsername}`);
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ ok: false, error: 'Password baru minimal 6 karakter.' });
      }
      const { hash, salt } = hashPassword(newPassword);
      user.passwordHash = hash;
      user.passwordSalt = salt;
      changes.push('password direset');
    }

    revokeSessionsByUserId(user.id, req.authToken);

    appendLog(db, actor, 'RESET_CREDENTIALS', 'USERS', user.id, `Reset kredensial ${user.username}: ${changes.join(', ')}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true, user: sanitizeUser(user) });
  });

  app.delete('/api/users/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });
    const target = db.users[idx];

    if (target.id === actor.id) {
      return res.status(400).json({ ok: false, error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
    }
    if (target.role === 'super_admin' && actor.role !== 'super_admin') {
      return res.status(403).json({ ok: false, error: 'Hanya Super Admin yang dapat menghapus akun Super Admin.' });
    }
    if (isAdminRole(target.role) && db.users.filter((u) => isAdminRole(u.role) && u.active).length <= 1) {
      return res.status(400).json({ ok: false, error: 'Minimal satu akun Admin / Super Admin aktif harus dipertahankan.' });
    }

    db.users.splice(idx, 1);
    revokeSessionsByUserId(target.id);
    appendLog(db, actor, 'DELETE_USER', 'USERS', target.id, `Hapus akun ${target.username}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);

    res.json({ ok: true });
  });

  // ==========================
  // MASTER UNITS CRUD
  // ==========================
  app.post('/api/master/units', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const name = sanitizeText(req.body?.name, 80);
    const code = sanitizeText(req.body?.code, 20).toUpperCase() || name.slice(0, 6).toUpperCase().replace(/\s+/g, '');
    if (!name) return res.status(400).json({ ok: false, error: 'Nama unit wajib diisi.' });
    if (db.units.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ ok: false, error: 'Nama unit sudah ada.' });
    }

    const unit: MasterUnit = {
      id: `UNIT-${Date.now().toString().slice(-6)}`,
      code,
      name,
      unitType: sanitizeText(req.body?.unitType, 60) || 'Rawat Inap',
      floorOrArea: sanitizeText(req.body?.floorOrArea, 100),
      picName: sanitizeText(req.body?.picName, 100),
      active: req.body?.active !== false,
    };
    db.units.push(unit);
    appendLog(db, actor, 'CREATE_UNIT', 'UNITS', unit.id, `Tambah unit ${unit.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.status(201).json({ ok: true, unit });
  });

  app.put('/api/master/units/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const unit = db.units.find((u) => u.id === req.params.id);
    if (!unit) return res.status(404).json({ ok: false, error: 'Unit tidak ditemukan.' });

    unit.code = sanitizeText(req.body?.code, 20).toUpperCase() || unit.code;
    unit.name = sanitizeText(req.body?.name, 80) || unit.name;
    unit.unitType = sanitizeText(req.body?.unitType, 60) || unit.unitType || 'Layanan Klinis';
    unit.floorOrArea = sanitizeText(req.body?.floorOrArea, 100);
    unit.picName = sanitizeText(req.body?.picName, 100);
    if (typeof req.body?.active === 'boolean') unit.active = req.body.active;

    appendLog(db, actor, 'UPDATE_UNIT', 'UNITS', unit.id, `Perbarui unit ${unit.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true, unit });
  });

  app.delete('/api/master/units/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.units.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Unit tidak ditemukan.' });
    const [removed] = db.units.splice(idx, 1);
    appendLog(db, actor, 'DELETE_UNIT', 'UNITS', removed.id, `Hapus unit ${removed.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true });
  });

  // ==========================
  // MASTER CATEGORIES CRUD
  // ==========================
  app.post('/api/master/categories', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const name = sanitizeText(req.body?.name, 80);
    const code = sanitizeText(req.body?.code, 20).toUpperCase() || name.slice(0, 8).toUpperCase().replace(/\s+/g, '');
    if (!name) return res.status(400).json({ ok: false, error: 'Nama kategori audit wajib diisi.' });
    if (db.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ ok: false, error: 'Kategori audit sudah ada.' });
    }

    const category: MasterCategory = {
      id: `CAT-${Date.now().toString().slice(-6)}`,
      code,
      name,
      description: sanitizeText(req.body?.description, 300),
      active: req.body?.active !== false,
    };
    db.categories.push(category);
    appendLog(db, actor, 'CREATE_CATEGORY', 'CATEGORIES', category.id, `Tambah kategori ${category.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.status(201).json({ ok: true, category });
  });

  app.put('/api/master/categories/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const category = db.categories.find((c) => c.id === req.params.id);
    if (!category) return res.status(404).json({ ok: false, error: 'Kategori tidak ditemukan.' });

    category.code = sanitizeText(req.body?.code, 20).toUpperCase() || category.code;
    category.name = sanitizeText(req.body?.name, 80) || category.name;
    category.description = sanitizeText(req.body?.description, 300);
    if (typeof req.body?.active === 'boolean') category.active = req.body.active;

    appendLog(db, actor, 'UPDATE_CATEGORY', 'CATEGORIES', category.id, `Perbarui kategori ${category.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true, category });
  });

  app.delete('/api/master/categories/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Kategori tidak ditemukan.' });
    const [removed] = db.categories.splice(idx, 1);
    appendLog(db, actor, 'DELETE_CATEGORY', 'CATEGORIES', removed.id, `Hapus kategori ${removed.name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true });
  });

  // ==========================
  // MASTER CHECKLIST CRUD
  // ==========================
  app.post('/api/master/checklists', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const categoryId = sanitizeText(req.body?.categoryId, 50);
    const question = sanitizeText(req.body?.question, 500);
    if (!db.categories.some((c) => c.id === categoryId)) {
      return res.status(400).json({ ok: false, error: 'Kategori pertanyaan wajib dipilih.' });
    }
    if (!question) {
      return res.status(400).json({ ok: false, error: 'Pertanyaan checklist wajib diisi.' });
    }

    const existingInCat = db.checklists.filter((c) => c.categoryId === categoryId);
    const item: MasterChecklistItem = {
      id: `CHK-${Date.now().toString().slice(-6)}`,
      categoryId,
      code: sanitizeText(req.body?.code, 20).toUpperCase() || `Q-${existingInCat.length + 1}`,
      question,
      standardRef: sanitizeText(req.body?.standardRef, 120) || 'Standar PPI RS',
      active: req.body?.active !== false,
      order: Number(req.body?.order) || existingInCat.length + 1,
    };
    db.checklists.push(item);
    appendLog(db, actor, 'CREATE_CHECKLIST', 'CHECKLIST', item.id, `Tambah pertanyaan ${item.code}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.status(201).json({ ok: true, checklist: item });
  });

  app.put('/api/master/checklists/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const item = db.checklists.find((c) => c.id === req.params.id);
    if (!item) return res.status(404).json({ ok: false, error: 'Checklist tidak ditemukan.' });

    if (req.body?.categoryId && db.categories.some((c) => c.id === req.body.categoryId)) {
      item.categoryId = req.body.categoryId;
    }
    item.code = sanitizeText(req.body?.code, 20).toUpperCase() || item.code;
    item.question = sanitizeText(req.body?.question, 500) || item.question;
    item.standardRef = sanitizeText(req.body?.standardRef, 120);
    if (typeof req.body?.active === 'boolean') item.active = req.body.active;
    if (Number.isFinite(Number(req.body?.order))) item.order = Number(req.body.order);

    appendLog(db, actor, 'UPDATE_CHECKLIST', 'CHECKLIST', item.id, `Perbarui pertanyaan ${item.code}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true, checklist: item });
  });

  app.delete('/api/master/checklists/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const idx = db.checklists.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Checklist tidak ditemukan.' });
    const [removed] = db.checklists.splice(idx, 1);
    appendLog(db, actor, 'DELETE_CHECKLIST', 'CHECKLIST', removed.id, `Hapus pertanyaan ${removed.code}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    res.json({ ok: true });
  });

  // ==========================
  // APP SETTINGS
  // ==========================
  app.put('/api/settings', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const actor = req.authUser!;
    const body = req.body ?? {};

    let nextGasUrl = db.settings.gasWebAppUrl;
    if (body.gasWebAppUrl !== undefined) {
      const gasCheck = normalizeSafeHttpUrl(String(body.gasWebAppUrl ?? ''), 2000);
      if (!gasCheck.ok) {
        return res.status(400).json({ ok: false, error: gasCheck.error });
      }
      nextGasUrl = gasCheck.value;
    }

    let nextSpreadsheetUrl = db.settings.spreadsheetUrl || '';
    if (body.spreadsheetUrl !== undefined) {
      const sheetCheck = normalizeSafeHttpUrl(String(body.spreadsheetUrl ?? ''), 2000);
      if (!sheetCheck.ok) {
        return res.status(400).json({ ok: false, error: sheetCheck.error });
      }
      nextSpreadsheetUrl = sheetCheck.value;
    }

    const gasUrlChanged = body.gasWebAppUrl !== undefined && nextGasUrl !== (db.settings.gasWebAppUrl || '');
    const requestedAutoSync =
      body.autoSyncGas !== undefined ? Boolean(body.autoSyncGas) : db.settings.autoSyncGas;
    const nextAutoSyncGas = requestedAutoSync && isValidGasExecUrlServer(nextGasUrl);

    db.settings = {
      ...db.settings,
      hospitalName: sanitizeText(body.hospitalName, 140) || db.settings.hospitalName,
      hospitalAddress: sanitizeText(body.hospitalAddress, 240) || db.settings.hospitalAddress,
      appName: sanitizeText(body.appName, 120) || db.settings.appName,
      logoDataUrl:
        body.logoDataUrl === ''
          ? ''
          : validateImageDataUrl(body.logoDataUrl, 2 * 1024 * 1024) || db.settings.logoDataUrl,
      auditPeriodLabel: sanitizeText(body.auditPeriodLabel, 80) || db.settings.auditPeriodLabel,
      auditPeriodStart: sanitizeText(body.auditPeriodStart, 20) || db.settings.auditPeriodStart,
      auditPeriodEnd: sanitizeText(body.auditPeriodEnd, 20) || db.settings.auditPeriodEnd,
      complianceTarget: Number.isFinite(Number(body.complianceTarget))
        ? Math.min(100, Math.max(50, Number(body.complianceTarget)))
        : db.settings.complianceTarget,
      gasWebAppUrl: nextGasUrl,
      spreadsheetName:
        body.spreadsheetName !== undefined
          ? sanitizeText(body.spreadsheetName, 120)
          : db.settings.spreadsheetName,
      spreadsheetUrl: nextSpreadsheetUrl,
      autoSyncGas: nextAutoSyncGas,
      documentPortalAccess:
        body.documentPortalAccess && typeof body.documentPortalAccess === 'object'
          ? {
              ...createDefaultDocumentPortalAccess(),
              ...(db.settings.documentPortalAccess ?? {}),
              allowAuditorUpload:
                body.documentPortalAccess.allowAuditorUpload !== undefined
                  ? Boolean(body.documentPortalAccess.allowAuditorUpload)
                  : db.settings.documentPortalAccess?.allowAuditorUpload ?? true,
              allowAuditorExport:
                body.documentPortalAccess.allowAuditorExport !== undefined
                  ? Boolean(body.documentPortalAccess.allowAuditorExport)
                  : db.settings.documentPortalAccess?.allowAuditorExport ?? true,
              allowViewerDownload:
                body.documentPortalAccess.allowViewerDownload !== undefined
                  ? Boolean(body.documentPortalAccess.allowViewerDownload)
                  : db.settings.documentPortalAccess?.allowViewerDownload ?? true,
              allowViewerExport:
                body.documentPortalAccess.allowViewerExport !== undefined
                  ? Boolean(body.documentPortalAccess.allowViewerExport)
                  : db.settings.documentPortalAccess?.allowViewerExport ?? false,
              requireCommitteeValidation:
                body.documentPortalAccess.requireCommitteeValidation !== undefined
                  ? Boolean(body.documentPortalAccess.requireCommitteeValidation)
                  : db.settings.documentPortalAccess?.requireCommitteeValidation ?? true,
              logAllDocumentViews:
                body.documentPortalAccess.logAllDocumentViews !== undefined
                  ? Boolean(body.documentPortalAccess.logAllDocumentViews)
                  : db.settings.documentPortalAccess?.logAllDocumentViews ?? true,
            }
          : db.settings.documentPortalAccess ?? createDefaultDocumentPortalAccess(),
      ...(gasUrlChanged
        ? {
            lastGasSyncStatus: 'idle' as const,
            lastGasSyncMessage: '',
          }
        : {}),
      updatedAt: Date.now(),
    };

    appendLog(db, actor, 'UPDATE_SETTINGS', 'SETTINGS', 'SETTINGS', 'Perbarui identitas RS, integrasi Sheets, dan hak akses portal PPI');
    saveDatabase(db);
    setSettingsCookie(req, res, db.settings);
    res.json({ ok: true, settings: db.settings });
  });

  // ==========================
  // ACTIVE SESSIONS MONITORING & FORCE LOGOUT
  // ==========================
  app.post('/api/sessions/heartbeat', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const sessionId = req.authSessionId || '';
    const currentPage = sanitizeText(req.body?.currentPage, 80) || 'Dashboard';

    if (sessionId) {
      const existing = db.activeSessions.find((s) => s.session_id === sessionId);
      const parsed = parseUserAgentDevice(String(req.headers['user-agent'] || ''));
      const now = new Date().toISOString();
      if (existing) {
        if (existing.status === 'Blocked') {
          return res.status(401).json({ ok: false, error: 'Sesi Anda telah diblokir oleh administrator.' });
        }
        existing.status = 'Online';
        existing.current_page = currentPage;
        existing.last_active_at = now;
        existing.device_os = parsed.deviceOs;
        existing.browser = parsed.browser;
      } else {
        registerActiveSession(db, sessionId, actor, req, currentPage);
      }
      saveDatabase(db);
    }

    const isAdmin = isAdminRole(actor.role);
    return res.json({
      ok: true,
      sessionId,
      activeSessions: isAdmin ? refreshSessionStatuses(db) : undefined,
    });
  });

  app.post('/api/sessions/:id/kick', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const session = db.activeSessions.find((s) => s.session_id === targetId);
    if (!session) {
      return res.status(404).json({ ok: false, error: 'Sesi tidak ditemukan.' });
    }
    if (targetId === req.authSessionId) {
      return res.status(400).json({ ok: false, error: 'Tidak dapat mengeluarkan sesi Anda sendiri yang sedang aktif. Gunakan tombol Logout.' });
    }

    revokeSessionId(targetId);
    session.status = 'Tidak Aktif';
    session.last_active_at = new Date().toISOString();
    appendLog(db, actor, 'KICK_SESSION', 'ACTIVE_SESSIONS', targetId, `Mengeluarkan sesi ${session.user_name} (${session.user_email})`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true, activeSessions: refreshSessionStatuses(db) });
  });

  app.post('/api/sessions/:id/block', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const session = db.activeSessions.find((s) => s.session_id === targetId);
    if (!session) {
      return res.status(404).json({ ok: false, error: 'Sesi tidak ditemukan.' });
    }
    if (targetId === req.authSessionId) {
      return res.status(400).json({ ok: false, error: 'Tidak dapat memblokir sesi Anda sendiri.' });
    }

    const blockedEmails = new Set((db.blockedEmails || []).map((e) => e.trim().toLowerCase()));
    const emailLower = (session.user_email || '').trim().toLowerCase();
    const willBlock = session.status !== 'Blocked';

    if (willBlock) {
      session.status = 'Blocked';
      revokeSessionId(targetId);
      if (emailLower) blockedEmails.add(emailLower);
      appendLog(db, actor, 'BLOCK_SESSION', 'ACTIVE_SESSIONS', targetId, `Memblokir sesi & akses ${session.user_name} (${session.user_email})`);
    } else {
      session.status = 'Tidak Aktif';
      if (emailLower) blockedEmails.delete(emailLower);
      appendLog(db, actor, 'UNBLOCK_SESSION', 'ACTIVE_SESSIONS', targetId, `Membuka blokir akses ${session.user_name} (${session.user_email})`);
    }

    db.blockedEmails = Array.from(blockedEmails);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true, blocked: willBlock, activeSessions: refreshSessionStatuses(db) });
  });

  app.delete('/api/sessions/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const idx = db.activeSessions.findIndex((s) => s.session_id === targetId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Catatan sesi tidak ditemukan.' });
    }
    if (targetId === req.authSessionId) {
      return res.status(400).json({ ok: false, error: 'Tidak dapat menghapus sesi Anda yang sedang aktif.' });
    }
    const [removed] = db.activeSessions.splice(idx, 1);
    revokeSessionId(targetId);
    appendLog(db, actor, 'DELETE_SESSION', 'ACTIVE_SESSIONS', targetId, `Menghapus riwayat sesi ${removed.user_name}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true, activeSessions: refreshSessionStatuses(db) });
  });

  // ==========================
  // DOCUMENT LOGS & SAVED DOCUMENTS PPI
  // ==========================
  app.post('/api/documents/logs', requireAuth, async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const body = req.body ?? {};

    const rawCategory = sanitizeText(body.document_category, 80) as DocumentCategory;
    const category: DocumentCategory = VALID_DOC_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'Laporan Audit Supervisi';

    const rawAction = sanitizeText(body.action_type, 60) as DocumentActionType;
    const actionType: DocumentActionType = VALID_DOC_ACTIONS.includes(rawAction)
      ? rawAction
      : 'Unduh File';

    const title = sanitizeText(body.document_title, 220);
    if (!title) {
      return res.status(400).json({ ok: false, error: 'Judul dokumen wajib diisi.' });
    }

    const rawUrl = typeof body.file_url_or_payload === 'string' ? body.file_url_or_payload.trim() : '';
    let safeUrl = '';
    if (rawUrl) {
      const check = normalizeSafeHttpUrl(rawUrl, 2000);
      if (!check.ok) {
        return res.status(400).json({ ok: false, error: check.error });
      }
      safeUrl = check.value;
    }

    const parsedDevice = parseUserAgentDevice(String(req.headers['user-agent'] || ''));
    const entry: DocumentLogRecord = {
      log_id: `DOCLOG-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      timestamp: new Date().toISOString(),
      user_name: actor.fullName || actor.username,
      user_email: actor.email || `${actor.username}@mayapadahospital.com`,
      role: mapUserRoleToSessionRole(actor.role),
      unit_name: sanitizeText(body.unit_name, 80) || actor.unit || 'Komite PPI',
      device_info: `${parsedDevice.deviceOs} · ${parsedDevice.browser}`,
      document_category: category,
      action_type: actionType,
      doc_number: sanitizeText(body.doc_number, 80) || undefined,
      document_title: title,
      document_metadata: sanitizeText(body.document_metadata, 260) || `${actionType} · ${category}`,
      compliance_or_status: sanitizeText(body.compliance_or_status, 80) || 'Terverifikasi',
      file_url_or_payload: safeUrl,
    };

    db.documentLogs.unshift(entry);
    if (db.documentLogs.length > 500) {
      db.documentLogs = db.documentLogs.slice(0, 500);
    }
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.status(201).json({ ok: true, log: entry });
  });

  app.delete('/api/documents/logs/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const idx = db.documentLogs.findIndex((l) => l.log_id === targetId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Log aktivitas dokumen tidak ditemukan.' });
    }
    const [removed] = db.documentLogs.splice(idx, 1);
    appendLog(db, actor, 'DELETE_DOCUMENT_LOG', 'DOCUMENT_LOGS', targetId, `Menghapus log dokumen "${removed.document_title}"`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true });
  });

  app.post('/api/documents/saved', requireAuth, requireRole(AUDITOR_AND_UP), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const body = req.body ?? {};
    const portalAccess = db.settings.documentPortalAccess ?? createDefaultDocumentPortalAccess();

    if (actor.role === 'auditor' && !portalAccess.allowAuditorUpload) {
      return res.status(403).json({
        ok: false,
        error: 'Izin unggah dokumen untuk peran Auditor / Kepala Unit sedang dinonaktifkan oleh Admin Komite PPI.',
      });
    }

    const docNumber = sanitizeText(body.doc_number, 80);
    const docTitle = sanitizeText(body.doc_title, 220);
    if (!docTitle) {
      return res.status(400).json({ ok: false, error: 'Judul dokumen PPI wajib diisi.' });
    }

    const rawCategory = sanitizeText(body.category, 80) as DocumentCategory;
    const category: DocumentCategory = VALID_DOC_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'SPO / SOP';

    const rawFormat = sanitizeText(body.file_format, 10).toUpperCase() as SavedDocumentFormat;
    const fileFormat: SavedDocumentFormat = VALID_DOC_FORMATS.includes(rawFormat) ? rawFormat : 'PDF';

    const rawStatus = sanitizeText(body.validation_status, 30) as DocumentValidationStatus;
    const validationStatus: DocumentValidationStatus =
      isAdminRole(actor.role) && VALID_DOC_STATUSES.includes(rawStatus)
        ? rawStatus
        : portalAccess.requireCommitteeValidation
        ? 'Menunggu'
        : 'Disetujui';

    const rawDriveUrl = typeof body.drive_url === 'string' ? body.drive_url.trim() : '';
    let safeDriveUrl = '';
    if (rawDriveUrl) {
      const check = normalizeSafeHttpUrl(rawDriveUrl, 2000);
      if (!check.ok) {
        return res.status(400).json({ ok: false, error: check.error });
      }
      safeDriveUrl = check.value;
    }

    const now = new Date().toISOString();
    const unitOwner = sanitizeText(body.unit_owner, 80) || actor.unit || 'Komite PPI';
    const notes = sanitizeText(body.notes, 400);

    const newDoc: SavedDocumentRecord = {
      doc_id: `DOC-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      doc_number: docNumber || `DOK/PPI/MHK/${String(db.savedDocuments.length + 1).padStart(3, '0')}/${new Date().getFullYear()}`,
      doc_title: docTitle,
      category,
      unit_owner: unitOwner,
      uploaded_by: actor.fullName || actor.username,
      updated_at: now,
      file_format: fileFormat,
      validation_status: validationStatus,
      drive_url: safeDriveUrl,
      notes: notes || undefined,
    };

    db.savedDocuments.unshift(newDoc);

    // Automatic audit trail in DOCUMENT_LOGS
    const parsedDevice = parseUserAgentDevice(String(req.headers['user-agent'] || ''));
    const autoLog: DocumentLogRecord = {
      log_id: `DOCLOG-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      timestamp: now,
      user_name: actor.fullName || actor.username,
      user_email: actor.email || `${actor.username}@mayapadahospital.com`,
      role: mapUserRoleToSessionRole(actor.role),
      unit_name: unitOwner,
      device_info: `${parsedDevice.deviceOs} · ${parsedDevice.browser}`,
      document_category: category,
      action_type: 'Unggah Dokumen',
      doc_number: newDoc.doc_number,
      document_title: docTitle,
      document_metadata: `No. ${newDoc.doc_number} · Format ${fileFormat}${notes ? ` · ${notes.slice(0, 80)}` : ''}`,
      compliance_or_status:
        validationStatus === 'Disetujui'
          ? 'Terverifikasi'
          : validationStatus === 'Revisi'
          ? 'Perlu Revisi'
          : 'Menunggu Review',
      file_url_or_payload: safeDriveUrl,
    };
    db.documentLogs.unshift(autoLog);

    appendLog(db, actor, 'CREATE_SAVED_DOCUMENT', 'SAVED_DOCUMENTS', newDoc.doc_id, `Unggah dokumen "${newDoc.doc_title}" (${newDoc.doc_number})`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.status(201).json({ ok: true, document: newDoc, log: autoLog });
  });

  app.put('/api/documents/saved/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const doc = db.savedDocuments.find((d) => d.doc_id === targetId);
    if (!doc) {
      return res.status(404).json({ ok: false, error: 'Dokumen tersimpan tidak ditemukan.' });
    }

    const body = req.body ?? {};
    const prevStatus = doc.validation_status;

    if (body.doc_number !== undefined) {
      const nextNum = sanitizeText(body.doc_number, 80);
      if (nextNum) doc.doc_number = nextNum;
    }
    if (body.doc_title !== undefined) {
      const nextTitle = sanitizeText(body.doc_title, 220);
      if (nextTitle) doc.doc_title = nextTitle;
    }
    if (body.category !== undefined && VALID_DOC_CATEGORIES.includes(body.category)) {
      doc.category = body.category;
    }
    if (body.unit_owner !== undefined) {
      const nextUnit = sanitizeText(body.unit_owner, 80);
      if (nextUnit) doc.unit_owner = nextUnit;
    }
    if (body.file_format !== undefined) {
      const fmt = sanitizeText(body.file_format, 10).toUpperCase() as SavedDocumentFormat;
      if (VALID_DOC_FORMATS.includes(fmt)) doc.file_format = fmt;
    }
    if (body.validation_status !== undefined && VALID_DOC_STATUSES.includes(body.validation_status)) {
      doc.validation_status = body.validation_status;
    }
    if (body.drive_url !== undefined) {
      const check = normalizeSafeHttpUrl(String(body.drive_url ?? ''), 2000);
      if (!check.ok) {
        return res.status(400).json({ ok: false, error: check.error });
      }
      doc.drive_url = check.value;
    }
    if (body.notes !== undefined) {
      doc.notes = sanitizeText(body.notes, 400) || undefined;
    }

    const now = new Date().toISOString();
    doc.updated_at = now;

    // Automatic audit trail in DOCUMENT_LOGS
    const parsedDevice = parseUserAgentDevice(String(req.headers['user-agent'] || ''));
    const actionType: DocumentActionType =
      doc.validation_status === 'Disetujui' && prevStatus !== 'Disetujui'
        ? 'Validasi Komite'
        : doc.validation_status === 'Revisi' || doc.category === 'SPO / SOP'
        ? 'Revisi SPO'
        : 'Validasi Komite';

    const autoLog: DocumentLogRecord = {
      log_id: `DOCLOG-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      timestamp: now,
      user_name: actor.fullName || actor.username,
      user_email: actor.email || `${actor.username}@mayapadahospital.com`,
      role: mapUserRoleToSessionRole(actor.role),
      unit_name: doc.unit_owner,
      device_info: `${parsedDevice.deviceOs} · ${parsedDevice.browser}`,
      document_category: doc.category,
      action_type: actionType,
      doc_number: doc.doc_number,
      document_title: doc.doc_title,
      document_metadata: `No. ${doc.doc_number} · Status: ${doc.validation_status} · Format ${doc.file_format}`,
      compliance_or_status:
        doc.validation_status === 'Disetujui'
          ? 'Terverifikasi'
          : doc.validation_status === 'Revisi'
          ? 'Perlu Revisi'
          : 'Menunggu Review',
      file_url_or_payload: doc.drive_url,
    };
    db.documentLogs.unshift(autoLog);

    appendLog(db, actor, 'UPDATE_SAVED_DOCUMENT', 'SAVED_DOCUMENTS', doc.doc_id, `Memperbarui dokumen "${doc.doc_title}" -> ${doc.validation_status}`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true, document: doc, log: autoLog });
  });

  app.delete('/api/documents/saved/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const targetId = String(req.params.id || '').trim();
    const idx = db.savedDocuments.findIndex((d) => d.doc_id === targetId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Dokumen tersimpan tidak ditemukan.' });
    }
    const [removed] = db.savedDocuments.splice(idx, 1);
    appendLog(db, actor, 'DELETE_SAVED_DOCUMENT', 'SAVED_DOCUMENTS', targetId, `Menghapus dokumen "${removed.doc_title}"`);
    saveDatabase(db);
    await triggerAutoSyncIfEnabled(db, actor);
    return res.json({ ok: true });
  });

  // ==========================
  // GOOGLE SHEETS SYNC PROXY
  // ==========================
  app.post('/api/gas/sync', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = loadDatabase();
    const actor = req.authUser!;
    const action = req.body?.action;
    if (!['test', 'init', 'push', 'pull', 'pull_all'].includes(action)) {
      return res.status(400).json({ ok: false, error: 'Aksi sinkronisasi tidak valid.' });
    }

    const urlToUse =
      sanitizeText(req.body?.webAppUrl, 2000) ||
      db.settings.gasWebAppUrl ||
      (process.env.GAS_WEB_APP_URL ?? '').trim();
    if (!urlToUse) {
      return res.status(400).json({ ok: false, error: 'URL Web App Google Apps Script belum diisi.' });
    }

    if (req.body?.spreadsheetName !== undefined) {
      const incomingName = sanitizeText(req.body.spreadsheetName, 120);
      if (incomingName) db.settings.spreadsheetName = incomingName;
    }
    if (req.body?.spreadsheetUrl !== undefined) {
      const incomingSheet = normalizeSafeHttpUrl(String(req.body.spreadsheetUrl ?? ''), 2000);
      if (incomingSheet.ok && incomingSheet.value) {
        db.settings.spreadsheetUrl = incomingSheet.value;
      }
    }
    if (req.body?.autoSyncGas !== undefined) {
      db.settings.autoSyncGas = Boolean(req.body.autoSyncGas);
    }

    const result = await syncToGas(urlToUse, action, actor, db);
    const now = new Date().toISOString();

    if (result?.ok) {
      const normalizedGas = normalizeSafeHttpUrl(urlToUse, 2000);
      db.settings.gasWebAppUrl = normalizedGas.ok ? normalizedGas.value : urlToUse;
      db.settings.lastGasSyncAt = now;
      db.settings.lastGasSyncStatus = 'success';
      if (typeof result.spreadsheetName === 'string' && result.spreadsheetName.trim()) {
        db.settings.spreadsheetName = sanitizeText(result.spreadsheetName, 120);
      }
      if (typeof result.spreadsheetUrl === 'string' && result.spreadsheetUrl.trim()) {
        const validSheetUrl = validateSpreadsheetUrl(result.spreadsheetUrl);
        if (validSheetUrl) db.settings.spreadsheetUrl = validSheetUrl;
      }
      const syncMsg = String(result.message || `Aksi ${action} berhasil.`);
      db.settings.lastGasSyncMessage = syncMsg;
      db.settings.updatedAt = Date.now();

      if ((action === 'pull' || action === 'pull_all') && result.data) {
        if (Array.isArray(result.data.units) && result.data.units.length > 0) db.units = result.data.units;
        if (Array.isArray(result.data.categories) && result.data.categories.length > 0)
          db.categories = result.data.categories;
        if (Array.isArray(result.data.checklists) && result.data.checklists.length > 0)
          db.checklists = result.data.checklists;
        if (Array.isArray(result.data.audits)) db.audits = result.data.audits;
        if (Array.isArray(result.data.activeSessions) && result.data.activeSessions.length > 0)
          db.activeSessions = result.data.activeSessions;
        if (Array.isArray(result.data.documentLogs) && result.data.documentLogs.length > 0)
          db.documentLogs = result.data.documentLogs;
        if (Array.isArray(result.data.savedDocuments) && result.data.savedDocuments.length > 0)
          db.savedDocuments = result.data.savedDocuments;
      }

      appendLog(db, actor, `GAS_${String(action).toUpperCase()}`, 'GOOGLE_SHEETS', 'SYNC', syncMsg);
      saveDatabase(db);
      setSettingsCookie(req, res, db.settings);
      return res.json({
        ok: true,
        message: db.settings.lastGasSyncMessage,
        result,
        state: buildPublicState(db, actor),
      });
    }

    db.settings.lastGasSyncAt = now;
    db.settings.lastGasSyncStatus = 'error';
    db.settings.lastGasSyncMessage = result?.error || 'Sinkronisasi gagal.';
    db.settings.updatedAt = Date.now();
    saveDatabase(db);
    setSettingsCookie(req, res, db.settings);
    return res.status(502).json({ ok: false, error: db.settings.lastGasSyncMessage });
  });

  // Expose modular Google Apps Script source files for Admin viewing & ZIP download
  app.get('/api/gas/files', requireAuth, requireRole(ADMIN_ROLES), (_req: AuthedRequest, res) => {
    const candidateDirs = [
      path.resolve(PROJECT_ROOT, 'google-apps-script'),
      path.resolve(process.cwd(), 'google-apps-script'),
    ];
    const gasDir = candidateDirs.find((d) => fs.existsSync(d)) || candidateDirs[0];
    const expectedFiles = ['Code.gs', 'Index.html', 'Style.html', 'JavaScript.html'];
    const files = expectedFiles.map((fileName) => {
      const fullPath = path.resolve(gasDir, fileName);
      if (!fullPath.startsWith(gasDir + path.sep) || !fs.existsSync(fullPath)) {
        return { name: fileName, content: '' };
      }
      return {
        name: fileName,
        content: fs.readFileSync(fullPath, 'utf-8'),
      };
    });
    res.json({ ok: true, files });
  });

  // Clean JSON 404 for unknown /api/* paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
  });

  return app;
}

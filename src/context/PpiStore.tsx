import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveSessionRecord,
  AppSettings,
  AuditRecord,
  DocumentActionType,
  DocumentCategory,
  DocumentLogRecord,
  FullAppState,
  NavFilterPreset,
  NavPage,
  PeriodFilterMode,
  SavedDocumentRecord,
  UserAccount,
} from '../types/ppi';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { firebaseAuth, signInWithGooglePopup, signOutGoogleAuth } from '../services/googleAuth';
import {
  deleteAuditFromFirestore,
  deleteSavedDocumentFromFirestore,
  fetchPermanentCloudData,
  isFirebaseVerifiedUser,
  saveAppSettingsToFirestore,
  saveAuditToFirestore,
  saveDocumentLogToFirestore,
  saveSavedDocumentToFirestore,
} from '../services/firestoreSync';
import {
  loadPermanentLocalVault,
  savePermanentLocalVault,
} from '../services/permanentVault';

const NAV_PAGE_LABELS: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  input_audit: 'Input Audit Supervisi',
  data_audit: 'Data Audit',
  rekapitulasi: 'Rekapitulasi Audit',
  monitoring: 'Monitoring Kepatuhan',
  analisis_temuan: 'Analisis Temuan',
  evaluasi_tl: 'Evaluasi & Tindak Lanjut',
  manajemen_unit: 'Manajemen Unit',
  laporan: 'Laporan',
  monitor_dokumen: 'Monitor & Dokumen PPI',
  pengaturan: 'Admin & Pengaturan',
  panduan: 'Panduan',
};

export const ACTIVE_GAS_URL_STORAGE_KEY = 'mhk_ppi_active_gas_url';

export function isValidGasExecUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  return trimmed.startsWith('https://script.google.com/macros/s/') && trimmed.endsWith('/exec');
}

function readStoredActiveGasUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(ACTIVE_GAS_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

function writeStoredActiveGasUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = url.trim();
    if (cleaned) {
      window.localStorage.setItem(ACTIVE_GAS_URL_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(ACTIVE_GAS_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export interface ToastNotice {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AuthStatusInfo {
  loading: boolean;
  needsInitialSetup: boolean;
  googleAuthEnabled: boolean;
  pinAuthEnabled: boolean;
  hasStaffAccounts: boolean;
  hospitalName: string;
  appName: string;
  logoDataUrl: string;
}

export interface PinLoginResult {
  ok: boolean;
  error?: string;
  code?: string;
  retryAfterSeconds?: number;
  lockedUntil?: number;
  remainingAttempts?: number;
}

export interface LogDocumentActivityInput {
  document_category: DocumentCategory;
  action_type: DocumentActionType;
  doc_number?: string;
  document_title: string;
  document_metadata?: string;
  compliance_or_status?: string;
  unit_name?: string;
  file_url_or_payload?: string;
}

interface PpiContextValue {
  authStatus: AuthStatusInfo;
  currentUser: UserAccount | null;
  currentSessionId: string | null;
  state: FullAppState | null;
  filteredAudits: AuditRecord[];
  availableYears: string[];
  selectedYear: string;
  periodFilter: PeriodFilterMode;
  nextAuditNumber: string;
  loadingState: boolean;
  syncingGas: boolean;
  activeGasUrl: string;
  activePage: NavPage;
  editingAudit: AuditRecord | null;
  navFilterPreset: NavFilterPreset | null;
  smartSearchOpen: boolean;
  toasts: ToastNotice[];
  setSelectedYear: (year: string) => void;
  setPeriodFilter: (mode: PeriodFilterMode) => void;
  setActivePage: (page: NavPage) => void;
  navigateWithFilter: (page: NavPage, preset?: NavFilterPreset | null) => void;
  clearNavFilterPreset: () => void;
  setEditingAudit: (audit: AuditRecord | null) => void;
  setSmartSearchOpen: (open: boolean) => void;
  setActiveGasUrl: (url: string) => void;
  updateCurrentUser: (user: UserAccount) => void;
  updateSettingsLocal: (settings: AppSettings) => void;
  setActiveSessionsLocal: (sessions: ActiveSessionRecord[]) => void;
  replaceStateLocal: (nextState: FullAppState) => void;
  logDocumentActivity: (entry: LogDocumentActivityInput) => Promise<void>;
  notify: (type: ToastNotice['type'], message: string) => void;
  dismissToast: (id: string) => void;
  refreshState: () => Promise<void>;
  triggerQuickSync: () => Promise<void>;
  bootstrapAdmin: (payload: {
    username: string;
    fullName: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  loginWithPin: (pin: string) => Promise<PinLoginResult>;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  apiFetch: <T = Record<string, unknown>>(
    path: string,
    options?: RequestInit
  ) => Promise<{ ok: boolean; data?: T; error?: string }>;
  getNextAuditNumberForDate: (dateStr: string) => Promise<string>;
}

const PpiContext = createContext<PpiContextValue | null>(null);

export const PpiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const tokenRef = useRef<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusInfo>({
    loading: true,
    needsInitialSetup: false,
    googleAuthEnabled: true,
    pinAuthEnabled: true,
    hasStaffAccounts: false,
    hospitalName: 'Mayapada Hospital Kuningan',
    appName: 'Dashboard Audit Supervisi PPI',
    logoDataUrl: '',
  });
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const currentUserRef = useRef<UserAccount | null>(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const [state, setState] = useState<FullAppState | null>(null);
  const [nextAuditNumber, setNextAuditNumber] = useState<string>('');
  const [loadingState, setLoadingState] = useState(false);
  const [syncingGas, setSyncingGas] = useState(false);
  const [activeGasUrl, setActiveGasUrlState] = useState<string>(() => readStoredActiveGasUrl());
  const activeGasUrlRef = useRef<string>(activeGasUrl);
  const [activePage, setActivePageState] = useState<NavPage>('dashboard');
  const activePageRef = useRef<NavPage>('dashboard');
  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);

  const setActiveGasUrl = useCallback((url: string) => {
    const cleaned = url.trim();
    activeGasUrlRef.current = cleaned;
    setActiveGasUrlState(cleaned);
    writeStoredActiveGasUrl(cleaned);
  }, []);
  const [editingAudit, setEditingAudit] = useState<AuditRecord | null>(null);
  const [navFilterPreset, setNavFilterPreset] = useState<NavFilterPreset | null>(null);
  const [smartSearchOpen, setSmartSearchOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterMode>('all');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const hydratedCloudOnceRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (fbUser) => {
      setFirebaseUser(fbUser);
      setFirebaseAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const setActivePage = useCallback((page: NavPage) => {
    setActivePageState(page);
  }, []);

  const navigateWithFilter = useCallback((page: NavPage, preset: NavFilterPreset | null = null) => {
    setNavFilterPreset(preset);
    setActivePageState(page);
  }, []);

  const clearNavFilterPreset = useCallback(() => {
    setNavFilterPreset(null);
  }, []);

  const notify = useCallback((type: ToastNotice['type'], message: string) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const apiFetch = useCallback(
    async <T = Record<string, unknown>>(
      path: string,
      options: RequestInit = {}
    ): Promise<{ ok: boolean; data?: T; error?: string }> => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(options.headers as Record<string, string> | undefined),
        };
        if (tokenRef.current) {
          headers.Authorization = `Bearer ${tokenRef.current}`;
        }
        const res = await fetch(path, {
          ...options,
          credentials: 'include',
          headers,
        });
        const json = await res.json().catch(() => ({}));
        const isAuthEndpoint = path.startsWith('/api/auth/');
        if (res.status === 401 && !isAuthEndpoint && (tokenRef.current || currentUserRef.current)) {
          tokenRef.current = null;
          setCurrentUser(null);
          setCurrentSessionId(null);
          setState(null);
          notify('error', json.error || 'Sesi berakhir. Silakan login kembali.');
          return { ok: false, error: json.error || 'Unauthorized' };
        }
        if (!res.ok || json.ok === false) {
          return { ok: false, data: json as T, error: json.error || `Permintaan gagal (${res.status}).` };
        }

        // Write-through permanent cloud persistence (Firebase Firestore) for every successful mutation
        const method = (options.method || 'GET').toUpperCase();
        if (method !== 'GET' && isFirebaseVerifiedUser()) {
          if (
            (path === '/api/audits' ||
              /^\/api\/audits\/[^/]+(\/followup|\/verify-followup)?$/.test(path)) &&
            json.audit
          ) {
            void saveAuditToFirestore(json.audit as AuditRecord).catch((err) =>
              console.warn('Firestore audit sync warning:', err)
            );
          } else if (method === 'DELETE' && /^\/api\/audits\/[^/]+$/.test(path)) {
            const auditId = decodeURIComponent(path.split('/').pop() || '');
            if (auditId) {
              void deleteAuditFromFirestore(auditId).catch((err) =>
                console.warn('Firestore audit delete warning:', err)
              );
            }
          } else if (
            (path === '/api/documents/saved' || /^\/api\/documents\/saved\/[^/]+$/.test(path)) &&
            json.document
          ) {
            void saveSavedDocumentToFirestore(json.document as SavedDocumentRecord).catch((err) =>
              console.warn('Firestore document sync warning:', err)
            );
          } else if (method === 'DELETE' && /^\/api\/documents\/saved\/[^/]+$/.test(path)) {
            const docId = decodeURIComponent(path.split('/').pop() || '');
            if (docId) {
              void deleteSavedDocumentFromFirestore(docId).catch((err) =>
                console.warn('Firestore document delete warning:', err)
              );
            }
          } else if (path === '/api/settings' && method === 'PUT' && json.settings) {
            void saveAppSettingsToFirestore(json.settings as AppSettings).catch((err) =>
              console.warn('Firestore settings sync warning:', err)
            );
          }
        }

        return { ok: true, data: json as T };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal terhubung ke server.',
        };
      }
    },
    [notify]
  );

  const mergeIncomingState = useCallback((incoming: FullAppState) => {
    const storedUrl = activeGasUrlRef.current;
    const serverUrl = (incoming.settings?.gasWebAppUrl || '').trim();
    // Hydrate localStorage activeGasUrl once if empty and server already has a saved URL
    if (!storedUrl && serverUrl) {
      activeGasUrlRef.current = serverUrl;
      setActiveGasUrlState(serverUrl);
      writeStoredActiveGasUrl(serverUrl);
    }

    let effectiveSettings: AppSettings = incoming.settings;
    setState((prev) => {
      const prevTs = prev?.settings?.updatedAt ?? 0;
      const nextTs = incoming.settings?.updatedAt ?? 0;
      const baseSettings = prev && prevTs > nextTs ? prev.settings : incoming.settings;
      const resolvedGasUrl = activeGasUrlRef.current || (baseSettings?.gasWebAppUrl || '').trim();
      effectiveSettings = {
        ...baseSettings,
        gasWebAppUrl: resolvedGasUrl,
      };
      return { ...incoming, settings: effectiveSettings };
    });
    if (effectiveSettings) {
      setAuthStatus((prev) => ({
        ...prev,
        hospitalName: effectiveSettings.hospitalName,
        appName: effectiveSettings.appName,
        logoDataUrl: effectiveSettings.logoDataUrl,
      }));
    }
    // Always mirror latest unified records to zero-expiry IndexedDB permanent vault
    void savePermanentLocalVault({
      audits: incoming.audits || [],
      savedDocuments: incoming.savedDocuments || [],
      documentLogs: incoming.documentLogs || [],
    });
  }, []);

  const refreshState = useCallback(async () => {
    setLoadingState(true);
    const res = await apiFetch<{ ok: true; data: FullAppState; nextAuditNumber: string }>('/api/state');
    if (!res.ok || !res.data) {
      setLoadingState(false);
      if (res.error) notify('error', res.error);
      return;
    }

    let finalState = res.data.data;
    let finalNextAuditNumber = res.data.nextAuditNumber || '';

    // Reconcile against permanent Firebase Firestore & durable local IndexedDB vault
    // so data entered on prior days is permanently restored even after server container restarts
    try {
      const [cloudData, localVault] = await Promise.all([
        isFirebaseVerifiedUser()
          ? fetchPermanentCloudData().catch((err) => {
              console.warn('Firestore fetch warning:', err);
              return null;
            })
          : Promise.resolve(null),
        loadPermanentLocalVault().catch(() => null),
      ]);

      const serverAuditMap = new Map(finalState.audits.map((a) => [a.id, a]));
      const serverDocMap = new Map((finalState.savedDocuments || []).map((d) => [d.doc_id, d]));
      const serverLogMap = new Map((finalState.documentLogs || []).map((l) => [l.log_id, l]));

      const missingAudits: AuditRecord[] = [];
      const missingDocs: SavedDocumentRecord[] = [];
      const missingLogs: DocumentLogRecord[] = [];
      const seenMissingAuditIds = new Set<string>();
      const seenMissingDocIds = new Set<string>();
      const seenMissingLogIds = new Set<string>();

      const collectFromSource = (src: {
        audits?: AuditRecord[];
        savedDocuments?: SavedDocumentRecord[];
        documentLogs?: DocumentLogRecord[];
      } | null) => {
        if (!src) return;
        for (const a of src.audits || []) {
          if (!a?.id || seenMissingAuditIds.has(a.id)) continue;
          const srv = serverAuditMap.get(a.id);
          if (!srv || new Date(a.updatedAt || 0).getTime() > new Date(srv.updatedAt || 0).getTime()) {
            missingAudits.push(a);
            seenMissingAuditIds.add(a.id);
          }
        }
        for (const d of src.savedDocuments || []) {
          if (!d?.doc_id || seenMissingDocIds.has(d.doc_id) || serverDocMap.has(d.doc_id)) continue;
          missingDocs.push(d);
          seenMissingDocIds.add(d.doc_id);
        }
        for (const l of src.documentLogs || []) {
          if (!l?.log_id || seenMissingLogIds.has(l.log_id) || serverLogMap.has(l.log_id)) continue;
          missingLogs.push(l);
          seenMissingLogIds.add(l.log_id);
        }
      };

      // Priority: Cloud Firestore first, then IndexedDB permanent vault
      collectFromSource(cloudData);
      collectFromSource(localVault);

      if (missingAudits.length > 0 || missingDocs.length > 0 || missingLogs.length > 0) {
        const hydrateRes = await apiFetch<{
          ok: true;
          restoredCount: number;
          data: FullAppState;
          nextAuditNumber: string;
        }>('/api/state/hydrate', {
          method: 'POST',
          body: JSON.stringify({
            audits: missingAudits,
            savedDocuments: missingDocs,
            documentLogs: missingLogs,
          }),
        });
        if (hydrateRes.ok && hydrateRes.data?.data) {
          finalState = hydrateRes.data.data;
          finalNextAuditNumber = hydrateRes.data.nextAuditNumber || finalNextAuditNumber;
        }
      }

      // Backfill any server records that are not yet backed up in Firestore (bounded to 15 per sync)
      if (cloudData && isFirebaseVerifiedUser()) {
        const cloudAuditIds = new Set(cloudData.audits.map((a) => a.id));
        const cloudDocIds = new Set(cloudData.savedDocuments.map((d) => d.doc_id));
        const toPushAudits = finalState.audits.filter((a) => !cloudAuditIds.has(a.id)).slice(0, 15);
        const toPushDocs = (finalState.savedDocuments || [])
          .filter((d) => !cloudDocIds.has(d.doc_id))
          .slice(0, 15);
        for (const auditItem of toPushAudits) {
          void saveAuditToFirestore(auditItem).catch(() => undefined);
        }
        for (const docItem of toPushDocs) {
          void saveSavedDocumentToFirestore(docItem).catch(() => undefined);
        }
      }
    } catch (err) {
      console.warn('Permanent sync reconciliation warning:', err);
    }

    setLoadingState(false);
    mergeIncomingState(finalState);
    setNextAuditNumber(finalNextAuditNumber);
  }, [apiFetch, mergeIncomingState, notify]);

  // Re-reconcile with Firestore once Firebase Auth finishes initializing for signed-in users
  useEffect(() => {
    if (firebaseAuthReady && firebaseUser?.emailVerified && currentUser && !hydratedCloudOnceRef.current) {
      hydratedCloudOnceRef.current = true;
      void refreshState();
    }
    if (!currentUser) {
      hydratedCloudOnceRef.current = false;
    }
  }, [firebaseAuthReady, firebaseUser, currentUser, refreshState]);

  const updateSettingsLocal = useCallback((settings: AppSettings) => {
    setState((prev) => (prev ? { ...prev, settings } : prev));
    setAuthStatus((prev) => ({
      ...prev,
      hospitalName: settings.hospitalName,
      appName: settings.appName,
      logoDataUrl: settings.logoDataUrl,
    }));
  }, []);

  const setActiveSessionsLocal = useCallback((sessions: ActiveSessionRecord[]) => {
    setState((prev) => (prev ? { ...prev, activeSessions: sessions } : prev));
  }, []);

  const replaceStateLocal = useCallback(
    (nextState: FullAppState) => {
      mergeIncomingState(nextState);
    },
    [mergeIncomingState]
  );

  const logDocumentActivity = useCallback(
    async (entry: LogDocumentActivityInput) => {
      if (!currentUserRef.current) return;
      const res = await apiFetch<{ ok: true; log: DocumentLogRecord }>('/api/documents/logs', {
        method: 'POST',
        body: JSON.stringify(entry),
      });
      if (res.ok && res.data?.log) {
        const created = res.data.log;
        if (isFirebaseVerifiedUser()) {
          void saveDocumentLogToFirestore(created).catch((err) =>
            console.warn('Firestore log sync warning:', err)
          );
        }
        setState((prev) => {
          if (!prev) return prev;
          const nextLogs = [created, ...(prev.documentLogs || [])].slice(0, 500);
          void savePermanentLocalVault({
            audits: prev.audits || [],
            savedDocuments: prev.savedDocuments || [],
            documentLogs: nextLogs,
          });
          return {
            ...prev,
            documentLogs: nextLogs,
          };
        });
      }
    },
    [apiFetch]
  );

  const loadAuthStatusAndRestoreSession = useCallback(async () => {
    try {
      const [statusRes, meRes] = await Promise.all([
        fetch('/api/auth/status', { credentials: 'include' }),
        fetch('/api/auth/me', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        }),
      ]);

      const statusJson = await statusRes.json().catch(() => ({}));
      let restoredUser: UserAccount | null = null;

      if (meRes.ok) {
        const meJson = await meRes.json().catch(() => ({}));
        if (meJson.ok && meJson.user) {
          if (typeof meJson.token === 'string' && meJson.token) {
            tokenRef.current = meJson.token;
          }
          if (typeof meJson.sessionId === 'string' && meJson.sessionId) {
            setCurrentSessionId(meJson.sessionId);
          }
          restoredUser = meJson.user as UserAccount;
          setCurrentUser(restoredUser);
        }
      }

      setAuthStatus({
        loading: false,
        needsInitialSetup: Boolean(statusJson.needsInitialSetup),
        googleAuthEnabled: statusJson.googleAuthEnabled !== false,
        pinAuthEnabled: statusJson.pinAuthEnabled !== false,
        hasStaffAccounts: Boolean(statusJson.hasStaffAccounts),
        hospitalName: statusJson.hospitalName || 'Mayapada Hospital Kuningan',
        appName: statusJson.appName || 'Dashboard Audit Supervisi PPI',
        logoDataUrl: statusJson.logoDataUrl || '',
      });

      if (restoredUser) {
        await refreshState();
      }
    } catch {
      setAuthStatus((prev) => ({ ...prev, loading: false }));
    }
  }, [refreshState]);

  useEffect(() => {
    void loadAuthStatusAndRestoreSession();
  }, [loadAuthStatusAndRestoreSession]);

  // 10-second real-time session heartbeat & Force Logout enforcement
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;

    const sendHeartbeat = async () => {
      if (cancelled || !currentUserRef.current) return;
      const pageLabel = NAV_PAGE_LABELS[activePageRef.current] || 'Dashboard';
      const res = await apiFetch<{
        ok: true;
        sessionId?: string;
        activeSessions?: ActiveSessionRecord[];
      }>('/api/sessions/heartbeat', {
        method: 'POST',
        body: JSON.stringify({ currentPage: pageLabel }),
      });
      if (!cancelled && res.ok && res.data) {
        if (res.data.sessionId) {
          setCurrentSessionId(res.data.sessionId);
        }
        if (Array.isArray(res.data.activeSessions)) {
          const latestSessions = res.data.activeSessions;
          setState((prev) => (prev ? { ...prev, activeSessions: latestSessions } : prev));
        }
      }
    };

    void sendHeartbeat();
    const timer = window.setInterval(() => {
      void sendHeartbeat();
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [currentUser, activePage, apiFetch]);

  const triggerQuickSync = useCallback(async () => {
    const targetUrl = activeGasUrlRef.current.trim();
    if (!targetUrl || !isValidGasExecUrl(targetUrl)) {
      notify(
        'info',
        'Simpan URL Web App Google Apps Script yang valid (https://script.google.com/macros/s/.../exec) di menu Admin & Pengaturan terlebih dahulu.'
      );
      return;
    }
    setSyncingGas(true);
    const res = await apiFetch<{ ok: true; message: string; state?: FullAppState }>('/api/gas/sync', {
      method: 'POST',
      body: JSON.stringify({ action: 'push', webAppUrl: targetUrl }),
    });
    setSyncingGas(false);
    if (res.ok && res.data) {
      if (res.data.state) mergeIncomingState(res.data.state);
      else await refreshState();
      notify('success', res.data.message || 'Sinkronisasi Google Sheets berhasil.');
    } else {
      setState((prev) =>
        prev
          ? {
              ...prev,
              settings: {
                ...prev.settings,
                lastGasSyncStatus: 'error',
                lastGasSyncMessage: res.error || 'Sinkronisasi Google Sheets gagal.',
                updatedAt: Date.now(),
              },
            }
          : prev
      );
      notify('error', res.error || 'Sinkronisasi Google Sheets gagal.');
    }
  }, [apiFetch, mergeIncomingState, notify, refreshState]);

  const bootstrapAdmin = useCallback(
    async (payload: { username: string; fullName: string; email: string; password: string }) => {
      const res = await apiFetch<{ ok: true; token: string; sessionId?: string; user: UserAccount }>(
        '/api/auth/bootstrap-admin',
        { method: 'POST', body: JSON.stringify(payload) }
      );
      if (res.ok && res.data) {
        tokenRef.current = res.data.token;
        setCurrentSessionId(res.data.sessionId || null);
        setCurrentUser(res.data.user);
        setAuthStatus((prev) => ({ ...prev, needsInitialSetup: false }));
        setActivePageState('dashboard');
        notify('success', `Akun Super Admin "${res.data.user.username}" berhasil diaktifkan.`);
        await refreshState();
        return { ok: true };
      }
      return { ok: false, error: res.error };
    },
    [apiFetch, notify, refreshState]
  );

  const loginWithGoogle = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const popupResult = await signInWithGooglePopup();
      const res = await apiFetch<{ ok: true; token: string; sessionId?: string; user: UserAccount }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          accessToken: popupResult.accessToken,
          idToken: popupResult.idToken,
        }),
      });

      if (res.ok && res.data?.user) {
        tokenRef.current = res.data.token;
        setCurrentSessionId(res.data.sessionId || null);
        setCurrentUser(res.data.user);
        setActivePageState('dashboard');
        notify('success', `Selamat datang, ${res.data.user.fullName}.`);
        await refreshState();
        return { ok: true };
      }

      // Immediately terminate Google session on client if server denied access
      await signOutGoogleAuth();
      return {
        ok: false,
        error: res.error || 'Akses ditolak. Akun Google Anda belum terdaftar.',
      };
    } catch (err: unknown) {
      await signOutGoogleAuth();
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'Proses masuk dengan Google dibatalkan. Silakan coba lagi.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba kembali.',
        };
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        return {
          ok: false,
          error: `Domain "${host}" belum didaftarkan pada Firebase Authentication (Authorized Domains). Tambahkan domain tersebut di Firebase Console, atau masuk menggunakan PIN 6 digit.`,
        };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal melakukan autentikasi Google.',
      };
    }
  }, [apiFetch, notify, refreshState]);

  const loginWithPin = useCallback(
    async (pin: string): Promise<PinLoginResult> => {
      const res = await apiFetch<{
        ok?: boolean;
        token?: string;
        sessionId?: string;
        user?: UserAccount;
        error?: string;
        code?: string;
        retryAfterSeconds?: number;
        lockedUntil?: number;
        remainingAttempts?: number;
      }>('/api/auth/pin', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });

      if (res.ok && res.data?.user && res.data?.token) {
        tokenRef.current = res.data.token;
        setCurrentSessionId(res.data.sessionId || null);
        setCurrentUser(res.data.user);
        setActivePageState('dashboard');
        notify('success', `Selamat datang, ${res.data.user.fullName}.`);
        await refreshState();
        return { ok: true };
      }

      return {
        ok: false,
        error: res.error || 'PIN yang Anda masukkan salah.',
        code: res.data?.code,
        retryAfterSeconds: res.data?.retryAfterSeconds,
        lockedUntil: res.data?.lockedUntil,
        remainingAttempts: res.data?.remainingAttempts,
      };
    },
    [apiFetch, notify, refreshState]
  );

  const login = useCallback(
    async (username: string, password: string, rememberMe = false) => {
      const res = await apiFetch<{ ok: true; token: string; sessionId?: string; user: UserAccount }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, rememberMe }),
      });
      if (res.ok && res.data) {
        tokenRef.current = res.data.token;
        setCurrentSessionId(res.data.sessionId || null);
        setCurrentUser(res.data.user);
        setActivePageState('dashboard');
        notify('success', `Selamat datang, ${res.data.user.fullName}.`);
        await refreshState();
        return { ok: true };
      }
      return { ok: false, error: res.error || 'Username atau password salah.' };
    },
    [apiFetch, notify, refreshState]
  );

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    await signOutGoogleAuth();
    tokenRef.current = null;
    setCurrentUser(null);
    setCurrentSessionId(null);
    setState(null);
    setEditingAudit(null);
    setNavFilterPreset(null);
    setActivePageState('dashboard');
    notify('info', 'Anda telah keluar dari sistem.');
  }, [apiFetch, notify]);

  const getNextAuditNumberForDate = useCallback(
    async (dateStr: string) => {
      const res = await apiFetch<{ ok: true; auditNumber: string }>(
        `/api/audits/next-number?date=${encodeURIComponent(dateStr)}`
      );
      if (res.ok && res.data?.auditNumber) {
        setNextAuditNumber(res.data.auditNumber);
        return res.data.auditNumber;
      }
      return nextAuditNumber;
    },
    [apiFetch, nextAuditNumber]
  );

  const availableYears = useMemo(() => {
    const currentYr = String(new Date().getFullYear());
    const set = new Set<string>([currentYr]);
    (state?.audits ?? []).forEach((a) => {
      const yr = (a.auditDate || '').slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [state?.audits]);

  const filteredAudits = useMemo(() => {
    const all = state?.audits ?? [];
    const now = new Date();
    const curMonth = now.getMonth();
    const curQuarter = Math.floor(curMonth / 3);
    const curSemester = curMonth < 6 ? 0 : 1;

    return all.filter((a) => {
      const dateStr = a.auditDate || '';
      const yr = dateStr.slice(0, 4);
      if (selectedYear !== 'ALL' && yr !== selectedYear) return false;
      if (periodFilter === 'all' || periodFilter === 'year') return true;
      const monthIdx = parseInt(dateStr.slice(5, 7), 10) - 1;
      if (!Number.isFinite(monthIdx)) return true;
      if (periodFilter === 'month') return monthIdx === curMonth;
      if (periodFilter === 'quarter') return Math.floor(monthIdx / 3) === curQuarter;
      if (periodFilter === 'semester') return (monthIdx < 6 ? 0 : 1) === curSemester;
      return true;
    });
  }, [periodFilter, selectedYear, state?.audits]);

  return (
    <PpiContext.Provider
      value={{
        authStatus,
        currentUser,
        currentSessionId,
        state,
        filteredAudits,
        availableYears,
        selectedYear,
        periodFilter,
        nextAuditNumber,
        loadingState,
        syncingGas,
        activeGasUrl,
        activePage,
        editingAudit,
        navFilterPreset,
        smartSearchOpen,
        toasts,
        setSelectedYear,
        setPeriodFilter,
        setActivePage,
        navigateWithFilter,
        clearNavFilterPreset,
        setEditingAudit,
        setSmartSearchOpen,
        setActiveGasUrl,
        updateCurrentUser: setCurrentUser,
        updateSettingsLocal,
        setActiveSessionsLocal,
        replaceStateLocal,
        logDocumentActivity,
        notify,
        dismissToast,
        refreshState,
        triggerQuickSync,
        bootstrapAdmin,
        loginWithGoogle,
        loginWithPin,
        login,
        logout,
        apiFetch,
        getNextAuditNumberForDate,
      }}
    >
      {children}
    </PpiContext.Provider>
  );
};

export function usePpiStore() {
  const ctx = useContext(PpiContext);
  if (!ctx) throw new Error('usePpiStore must be used inside PpiProvider');
  return ctx;
}

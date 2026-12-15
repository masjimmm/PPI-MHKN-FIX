import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Laptop,
  Link2,
  Lock,
  LogOut,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { isValidGasExecUrl, usePpiStore } from '../../context/PpiStore';
import {
  getRoleLabel,
  type ActiveSessionRecord,
  type AppSettings,
  type DocumentCategory,
  type DocumentLogRecord,
  type DocumentPortalAccessSettings,
  type DocumentValidationStatus,
  type FullAppState,
  type SavedDocumentFormat,
  type SavedDocumentRecord,
  type SessionStatus,
} from '../../types/ppi';
import { GlassModal } from './GlassModal';
import {
  downloadCodeGsFile,
  downloadGasBundleZip,
  exportDocumentLogsCsv,
  exportDocumentLogsExcel,
  exportDocumentLogsPdf,
  exportSavedDocumentsCsv,
  exportSavedDocumentsExcel,
  exportSavedDocumentsPdf,
} from '../../utils/ppiExport';

type MainTab = 'sessions' | 'documents' | 'sheets';
type DocSubTab = 'logs' | 'saved';

const DEFAULT_PORTAL_ACCESS: DocumentPortalAccessSettings = {
  allowAuditorUpload: true,
  allowAuditorExport: true,
  allowViewerDownload: true,
  allowViewerExport: false,
  requireCommitteeValidation: true,
  logAllDocumentViews: true,
};

const CATEGORY_FILTER_OPTIONS: Array<{ label: string; value: 'ALL' | DocumentCategory }> = [
  { label: 'Semua', value: 'ALL' },
  { label: 'Pedoman PPI', value: 'Pedoman & Kebijakan PPI' },
  { label: 'SPO', value: 'SPO / SOP' },
  { label: 'Laporan Audit', value: 'Laporan Audit Supervisi' },
  { label: 'Surveilans HAIs', value: 'Surveilans HAIs' },
  { label: 'ICRA', value: 'ICRA' },
  { label: 'Bundle PPI', value: 'Bundle PPI' },
  { label: 'RTL', value: 'Evaluasi & RTL' },
];

const MANAGED_SHEETS = [
  'USERS',
  'UNITS',
  'CATEGORIES',
  'CHECKLIST',
  'AUDIT_HEADER',
  'AUDIT_DETAIL',
  'SIGNATURE',
  'FOLLOW_UP',
  'AUDIT_LOG',
  'ACTIVE_SESSIONS',
  'DOCUMENT_LOGS',
  'SAVED_DOCUMENTS',
];

function formatRelativeTime(isoStr?: string): string {
  if (!isoStr) return 'Baru saja';
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return isoStr;
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 15) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

function formatDateTimeId(isoStr?: string): string {
  if (!isoStr) return '-';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderDeviceIcon(deviceOs: string) {
  const lower = (deviceOs || '').toLowerCase();
  if (lower.includes('iphone') || lower.includes('phone')) {
    return <Smartphone className="w-5 h-5" />;
  }
  if (lower.includes('ipad') || lower.includes('tablet')) {
    return <Tablet className="w-5 h-5" />;
  }
  if (lower.includes('macbook')) {
    return <Laptop className="w-5 h-5" />;
  }
  return <Monitor className="w-5 h-5" />;
}

function getComplianceBadgeClass(status: string): string {
  const lower = (status || '').toLowerCase();
  if (lower.includes('verifikasi') || lower.includes('disetujui') || lower.includes('selesai') || lower.includes('patuh')) {
    return 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]';
  }
  if (lower.includes('menunggu') || lower.includes('tindak lanjut') || lower.includes('revisi')) {
    return 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]';
  }
  return 'bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]';
}

function getRoleBadgeClass(role: string): string {
  if (role.includes('Super Admin')) {
    return 'bg-[#0E3A63] text-white';
  }
  if (role.includes('IPCN')) {
    return 'bg-[#008996] text-white';
  }
  if (role.includes('Kepala Unit')) {
    return 'bg-[#E0F4F5] text-[#0E3A63] border border-[#008996]/25';
  }
  return 'bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]';
}

function getActionBadgeClass(action: string): string {
  if (action === 'Ekspor PDF') return 'bg-rose-50 text-rose-700 border border-rose-200';
  if (action === 'Ekspor Excel') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (action === 'Validasi Komite') return 'bg-[#E0F4F5] text-[#008996] border border-[#008996]/25';
  if (action === 'Revisi SPO') return 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]';
  if (action === 'Unggah Dokumen') return 'bg-[#EFF6FF] text-[#164E87] border border-[#BFDBFE]';
  return 'bg-slate-100 text-slate-700 border border-slate-200';
}

export const PpiAdminMonitorDocsView: React.FC = () => {
  const {
    state,
    currentSessionId,
    activeGasUrl,
    setActiveGasUrl,
    setActivePage,
    updateSettingsLocal,
    setActiveSessionsLocal,
    replaceStateLocal,
    logDocumentActivity,
    refreshState,
    apiFetch,
    notify,
  } = usePpiStore();

  const [mainTab, setMainTab] = useState<MainTab>('sessions');
  const [docSubTab, setDocSubTab] = useState<DocSubTab>('logs');
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | DocumentCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<'ALL' | SessionStatus>('ALL');
  const [sessionSearch, setSessionSearch] = useState('');

  // Session action loading
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [refreshingSessions, setRefreshingSessions] = useState(false);

  // Sync & GAS controls (decoupled draftGasUrl vs activeGasUrl)
  const [draftGasUrl, setDraftGasUrl] = useState(activeGasUrl || state?.settings.gasWebAppUrl || '');
  const [spreadsheetName, setSpreadsheetName] = useState(
    state?.settings.spreadsheetName || 'Data_Audit_Supervisi_PPI_MHK'
  );
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(state?.settings.spreadsheetUrl || '');
  const [autoSyncGas, setAutoSyncGas] = useState(Boolean(state?.settings.autoSyncGas));
  const [portalAccess, setPortalAccess] = useState<DocumentPortalAccessSettings>({
    ...DEFAULT_PORTAL_ACCESS,
    ...(state?.settings.documentPortalAccess ?? {}),
  });
  const [gasBusyAction, setGasBusyAction] = useState<string | null>(null);
  const [savingUrl, setSavingUrl] = useState(false);
  const [savingPortalAccess, setSavingPortalAccess] = useState(false);

  // Modals
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [gasFiles, setGasFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [loadingGasFiles, setLoadingGasFiles] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [previewLog, setPreviewLog] = useState<DocumentLogRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<SavedDocumentRecord | null>(null);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [docNumber, setDocNumber] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<DocumentCategory>('SPO / SOP');
  const [docUnit, setDocUnit] = useState('Komite PPI');
  const [docFormat, setDocFormat] = useState<SavedDocumentFormat>('PDF');
  const [docStatus, setDocStatus] = useState<DocumentValidationStatus>('Menunggu');
  const [docDriveUrl, setDocDriveUrl] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  useEffect(() => {
    setDraftGasUrl(activeGasUrl || state?.settings.gasWebAppUrl || '');
  }, [activeGasUrl, state?.settings.gasWebAppUrl]);

  useEffect(() => {
    if (state?.settings) {
      setSpreadsheetName(state.settings.spreadsheetName || 'Data_Audit_Supervisi_PPI_MHK');
      setSpreadsheetUrl(state.settings.spreadsheetUrl || '');
      setAutoSyncGas(Boolean(state.settings.autoSyncGas));
      setPortalAccess({
        ...DEFAULT_PORTAL_ACCESS,
        ...(state.settings.documentPortalAccess ?? {}),
      });
    }
  }, [
    state?.settings.spreadsheetName,
    state?.settings.spreadsheetUrl,
    state?.settings.autoSyncGas,
    state?.settings.documentPortalAccess,
  ]);

  const activeSessions = state?.activeSessions ?? [];
  const documentLogs = state?.documentLogs ?? [];
  const savedDocuments = state?.savedDocuments ?? [];
  const staffUsers = state?.users ?? [];

  const onlineCount = useMemo(
    () => activeSessions.filter((s) => s.status === 'Online').length,
    [activeSessions]
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return activeSessions.filter((s) => {
      if (sessionStatusFilter !== 'ALL' && s.status !== sessionStatusFilter) return false;
      if (!q) return true;
      return (
        s.user_name.toLowerCase().includes(q) ||
        s.user_email.toLowerCase().includes(q) ||
        s.unit_name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.current_page.toLowerCase().includes(q)
      );
    });
  }, [activeSessions, sessionSearch, sessionStatusFilter]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documentLogs.filter((l) => {
      if (selectedCategory !== 'ALL' && l.document_category !== selectedCategory) return false;
      if (!q) return true;
      return (
        l.user_name.toLowerCase().includes(q) ||
        l.user_email.toLowerCase().includes(q) ||
        l.unit_name.toLowerCase().includes(q) ||
        (l.doc_number || '').toLowerCase().includes(q) ||
        l.document_title.toLowerCase().includes(q) ||
        l.document_metadata.toLowerCase().includes(q) ||
        l.document_category.toLowerCase().includes(q) ||
        l.action_type.toLowerCase().includes(q)
      );
    });
  }, [documentLogs, searchQuery, selectedCategory]);

  const filteredSavedDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return savedDocuments.filter((d) => {
      if (selectedCategory !== 'ALL' && d.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        d.doc_number.toLowerCase().includes(q) ||
        d.doc_title.toLowerCase().includes(q) ||
        d.unit_owner.toLowerCase().includes(q) ||
        d.uploaded_by.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q)
      );
    });
  }, [savedDocuments, searchQuery, selectedCategory]);

  const unitOptions = useMemo(() => {
    const base = ['Komite PPI', 'CSSD', ...(state?.units ?? []).map((u) => u.name)];
    return Array.from(new Set(base));
  }, [state?.units]);

  // --- Session Handlers ---
  const handleManualRefreshSessions = async () => {
    setRefreshingSessions(true);
    await refreshState();
    setRefreshingSessions(false);
    notify('info', 'Daftar sesi aktif diperbarui.');
  };

  const handleKickSession = async (session: ActiveSessionRecord) => {
    setBusySessionId(session.session_id);
    const res = await apiFetch<{ ok: true; activeSessions: ActiveSessionRecord[] }>(
      `/api/sessions/${encodeURIComponent(session.session_id)}/kick`,
      { method: 'POST' }
    );
    setBusySessionId(null);
    if (res.ok && res.data?.activeSessions) {
      setActiveSessionsLocal(res.data.activeSessions);
      notify('success', `Sesi "${session.user_name}" berhasil dikeluarkan seketika.`);
    } else {
      notify('error', res.error || 'Gagal mengeluarkan sesi pengguna.');
    }
  };

  const handleToggleBlockSession = async (session: ActiveSessionRecord) => {
    setBusySessionId(session.session_id);
    const res = await apiFetch<{
      ok: true;
      blocked: boolean;
      activeSessions: ActiveSessionRecord[];
    }>(`/api/sessions/${encodeURIComponent(session.session_id)}/block`, { method: 'POST' });
    setBusySessionId(null);
    if (res.ok && res.data?.activeSessions) {
      setActiveSessionsLocal(res.data.activeSessions);
      notify(
        'success',
        res.data.blocked
          ? `Akses "${session.user_name}" diblokir dan sesi dihentikan.`
          : `Blokir untuk "${session.user_name}" telah dibuka.`
      );
    } else {
      notify('error', res.error || 'Gagal mengubah status blokir sesi.');
    }
  };

  const handleDeleteSession = async (session: ActiveSessionRecord) => {
    setBusySessionId(session.session_id);
    const res = await apiFetch<{ ok: true; activeSessions: ActiveSessionRecord[] }>(
      `/api/sessions/${encodeURIComponent(session.session_id)}`,
      { method: 'DELETE' }
    );
    setBusySessionId(null);
    if (res.ok && res.data?.activeSessions) {
      setActiveSessionsLocal(res.data.activeSessions);
      notify('success', 'Riwayat sesi dihapus.');
    } else {
      notify('error', res.error || 'Gagal menghapus riwayat sesi.');
    }
  };

  // --- GAS & Sync Handlers ---
  const fetchGasBundleFiles = async (): Promise<Array<{ name: string; content: string }>> => {
    if (gasFiles.length > 0) return gasFiles;
    setLoadingGasFiles(true);
    const res = await apiFetch<{ ok: true; files: Array<{ name: string; content: string }> }>('/api/gas/files');
    setLoadingGasFiles(false);
    if (res.ok && res.data?.files) {
      setGasFiles(res.data.files);
      return res.data.files;
    }
    notify('error', res.error || 'Gagal memuat file Google Apps Script.');
    return [];
  };

  const handleCopyCodeGs = async () => {
    const files = await fetchGasBundleFiles();
    const codeFile = files.find((f) => f.name === 'Code.gs');
    if (!codeFile?.content) return;
    try {
      await navigator.clipboard.writeText(codeFile.content);
      setCopiedCode(true);
      notify('success', 'Script Code.gs berhasil disalin ke clipboard.');
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      notify('error', 'Browser menolak salin otomatis. Gunakan modal "Lihat Code.gs".');
    }
  };

  const handleDownloadCodeGs = async () => {
    const files = await fetchGasBundleFiles();
    const codeFile = files.find((f) => f.name === 'Code.gs');
    if (!codeFile?.content) return;
    downloadCodeGsFile(codeFile.content, 'Code.gs');
    notify('success', 'File Code.gs berhasil diunduh.');
  };

  const handleDownloadGasZip = async () => {
    const files = await fetchGasBundleFiles();
    if (files.length === 0) return;
    await downloadGasBundleZip(files);
    notify('success', 'Paket Google Apps Script (.zip) berhasil diunduh.');
  };

  const handleOpenCodeModal = async () => {
    setCodeModalOpen(true);
    await fetchGasBundleFiles();
  };

  const handleSavePortalSettings = async () => {
    const cleanedDraft = draftGasUrl.trim();
    if (autoSyncGas && !isValidGasExecUrl(cleanedDraft)) {
      notify(
        'error',
        'Sinkronisasi otomatis hanya bisa diaktifkan jika URL berawalan https://script.google.com/macros/s/ dan berakhiran /exec.'
      );
      return;
    }
    setSavingUrl(true);
    const res = await apiFetch<{ ok: true; settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        gasWebAppUrl: cleanedDraft,
        spreadsheetName: spreadsheetName.trim() || 'Data_Audit_Supervisi_PPI_MHK',
        spreadsheetUrl: spreadsheetUrl.trim(),
        autoSyncGas: autoSyncGas && isValidGasExecUrl(cleanedDraft),
        documentPortalAccess: portalAccess,
      }),
    });
    setSavingUrl(false);
    if (res.ok && res.data?.settings) {
      setActiveGasUrl(res.data.settings.gasWebAppUrl || '');
      updateSettingsLocal(res.data.settings);
      notify('success', 'URL Web App Google Apps Script & konfigurasi portal berhasil disimpan.');
    } else {
      notify('error', res.error || 'Gagal menyimpan pengaturan Google Sheets.');
    }
  };

  const handleSavePortalAccessRules = async () => {
    setSavingPortalAccess(true);
    const res = await apiFetch<{ ok: true; settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        documentPortalAccess: portalAccess,
      }),
    });
    setSavingPortalAccess(false);
    if (res.ok && res.data?.settings) {
      updateSettingsLocal(res.data.settings);
      notify('success', 'Pengaturan hak akses portal dokumen PPI berhasil disimpan.');
    } else {
      notify('error', res.error || 'Gagal menyimpan hak akses portal dokumen.');
    }
  };

  const handleGasSyncAction = async (action: 'test' | 'init' | 'push' | 'pull_all') => {
    const urlToUse = (activeGasUrl || draftGasUrl).trim();
    if (!isValidGasExecUrl(urlToUse)) {
      notify(
        'error',
        'Simpan URL Web App Google Apps Script yang valid (https://script.google.com/macros/s/.../exec) terlebih dahulu.'
      );
      return;
    }
    setGasBusyAction(action);
    const res = await apiFetch<{ ok: true; message: string; state?: FullAppState }>('/api/gas/sync', {
      method: 'POST',
      body: JSON.stringify({
        action,
        webAppUrl: urlToUse,
        spreadsheetName: spreadsheetName.trim() || 'Data_Audit_Supervisi_PPI_MHK',
        spreadsheetUrl: spreadsheetUrl.trim(),
        autoSyncGas: autoSyncGas && isValidGasExecUrl(urlToUse),
      }),
    });
    setGasBusyAction(null);
    if (res.ok && res.data) {
      setActiveGasUrl(urlToUse);
      if (res.data.state) {
        replaceStateLocal(res.data.state);
      } else {
        await refreshState();
      }
      notify('success', res.data.message || `Aksi ${action} berhasil.`);
    } else {
      notify('error', res.error || 'Gagal melakukan sinkronisasi dengan Google Sheets.');
    }
  };

  // --- Document Handlers ---
  const handleDeleteLog = async (log: DocumentLogRecord) => {
    setBusyDocId(log.log_id);
    const res = await apiFetch(`/api/documents/logs/${encodeURIComponent(log.log_id)}`, {
      method: 'DELETE',
    });
    setBusyDocId(null);
    if (res.ok) {
      await refreshState();
      notify('success', 'Log aktivitas dokumen dihapus.');
    } else {
      notify('error', res.error || 'Gagal menghapus log dokumen.');
    }
  };

  const handleCreateSavedDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) {
      notify('error', 'Judul dokumen PPI wajib diisi.');
      return;
    }
    setSubmittingDoc(true);
    const res = await apiFetch<{ ok: true; document: SavedDocumentRecord; log: DocumentLogRecord }>(
      '/api/documents/saved',
      {
        method: 'POST',
        body: JSON.stringify({
          doc_number: docNumber.trim(),
          doc_title: docTitle.trim(),
          category: docCategory,
          unit_owner: docUnit,
          file_format: docFormat,
          validation_status: docStatus,
          drive_url: docDriveUrl.trim(),
          notes: docNotes.trim(),
        }),
      }
    );
    setSubmittingDoc(false);
    if (res.ok && res.data?.document) {
      await refreshState();
      setUploadModalOpen(false);
      setDocNumber('');
      setDocTitle('');
      setDocDriveUrl('');
      setDocNotes('');
      notify('success', `Dokumen "${res.data.document.doc_title}" berhasil disimpan dan tercatat di log aktivitas.`);
    } else {
      notify('error', res.error || 'Gagal menyimpan dokumen baru.');
    }
  };

  const handleUpdateDocValidation = async (
    doc: SavedDocumentRecord,
    nextStatus: DocumentValidationStatus
  ) => {
    if (doc.validation_status === nextStatus) return;
    setBusyDocId(doc.doc_id);
    const res = await apiFetch<{ ok: true; document: SavedDocumentRecord }>(
      `/api/documents/saved/${encodeURIComponent(doc.doc_id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ validation_status: nextStatus }),
      }
    );
    setBusyDocId(null);
    if (res.ok) {
      await refreshState();
      notify('success', `Status validasi "${doc.doc_number}" diperbarui ke ${nextStatus}.`);
    } else {
      notify('error', res.error || 'Gagal memperbarui validasi dokumen.');
    }
  };

  const handleDeleteSavedDoc = async (doc: SavedDocumentRecord) => {
    setBusyDocId(doc.doc_id);
    const res = await apiFetch(`/api/documents/saved/${encodeURIComponent(doc.doc_id)}`, {
      method: 'DELETE',
    });
    setBusyDocId(null);
    if (res.ok) {
      await refreshState();
      notify('success', `Dokumen "${doc.doc_number}" dihapus dari arsip.`);
    } else {
      notify('error', res.error || 'Gagal menghapus dokumen.');
    }
  };

  const handleExportActiveSubTab = (format: 'excel' | 'csv' | 'pdf') => {
    if (!state) return;
    if (docSubTab === 'logs') {
      if (format === 'excel') {
        exportDocumentLogsExcel(filteredLogs);
        void logDocumentActivity({
          document_category: 'Laporan Audit Supervisi',
          action_type: 'Ekspor Excel',
          document_title: `Rekap Log Aktivitas Dokumen PPI (${filteredLogs.length} entri)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format XLSX`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Log aktivitas dokumen berhasil diekspor ke Excel.');
      } else if (format === 'csv') {
        exportDocumentLogsCsv(filteredLogs);
        void logDocumentActivity({
          document_category: 'Laporan Audit Supervisi',
          action_type: 'Ekspor Excel',
          document_title: `Rekap Log Aktivitas Dokumen PPI (${filteredLogs.length} entri)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format CSV`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Log aktivitas dokumen berhasil diekspor ke CSV.');
      } else {
        exportDocumentLogsPdf(filteredLogs, state.settings);
        void logDocumentActivity({
          document_category: 'Laporan Audit Supervisi',
          action_type: 'Ekspor PDF',
          document_title: `Laporan Log Aktivitas Dokumen PPI (${filteredLogs.length} entri)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format PDF`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Log aktivitas dokumen berhasil diekspor ke PDF.');
      }
    } else {
      if (format === 'excel') {
        exportSavedDocumentsExcel(filteredSavedDocs);
        void logDocumentActivity({
          document_category: 'Pedoman & Kebijakan PPI',
          action_type: 'Ekspor Excel',
          document_title: `Daftar Induk Arsip Dokumen PPI (${filteredSavedDocs.length} dokumen)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format XLSX`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Arsip dokumen PPI berhasil diekspor ke Excel.');
      } else if (format === 'csv') {
        exportSavedDocumentsCsv(filteredSavedDocs);
        void logDocumentActivity({
          document_category: 'Pedoman & Kebijakan PPI',
          action_type: 'Ekspor Excel',
          document_title: `Daftar Induk Arsip Dokumen PPI (${filteredSavedDocs.length} dokumen)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format CSV`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Arsip dokumen PPI berhasil diekspor ke CSV.');
      } else {
        exportSavedDocumentsPdf(filteredSavedDocs, state.settings);
        void logDocumentActivity({
          document_category: 'Pedoman & Kebijakan PPI',
          action_type: 'Ekspor PDF',
          document_title: `Daftar Induk Arsip Dokumen PPI (${filteredSavedDocs.length} dokumen)`,
          document_metadata: `Filter Kategori: ${selectedCategory === 'ALL' ? 'Semua' : selectedCategory} · Format PDF`,
          compliance_or_status: 'Terverifikasi',
        });
        notify('success', 'Arsip dokumen PPI berhasil diekspor ke PDF.');
      }
    }
  };

  const syncStatus = state?.settings.lastGasSyncStatus || 'idle';
  const isConnected = isValidGasExecUrl(activeGasUrl) && syncStatus === 'success';
  const codeGsContent = gasFiles.find((f) => f.name === 'Code.gs')?.content || '';

  return (
    <div className="space-y-4">
      {/* Header Banner — Soft Medical Teal (#E0F4F5) Corporate Mayapada Theme */}
      <section className="rounded-xl border border-[#008996]/20 bg-gradient-to-r from-[#E0F4F5] via-[#EEF9FA] to-white px-5 py-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0E3A63] to-[#008996] text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.08em] uppercase text-[#008996]">
                ADMIN &amp; INTEGRASI · MAYAPADA HOSPITAL KUNINGAN
              </p>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#0E3A63] font-display leading-snug">
                Admin: Monitor Pengunjung &amp; Manajemen Dokumen PPI
              </h1>
              <p className="text-xs text-[#475569] mt-0.5">
                Pelacakan sesi aktif real-time, arsip dokumen &amp; SPO PPI, serta sinkronisasi dua arah Google Sheets (
                <span className="font-mono font-semibold text-[#0E3A63]">{spreadsheetName}</span>).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                isConnected
                  ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                  : syncStatus === 'error'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-white text-[#64748B] border-[#E2E8F0]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isConnected ? 'bg-[#10B981]' : syncStatus === 'error' ? 'bg-rose-500' : 'bg-slate-400'
                }`}
              />
              <span>
                {isConnected
                  ? 'Connected'
                  : syncStatus === 'error'
                  ? 'Sync Error'
                  : 'Belum Terhubung'}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0E3A63] tabular-nums whitespace-nowrap">
              <Users className="w-3.5 h-3.5 text-[#059669]" />
              <span>{onlineCount} Sesi Online</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main 3 Horizontal Tabs */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-1.5 shadow-xs flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMainTab('sessions')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mainTab === 'sessions'
              ? 'bg-[#0E3A63] text-white shadow-xs'
              : 'text-[#475569] hover:bg-[#F2F5F9] hover:text-[#0E3A63]'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>Monitor Pengunjung &amp; Login</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
              mainTab === 'sessions'
                ? 'bg-[#008996] text-white'
                : 'bg-[#ECFDF5] text-[#059669]'
            }`}
          >
            {onlineCount} aktif
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab('documents')}
          className={`flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mainTab === 'documents'
              ? 'bg-[#0E3A63] text-white shadow-xs'
              : 'text-[#475569] hover:bg-[#F2F5F9] hover:text-[#0E3A63]'
          }`}
        >
          <FolderArchive className="w-4 h-4 shrink-0" />
          <span>Arsip Dokumen &amp; Log Aktivitas</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
              mainTab === 'documents'
                ? 'bg-[#008996] text-white'
                : 'bg-[#E0F4F5] text-[#0E3A63]'
            }`}
          >
            {documentLogs.length + savedDocuments.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab('sheets')}
          className={`flex-1 min-w-[210px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mainTab === 'sheets'
              ? 'bg-[#0E3A63] text-white shadow-xs'
              : 'text-[#475569] hover:bg-[#F2F5F9] hover:text-[#0E3A63]'
          }`}
        >
          <Database className="w-4 h-4 shrink-0" />
          <span>Pengaturan &amp; Integrasi Sheets</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: MONITOR PENGUNJUNG & LOGIN                                 */}
      {/* ================================================================= */}
      {mainTab === 'sessions' && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
          {/* Subheader */}
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0E3A63] tabular-nums">
                Monitor Pengunjung &amp; Sesi Login Real-Time — {activeSessions.length} sesi tercatat
              </h2>
              <p className="text-[11.5px] text-[#64748B] mt-0.5">
                Polling otomatis setiap 10 detik · Klik <span className="font-semibold text-[#0E3A63]">Keluarkan</span> untuk force logout seketika atau <span className="font-semibold text-rose-700">Blokir</span> untuk menahan akses akun.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleManualRefreshSessions()}
              disabled={refreshingSessions}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-semibold text-[#0E3A63] whitespace-nowrap self-start sm:self-auto cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#008996] ${refreshingSessions ? 'animate-spin' : ''}`} />
              <span>Segarkan Sesi</span>
            </button>
          </div>

          {/* Session Filter & Search */}
          <div className="px-4 sm:px-5 py-3 border-b border-[#E2E8F0] flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { label: 'Semua', value: 'ALL' },
                  { label: 'Online', value: 'Online' },
                  { label: 'Tidak Aktif', value: 'Tidak Aktif' },
                  { label: 'Diblokir', value: 'Blocked' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSessionStatusFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    sessionStatusFilter === opt.value
                      ? 'bg-[#0E3A63] text-white'
                      : 'bg-[#F2F5F9] text-[#475569] hover:bg-[#E0F4F5] hover:text-[#0E3A63]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Cari nama, email, unit RS..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white focus:border-[#008996] focus:outline-none text-xs text-[#0E3A63]"
              />
            </div>
          </div>

          {/* Session Cards List */}
          <div className="p-4 sm:p-5 space-y-3">
            {filteredSessions.length === 0 ? (
              <div className="text-center py-10 text-xs text-[#64748B]">
                Belum ada sesi yang cocok dengan filter. Sesi akan muncul otomatis saat pengguna login.
              </div>
            ) : (
              filteredSessions.map((sess) => {
                const isCurrent = sess.session_id === currentSessionId;
                const isOnline = sess.status === 'Online';
                const isBlocked = sess.status === 'Blocked';
                const busy = busySessionId === sess.session_id;

                return (
                  <div
                    key={sess.session_id}
                    className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 transition-colors ${
                      isBlocked
                        ? 'bg-rose-50/40 border-rose-200'
                        : isOnline
                        ? 'bg-white border-[#E2E8F0] hover:border-[#008996]/40'
                        : 'bg-[#F8FAFC]/70 border-[#E2E8F0]'
                    }`}
                  >
                    {/* Left: Device Icon + Identity & Metadata */}
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                          isBlocked
                            ? 'bg-rose-100 text-rose-700'
                            : isOnline
                            ? 'bg-[#E0F4F5] text-[#008996]'
                            : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {renderDeviceIcon(sess.device_os)}
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#0E3A63] truncate">
                            {sess.user_name}
                          </span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-md bg-[#E0F4F5] text-[#008996] text-[10.5px] font-bold">
                              Sesi Anda
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                              isOnline
                                ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                                : isBlocked
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOnline
                                  ? 'bg-[#10B981]'
                                  : isBlocked
                                  ? 'bg-rose-600'
                                  : 'bg-[#64748B]'
                              }`}
                            />
                            {sess.status}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${getRoleBadgeClass(
                              sess.role
                            )}`}
                          >
                            {sess.role}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F2F5F9] text-[#0E3A63] text-[11px] font-semibold border border-[#E2E8F0]">
                            Unit: {sess.unit_name}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                          <span className="font-medium text-[#0E3A63]/85 break-all">
                            {sess.user_email}
                          </span>
                          <span className="text-[#CBD5E1]">•</span>
                          <span>
                            {sess.device_os} · {sess.browser}
                          </span>
                          <span className="text-[#CBD5E1]">•</span>
                          <span>
                            Halaman:{' '}
                            <strong className="font-semibold text-[#008996]">
                              {sess.current_page}
                            </strong>
                          </span>
                          <span className="text-[#CBD5E1]">•</span>
                          <span className="inline-flex items-center gap-1 text-[#64748B] tabular-nums">
                            <Clock className="w-3.5 h-3.5" />
                            {formatRelativeTime(sess.last_active_at)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                      <button
                        type="button"
                        disabled={busy || isCurrent || !isOnline}
                        onClick={() => void handleKickSession(sess)}
                        title={
                          isCurrent
                            ? 'Tidak dapat mengeluarkan sesi Anda sendiri'
                            : 'Akhiri sesi pengguna seketika'
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-[#FFFBEB] hover:bg-amber-100 text-[#B45309] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Keluarkan</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy || isCurrent}
                        onClick={() => void handleToggleBlockSession(sess)}
                        title={
                          isCurrent
                            ? 'Tidak dapat memblokir sesi Anda sendiri'
                            : isBlocked
                            ? 'Buka blokir akses pengguna ini'
                            : 'Blokir akses & hentikan sesi pengguna ini'
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          isBlocked
                            ? 'border-[#008996] bg-[#E0F4F5] text-[#008996] hover:bg-[#ccebed]'
                            : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {isBlocked ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Buka Blokir</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Blokir</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={busy || isCurrent}
                        onClick={() => void handleDeleteSession(sess)}
                        aria-label="Hapus catatan sesi"
                        title="Hapus catatan sesi"
                        className="p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#64748B] hover:text-rose-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ARSIP DOKUMEN & LOG AKTIVITAS                              */}
      {/* ================================================================= */}
      {mainTab === 'documents' && (
        <div className="space-y-4">
          {/* Action Utility Bar */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3.5 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            {/* Left: GAS Utility Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCodeGs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-semibold text-[#0E3A63] whitespace-nowrap cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#008996]" />
                )}
                <span>{copiedCode ? 'Tersalin!' : 'Salin Code.gs'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadCodeGs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-semibold text-[#0E3A63] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#008996]" />
                <span>Unduh Code.gs</span>
              </button>

              <button
                type="button"
                onClick={() => void handleOpenCodeModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-semibold text-[#0E3A63] whitespace-nowrap cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-[#008996]" />
                <span>Lihat Code.gs</span>
              </button>
            </div>

            {/* Right: Two-Way Sync Pull & Push */}
            <div className="flex flex-wrap items-center gap-2">
              {state?.settings.lastGasSyncAt && (
                <span className="text-[11px] font-medium text-[#64748B] mr-1 tabular-nums">
                  Last Synced: {formatDateTimeId(state.settings.lastGasSyncAt)}
                </span>
              )}

              <button
                type="button"
                disabled={gasBusyAction !== null}
                onClick={() => void handleGasSyncAction('pull_all')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0E3A63] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${gasBusyAction === 'pull_all' ? 'animate-spin' : ''}`}
                />
                <span>{gasBusyAction === 'pull_all' ? 'Menarik...' : 'Tarik Data (Pull)'}</span>
              </button>

              <button
                type="button"
                disabled={gasBusyAction !== null}
                onClick={() => void handleGasSyncAction('push')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-xs font-bold text-white whitespace-nowrap shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {gasBusyAction === 'push' ? 'Menyimpan...' : 'Simpan Data / Save (Push)'}
                </span>
              </button>
            </div>
          </section>

          {/* Main Document Management Card */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
            {/* Sub-Tab & Export Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDocSubTab('logs')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    docSubTab === 'logs'
                      ? 'bg-[#0E3A63] text-white'
                      : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0E3A63]'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span className="tabular-nums">Log Aktivitas Real-Time · {documentLogs.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDocSubTab('saved')}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    docSubTab === 'saved'
                      ? 'bg-[#0E3A63] text-white'
                      : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0E3A63]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="tabular-nums">Arsip Dokumen Tersimpan · {savedDocuments.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setUploadModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#008996] hover:bg-[#007682] text-white text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Unggah Dokumen PPI</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportActiveSubTab('excel')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-[#ECFDF5] hover:bg-emerald-100 text-[#059669] text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportActiveSubTab('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#008996]/30 bg-[#E0F4F5] hover:bg-[#ccebed] text-[#0E3A63] text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-[#008996]" />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportActiveSubTab('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* Category Filter & Search */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E2E8F0] space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari pengguna, unit RS, judul dokumen, nomor SPO..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white focus:border-[#008996] focus:outline-none text-xs sm:text-sm text-[#0E3A63] placeholder:text-[#94A3B8]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_FILTER_OPTIONS.map((opt) => {
                  const active = selectedCategory === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedCategory(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#008996] text-white'
                          : 'bg-[#F2F5F9] text-[#475569] hover:bg-[#E0F4F5] hover:text-[#0E3A63]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SUB-TAB A: 5-COLUMN DOCUMENT LOGS TABLE */}
            {docSubTab === 'logs' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      <th className="py-3 px-4">PENGGUNA &amp; UNIT</th>
                      <th className="py-3 px-4">KATEGORI &amp; AKSI</th>
                      <th className="py-3 px-4">DETAIL DOKUMEN</th>
                      <th className="py-3 px-4">STATUS DOKUMEN</th>
                      <th className="py-3 px-4 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[#64748B]">
                          Tidak ada log aktivitas dokumen yang cocok dengan filter pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => (
                        <tr key={log.log_id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                          <td className="py-3.5 px-4 align-top">
                            <p className="font-bold text-[#0E3A63]">{log.user_name}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="px-2 py-0.5 rounded bg-[#E0F4F5] text-[#0E3A63] text-[10.5px] font-semibold">
                                {log.unit_name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${getRoleBadgeClass(
                                  log.role
                                )}`}
                              >
                                {log.role}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#64748B] mt-1">{log.device_info}</p>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <p className="font-semibold text-[#0E3A63]">{log.document_category}</p>
                            <span
                              className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${getActionBadgeClass(
                                log.action_type
                              )}`}
                            >
                              {log.action_type}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 align-top max-w-[320px]">
                            {log.doc_number && (
                              <span className="block font-mono text-[11px] font-bold text-[#008996] tabular-nums mb-0.5">
                                {log.doc_number}
                              </span>
                            )}
                            <p className="font-bold text-[#0E3A63] leading-snug">
                              {log.document_title}
                            </p>
                            <p className="text-[11.5px] text-[#475569] mt-1 leading-relaxed">
                              {log.document_metadata}
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                              {formatDateTimeId(log.timestamp)}
                            </p>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap ${getComplianceBadgeClass(
                                log.compliance_or_status
                              )}`}
                            >
                              {log.compliance_or_status}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 align-top text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewLog(log)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#008996] text-[#008996] hover:bg-[#E0F4F5] text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Buka Dokumen</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyDocId === log.log_id}
                                onClick={() => void handleDeleteLog(log)}
                                aria-label="Hapus log dokumen"
                                title="Hapus log dokumen"
                                className="p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#64748B] hover:text-rose-700 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* SUB-TAB B: SAVED DOCUMENTS ARCHIVE TABLE */}
            {docSubTab === 'saved' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      <th className="py-3 px-4">NOMOR &amp; JUDUL DOKUMEN</th>
                      <th className="py-3 px-4">KATEGORI &amp; UNIT PEMILIK</th>
                      <th className="py-3 px-4">FORMAT &amp; PENGUNGGAH</th>
                      <th className="py-3 px-4">VALIDASI KOMITE PPI</th>
                      <th className="py-3 px-4 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {filteredSavedDocs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[#64748B]">
                          Belum ada arsip dokumen yang cocok dengan filter pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredSavedDocs.map((doc) => (
                        <tr key={doc.doc_id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                          <td className="py-3.5 px-4 align-top max-w-[340px]">
                            <span className="font-mono text-[11px] font-bold text-[#008996] tabular-nums">
                              {doc.doc_number}
                            </span>
                            <p className="font-bold text-[#0E3A63] mt-0.5 leading-snug">
                              {doc.doc_title}
                            </p>
                            {doc.notes && (
                              <p className="text-[11px] text-[#64748B] mt-1 line-clamp-2">
                                {doc.notes}
                              </p>
                            )}
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <p className="font-semibold text-[#0E3A63]">{doc.category}</p>
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#E0F4F5] text-[#0E3A63] text-[10.5px] font-semibold">
                              Unit: {doc.unit_owner}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <span className="inline-block px-2 py-0.5 rounded bg-[#0E3A63] text-white font-mono text-[10.5px] font-bold">
                              {doc.file_format}
                            </span>
                            <p className="text-[#475569] font-medium mt-1">{doc.uploaded_by}</p>
                            <p className="text-[11px] text-[#64748B] tabular-nums">
                              {formatDateTimeId(doc.updated_at)}
                            </p>
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <select
                              aria-label={`Ubah status validasi ${doc.doc_number}`}
                              value={doc.validation_status}
                              disabled={busyDocId === doc.doc_id}
                              onChange={(e) =>
                                void handleUpdateDocValidation(
                                  doc,
                                  e.target.value as DocumentValidationStatus
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer focus:outline-none ${getComplianceBadgeClass(
                                doc.validation_status
                              )}`}
                            >
                              <option value="Disetujui">Disetujui</option>
                              <option value="Menunggu">Menunggu</option>
                              <option value="Revisi">Revisi</option>
                            </select>
                          </td>

                          <td className="py-3.5 px-4 align-top text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#008996] text-[#008996] hover:bg-[#E0F4F5] text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Buka Dokumen</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyDocId === doc.doc_id}
                                onClick={() => void handleDeleteSavedDoc(doc)}
                                aria-label="Hapus dokumen tersimpan"
                                title="Hapus dokumen tersimpan"
                                className="p-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#64748B] hover:text-rose-700 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: GOOGLE SHEETS & PENGATURAN PORTAL                          */}
      {/* ================================================================= */}
      {mainTab === 'sheets' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left Card: Integrasi Database Google Sheets */}
          <section className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-extrabold text-[#0E3A63] font-display">
                  Integrasi Database Google Sheets
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                  Status:{' '}
                  <strong
                    className={
                      isConnected
                        ? 'text-[#059669]'
                        : syncStatus === 'error'
                        ? 'text-rose-600'
                        : 'text-[#64748B]'
                    }
                  >
                    {isConnected ? 'Connected' : syncStatus === 'error' ? 'Failed' : 'Belum Terhubung'}
                  </strong>
                  {state?.settings.lastGasSyncAt
                    ? ` · Last Synced: ${formatDateTimeId(state.settings.lastGasSyncAt)}`
                    : ''}
                </p>
              </div>

              {isSafeExternalUrl(spreadsheetUrl) && (
                <a
                  href={spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#008996]" />
                  <span>Buka Spreadsheet</span>
                </a>
              )}
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0E3A63] mb-1.5">
                  URL Web App Google Apps Script
                </label>
                <input
                  type="url"
                  value={draftGasUrl}
                  onChange={(e) => setDraftGasUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white focus:border-[#008996] focus:outline-none text-xs sm:text-sm font-mono text-[#0E3A63]"
                />
                <p className="text-[11px] text-[#64748B] mt-1">
                  Tempel URL deployment Web App berakhiran <span className="font-mono">/exec</span> lalu tekan{' '}
                  <strong>Simpan URL</strong> sebelum menjalankan sinkronisasi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E3A63] mb-1.5">
                    Nama Spreadsheet
                  </label>
                  <input
                    type="text"
                    value={spreadsheetName}
                    onChange={(e) => setSpreadsheetName(e.target.value)}
                    placeholder="Data_Audit_Supervisi_PPI_MHK"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white focus:border-[#008996] focus:outline-none text-xs sm:text-sm text-[#0E3A63]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E3A63] mb-1.5">
                    Link Spreadsheet (Opsional)
                  </label>
                  <input
                    type="url"
                    value={spreadsheetUrl}
                    onChange={(e) => setSpreadsheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#CBD5E1] bg-white focus:border-[#008996] focus:outline-none text-xs sm:text-sm text-[#0E3A63]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncGas}
                  onChange={(e) => setAutoSyncGas(e.target.checked)}
                  className="mt-0.5 rounded accent-[#008996]"
                />
                <span className="text-xs text-[#334155] leading-relaxed">
                  <strong>Sinkronisasi otomatis (Auto-Sync)</strong> ke Google Sheets setiap ada perubahan data audit, dokumen PPI, atau tindakan sesi admin (aktif setelah URL `/exec` valid disimpan).
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingUrl}
                  onClick={() => void handleSavePortalSettings()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008996] hover:bg-[#007682] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingUrl ? 'Menyimpan...' : 'Simpan URL'}</span>
                </button>

                <button
                  type="button"
                  disabled={gasBusyAction !== null}
                  onClick={() => void handleGasSyncAction('test')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>{gasBusyAction === 'test' ? 'Menguji...' : 'Uji Koneksi'}</span>
                </button>

                <button
                  type="button"
                  disabled={gasBusyAction !== null}
                  onClick={() => void handleGasSyncAction('init')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Database className="w-3.5 h-3.5 text-[#008996]" />
                  <span>{gasBusyAction === 'init' ? 'Menyiapkan...' : 'Inisialisasi 12 Sheet'}</span>
                </button>

                <button
                  type="button"
                  disabled={gasBusyAction !== null}
                  onClick={() => void handleGasSyncAction('pull_all')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0E3A63] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${gasBusyAction === 'pull_all' ? 'animate-spin' : ''}`}
                  />
                  <span>Tarik Data (Pull)</span>
                </button>

                <button
                  type="button"
                  disabled={gasBusyAction !== null}
                  onClick={() => void handleGasSyncAction('push')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Sinkronkan Sekarang (Push)</span>
                </button>
              </div>
            </div>
          </section>

          {/* Right Card: Paket Google Apps Script (12 Sheet) */}
          <section className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-extrabold text-[#0E3A63] font-display">
                  Paket Google Apps Script (12 Sheet)
                </h2>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                  Unduh atau salin skrip <span className="font-mono font-semibold text-[#0E3A63]">Code.gs</span> terbaru untuk membentuk 12 tabel relasional otomatis di Spreadsheet <span className="font-semibold text-[#0E3A63]">{spreadsheetName}</span>:
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MANAGED_SHEETS.map((sheetName) => {
                  const isNewModuleSheet =
                    sheetName === 'ACTIVE_SESSIONS' ||
                    sheetName === 'DOCUMENT_LOGS' ||
                    sheetName === 'SAVED_DOCUMENTS';
                  return (
                    <div
                      key={sheetName}
                      className={`px-2.5 py-2 rounded-lg border text-center font-mono text-[11px] font-bold truncate ${
                        isNewModuleSheet
                          ? 'bg-[#E0F4F5] border-[#008996]/30 text-[#0E3A63]'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]'
                      }`}
                    >
                      {sheetName}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadCodeGs()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-white text-xs font-bold cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Code.gs</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadGasZip()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#0E3A63] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] cursor-pointer"
                >
                  <FolderArchive className="w-3.5 h-3.5 text-[#008996]" />
                  <span>Paket GAS (.zip)</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyCodeGs()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[#008996]" />
                  <span>Salin Code.gs</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenCodeModal()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#008996]" />
                  <span>Lihat Code.gs</span>
                </button>
              </div>
            </div>
          </section>

          {/* Full-width Card: Pengaturan Hak Akses Portal Dokumen PPI */}
          <section className="xl:col-span-12 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#E0F4F5] text-[#008996] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0E3A63] font-display">
                    Pengaturan Hak Akses Portal Dokumen PPI
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Atur izin unggah, validasi Komite PPI, unduh, dan ekspor dokumen untuk setiap peran staff rumah sakit.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingPortalAccess}
                onClick={() => void handleSavePortalAccessRules()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPortalAccess ? 'Menyimpan...' : 'Simpan Hak Akses'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {(
                [
                  {
                    key: 'allowAuditorUpload',
                    title: 'Auditor / Kepala Unit Unggah Dokumen',
                    desc: 'Izinkan Auditor & Kepala Unit menambahkan SPO, RTL, atau bukti perbaikan ke arsip.',
                  },
                  {
                    key: 'allowAuditorExport',
                    title: 'Auditor Ekspor Laporan Dokumen',
                    desc: 'Izinkan Auditor mengunduh rekap dokumen & log dalam format Excel, CSV, atau PDF.',
                  },
                  {
                    key: 'allowViewerDownload',
                    title: 'Viewer Membuka & Unduh Dokumen',
                    desc: 'Izinkan peran Viewer (Manajemen/Mutu) membuka tautan dokumen yang telah terverifikasi.',
                  },
                  {
                    key: 'allowViewerExport',
                    title: 'Viewer Ekspor Tabel Dokumen',
                    desc: 'Izinkan peran Viewer mengekspor daftar induk arsip dokumen PPI ke Excel/CSV.',
                  },
                  {
                    key: 'requireCommitteeValidation',
                    title: 'Wajib Validasi Komite PPI',
                    desc: 'Setiap dokumen baru dari unit otomatis berstatus "Menunggu" hingga disetujui Admin/IPCN.',
                  },
                  {
                    key: 'logAllDocumentViews',
                    title: 'Catat Otomatis Log Aktivitas',
                    desc: 'Rekam setiap aksi unggah, unduh, ekspor, dan validasi ke sheet DOCUMENT_LOGS.',
                  },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9]/70 px-3.5 py-3 cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={portalAccess[item.key]}
                    onChange={(e) =>
                      setPortalAccess((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="mt-0.5 w-4 h-4 rounded accent-[#008996] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0E3A63]">{item.title}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </label>
              ))}
            </div>

            {/* Registered Staff Accounts Summary */}
            <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#0E3A63]">
                    Akun Staff Terdaftar ({staffUsers.length} akun)
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Daftar akun staff yang memiliki akses ke portal audit &amp; dokumen PPI sesuai peran.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePage('pengaturan')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] whitespace-nowrap cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#008996]" />
                  <span>Kelola &amp; Reset Password Staff</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      <th className="py-2.5 px-3.5">Username</th>
                      <th className="py-2.5 px-3.5">Nama Lengkap</th>
                      <th className="py-2.5 px-3.5">Peran</th>
                      <th className="py-2.5 px-3.5">Unit RS</th>
                      <th className="py-2.5 px-3.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {staffUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#F8FAFC]/80">
                        <td className="py-2.5 px-3.5 font-mono font-bold text-[#0E3A63]">{u.username}</td>
                        <td className="py-2.5 px-3.5">
                          <span className="font-semibold text-[#0E3A63]">{u.fullName}</span>
                          {u.email && (
                            <span className="block text-[11px] text-[#64748B]">{u.email}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-[#334155] font-semibold">
                          {getRoleLabel(u.role)}
                        </td>
                        <td className="py-2.5 px-3.5 text-[#475569]">{u.unit}</td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`text-xs font-bold ${
                              u.active ? 'text-[#059669]' : 'text-rose-600'
                            }`}
                          >
                            {u.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: UNGGAH / TAMBAH DOKUMEN PPI                                */}
      {/* ================================================================= */}
      <GlassModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Unggah / Tambah Arsip Dokumen PPI"
        subtitle="Tersimpan ke SAVED_DOCUMENTS dan otomatis tercatat dalam DOCUMENT_LOGS"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateSavedDoc} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0E3A63] mb-1">
                Nomor Dokumen / SPO
              </label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="SPO/PPI/MHK/021/2026"
                className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:text-sm text-[#0E3A63] focus:border-[#008996] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0E3A63] mb-1">
                Format File
              </label>
              <select
                value={docFormat}
                onChange={(e) => setDocFormat(e.target.value as SavedDocumentFormat)}
                className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:text-sm text-[#0E3A63] focus:border-[#008996] focus:outline-none"
              >
                <option value="PDF">PDF</option>
                <option value="DOCX">DOCX</option>
                <option value="XLSX">XLSX</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E3A63] mb-1">
              Judul Dokumen PPI *
            </label>
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Contoh: SPO Pemrosesan Alat Medis CSSD & Sterilisasi"
              className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:text-sm text-[#0E3A63] focus:border-[#008996] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0E3A63] mb-1">Kategori</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as DocumentCategory)}
                className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#0E3A63] focus:border-[#008996] focus:outline-none"
              >
                {CATEGORY_FILTER_OPTIONS.filter((o) => o.value !== 'ALL').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0E3A63] mb-1">Unit Pemilik</label>
              <select
                value={docUnit}
                onChange={(e) => setDocUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#0E3A63] focus:border-[#008996] focus:outline-none"
              >
                {unitOptions.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0E3A63] mb-1">Status Validasi</label>
              <select
                value={docStatus}
                onChange={(e) => setDocStatus(e.target.value as DocumentValidationStatus)}
                className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#0E3A63] focus:border-[#008996] focus:outline-none"
              >
                <option value="Disetujui">Disetujui</option>
                <option value="Menunggu">Menunggu</option>
                <option value="Revisi">Revisi</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E3A63] mb-1">
              Tautan Dokumen (Google Drive / Portal RS)
            </label>
            <input
              type="url"
              value={docDriveUrl}
              onChange={(e) => setDocDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/..."
              className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:text-sm text-[#0E3A63] focus:border-[#008996] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0E3A63] mb-1">
              Catatan / Ringkasan Dokumen
            </label>
            <textarea
              rows={2}
              value={docNotes}
              onChange={(e) => setDocNotes(e.target.value)}
              placeholder="Ringkasan edisi, acuan standar akreditasi, atau keterangan revisi..."
              className="w-full px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs sm:text-sm text-[#0E3A63] focus:border-[#008996] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#475569] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submittingDoc}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{submittingDoc ? 'Menyimpan...' : 'Simpan Dokumen'}</span>
            </button>
          </div>
        </form>
      </GlassModal>

      {/* ================================================================= */}
      {/* MODAL: PREVIEW DOKUMEN (LOG AKTIVITAS)                            */}
      {/* ================================================================= */}
      <GlassModal
        open={Boolean(previewLog)}
        onClose={() => setPreviewLog(null)}
        title="Pratinjau Detail Aktivitas Dokumen"
        subtitle={previewLog ? `${previewLog.document_category} · ${previewLog.action_type}` : ''}
        maxWidthClass="max-w-lg"
      >
        {previewLog && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2.5">
              {previewLog.doc_number && (
                <p className="font-mono text-[11px] font-bold text-[#008996]">
                  {previewLog.doc_number}
                </p>
              )}
              <p className="text-sm font-extrabold text-[#0E3A63] leading-snug">
                {previewLog.document_title}
              </p>
              <p className="text-[#475569] leading-relaxed">{previewLog.document_metadata}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${getComplianceBadgeClass(
                    previewLog.compliance_or_status
                  )}`}
                >
                  {previewLog.compliance_or_status}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${getActionBadgeClass(
                    previewLog.action_type
                  )}`}
                >
                  {previewLog.action_type}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-white border border-[#E2E8F0] p-3.5">
              <div>
                <p className="text-[11px] text-[#64748B]">Pengguna</p>
                <p className="font-bold text-[#0E3A63]">{previewLog.user_name}</p>
                <p className="text-[11px] text-[#64748B] break-all">{previewLog.user_email}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Unit &amp; Peran</p>
                <p className="font-bold text-[#008996]">{previewLog.unit_name}</p>
                <p className="text-[11px] text-[#475569]">{previewLog.role}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Perangkat</p>
                <p className="font-semibold text-[#334155]">{previewLog.device_info}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Waktu Tercatat</p>
                <p className="font-semibold text-[#334155] tabular-nums">
                  {formatDateTimeId(previewLog.timestamp)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {isSafeExternalUrl(previewLog.file_url_or_payload) && (
                <a
                  href={previewLog.file_url_or_payload}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void logDocumentActivity({
                      document_category: previewLog.document_category,
                      action_type: 'Unduh File',
                      doc_number: previewLog.doc_number,
                      document_title: previewLog.document_title,
                      document_metadata: `Akses tautan file dari log ${previewLog.log_id}`,
                      compliance_or_status: previewLog.compliance_or_status,
                      unit_name: previewLog.unit_name,
                      file_url_or_payload: previewLog.file_url_or_payload,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008996] hover:bg-[#007682] text-white text-xs font-bold"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Buka Tautan Dokumen</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setPreviewLog(null)}
                className="px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </GlassModal>

      {/* ================================================================= */}
      {/* MODAL: PREVIEW DOKUMEN TERSIMPAN (SAVED_DOCUMENTS)                */}
      {/* ================================================================= */}
      <GlassModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title="Pratinjau Arsip Dokumen PPI"
        subtitle={previewDoc ? `${previewDoc.doc_number} · ${previewDoc.category}` : ''}
        maxWidthClass="max-w-lg"
      >
        {previewDoc && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-[#008996]">
                  {previewDoc.doc_number}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#0E3A63] text-white font-mono text-[10.5px] font-bold">
                  {previewDoc.file_format}
                </span>
              </div>
              <p className="text-sm font-extrabold text-[#0E3A63] leading-snug">
                {previewDoc.doc_title}
              </p>
              {previewDoc.notes && (
                <p className="text-[#475569] leading-relaxed">{previewDoc.notes}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-white border border-[#E2E8F0] p-3.5">
              <div>
                <p className="text-[11px] text-[#64748B]">Unit Pemilik</p>
                <p className="font-bold text-[#0E3A63]">{previewDoc.unit_owner}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Status Validasi</p>
                <span
                  className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${getComplianceBadgeClass(
                    previewDoc.validation_status
                  )}`}
                >
                  {previewDoc.validation_status}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Diunggah Oleh</p>
                <p className="font-semibold text-[#334155]">{previewDoc.uploaded_by}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Terakhir Diperbarui</p>
                <p className="font-semibold text-[#334155] tabular-nums">
                  {formatDateTimeId(previewDoc.updated_at)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {isSafeExternalUrl(previewDoc.drive_url) ? (
                <a
                  href={previewDoc.drive_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void logDocumentActivity({
                      document_category: previewDoc.category,
                      action_type: 'Unduh File',
                      doc_number: previewDoc.doc_number,
                      document_title: previewDoc.doc_title,
                      document_metadata: `No. ${previewDoc.doc_number} · Format ${previewDoc.file_format}`,
                      compliance_or_status:
                        previewDoc.validation_status === 'Disetujui'
                          ? 'Terverifikasi'
                          : previewDoc.validation_status,
                      unit_name: previewDoc.unit_owner,
                      file_url_or_payload: previewDoc.drive_url,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#008996] hover:bg-[#007682] text-white text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Dokumen di Drive / Portal</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B] mr-auto">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                  Belum ada tautan Drive/Portal terlampir.
                </span>
              )}
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-xs font-bold text-[#0E3A63] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </GlassModal>

      {/* ================================================================= */}
      {/* MODAL: LIHAT CODE.GS                                              */}
      {/* ================================================================= */}
      <GlassModal
        open={codeModalOpen}
        onClose={() => setCodeModalOpen(false)}
        title="Skrip Google Apps Script (Code.gs)"
        subtitle="Mendukung 12 sheet relasional & sinkronisasi dua arah GET ?action=pull_all / POST push"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#475569]">
              Salin seluruh kode di bawah ini ke Editor Apps Script Spreadsheet{' '}
              <strong className="text-[#0E3A63]">{spreadsheetName}</strong> lalu Deploy Web App (Akses: Anyone).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCodeGs()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#008996] hover:bg-[#007682] text-white text-xs font-bold cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Tersalin' : 'Salin Semua'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadCodeGs()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F2F5F9] text-[#0E3A63] text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#008996]" />
                <span>Unduh Code.gs</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadGasZip()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E3A63] hover:bg-[#164E87] text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh .zip</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-[#0F172A] text-slate-100 border border-slate-700 overflow-hidden">
            <div className="px-4 py-2 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between text-[11px] font-mono text-slate-300">
              <span>Code.gs · 12 Relational Tables</span>
              <span>{codeGsContent ? `${codeGsContent.split('\n').length} baris` : ''}</span>
            </div>
            <pre className="p-4 text-[11.5px] font-mono leading-relaxed overflow-auto max-h-[55vh] whitespace-pre">
              {loadingGasFiles
                ? 'Memuat Code.gs...'
                : codeGsContent || 'File Code.gs tidak ditemukan.'}
            </pre>
          </div>
        </div>
      </GlassModal>
    </div>
  );
};

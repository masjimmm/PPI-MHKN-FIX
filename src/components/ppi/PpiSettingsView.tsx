import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  ExternalLink,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { isValidGasExecUrl, usePpiStore } from '../../context/PpiStore';
import {
  getRoleLabel,
  isSuperAdminRole,
  type AppSettings,
  type FullAppState,
  type MasterCategory,
  type MasterChecklistItem,
  type UserAccount,
  type UserRole,
} from '../../types/ppi';
import { downloadGasBundleZip } from '../../utils/ppiExport';
import { GlassModal } from './GlassModal';

type AdminTab = 'users' | 'categories' | 'hospital' | 'sheets' | 'logs';

export const PpiSettingsView: React.FC = () => {
  const {
    currentUser,
    state,
    activeGasUrl,
    setActiveGasUrl,
    apiFetch,
    refreshState,
    updateSettingsLocal,
    replaceStateLocal,
    notify,
  } = usePpiStore();
  const [tab, setTab] = useState<AdminTab>('users');

  // --- Users state ---
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [uUsername, setUUsername] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uRole, setURole] = useState<UserRole>('auditor');
  const [uUnit, setUUnit] = useState('Komite PPI');
  const [uEmail, setUEmail] = useState('');
  const [uPassword, setUPassword] = useState('');

  // Reset credentials modal
  const [resetUser, setResetUser] = useState<UserAccount | null>(null);
  const [resetUsername, setResetUsername] = useState('');
  const [resetPassword, setResetPassword] = useState('');

  // --- Categories & Checklists state ---
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newChkCode, setNewChkCode] = useState('');
  const [newChkQuestion, setNewChkQuestion] = useState('');
  const [newChkRef, setNewChkRef] = useState('');

  // --- Hospital & Target Settings ---
  const [hospitalName, setHospitalName] = useState(state?.settings.hospitalName || 'Mayapada Hospital Kuningan');
  const [hospitalAddress, setHospitalAddress] = useState(state?.settings.hospitalAddress || '');
  const [appName, setAppName] = useState(state?.settings.appName || 'Dashboard Audit Supervisi PPI');
  const [auditPeriodLabel, setAuditPeriodLabel] = useState(state?.settings.auditPeriodLabel || '');
  const [complianceTarget, setComplianceTarget] = useState(state?.settings.complianceTarget ?? 85);
  // Separate draft input state from activeGasUrl (persisted in localStorage & used for fetch/sync)
  const [draftGasUrl, setDraftGasUrl] = useState(activeGasUrl || state?.settings.gasWebAppUrl || '');
  const [spreadsheetName, setSpreadsheetName] = useState(state?.settings.spreadsheetName || 'MHK_PPI_AUDIT_DATABASE');
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(state?.settings.spreadsheetUrl || '');
  const [autoSyncGas, setAutoSyncGas] = useState(Boolean(state?.settings.autoSyncGas));

  const [busy, setBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const lastSettingsSigRef = useRef<string>('');
  const dirtyHospitalRef = useRef<boolean>(false);
  const dirtySheetsRef = useRef<boolean>(false);

  useEffect(() => {
    const s = state?.settings;
    if (!s) return;
    const effectiveGasUrl = activeGasUrl || s.gasWebAppUrl || '';
    const sig = JSON.stringify({
      hospitalName: s.hospitalName || '',
      hospitalAddress: s.hospitalAddress || '',
      appName: s.appName || '',
      auditPeriodLabel: s.auditPeriodLabel || '',
      complianceTarget: s.complianceTarget ?? 85,
      gasWebAppUrl: effectiveGasUrl,
      spreadsheetName: s.spreadsheetName || '',
      spreadsheetUrl: s.spreadsheetUrl || '',
      autoSyncGas: Boolean(s.autoSyncGas),
    });
    if (sig === lastSettingsSigRef.current) return;
    lastSettingsSigRef.current = sig;
    if (!dirtyHospitalRef.current) {
      setHospitalName(s.hospitalName || 'Mayapada Hospital Kuningan');
      setHospitalAddress(s.hospitalAddress || '');
      setAppName(s.appName || 'Dashboard Audit Supervisi PPI');
      setAuditPeriodLabel(s.auditPeriodLabel || '');
      setComplianceTarget(s.complianceTarget ?? 85);
    }
    if (!dirtySheetsRef.current) {
      setDraftGasUrl(effectiveGasUrl);
      setSpreadsheetName(s.spreadsheetName || 'MHK_PPI_AUDIT_DATABASE');
      setSpreadsheetUrl(s.spreadsheetUrl || '');
      setAutoSyncGas(Boolean(s.autoSyncGas));
    }
  }, [activeGasUrl, state?.settings]);

  useEffect(() => {
    if (!selectedCatId && state?.categories[0]) {
      setSelectedCatId(state.categories[0].id);
    }
  }, [selectedCatId, state?.categories]);

  const users = state?.users ?? [];
  const categories = state?.categories ?? [];
  const checklists = state?.checklists ?? [];
  const logs = state?.logs ?? [];
  const canAssignSuperAdmin = isSuperAdminRole(currentUser?.role);

  // --- User Handlers ---
  const openAddUser = () => {
    setEditingUser(null);
    setUUsername('');
    setUFullName('');
    setURole('auditor');
    setUUnit('Komite PPI');
    setUEmail('');
    setUPassword('');
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setUUsername(u.username);
    setUFullName(u.fullName);
    setURole(u.role);
    setUUnit(u.unit);
    setUEmail(u.email);
    setUPassword('');
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const url = editingUser ? `/api/users/${editingUser.id}` : '/api/users';
    const method = editingUser ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      body: JSON.stringify({
        username: uUsername,
        fullName: uFullName,
        role: uRole,
        unit: uUnit,
        email: uEmail,
        password: uPassword || undefined,
      }),
    });
    setBusy(false);
    if (res.ok) {
      notify('success', editingUser ? 'Pengguna berhasil diperbarui.' : 'Pengguna baru berhasil ditambahkan.');
      setUserModalOpen(false);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menyimpan pengguna.');
    }
  };

  const handleResetCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setBusy(true);
    const res = await apiFetch(`/api/users/${resetUser.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({
        newUsername: resetUsername.trim() || undefined,
        newPassword: resetPassword || undefined,
      }),
    });
    setBusy(false);
    if (res.ok) {
      notify('success', `Kredensial ${resetUser.fullName} berhasil direset.`);
      setResetUser(null);
      setResetUsername('');
      setResetPassword('');
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal mereset kredensial.');
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    const res = await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
    if (res.ok) {
      notify('success', `Akun ${u.username} dihapus.`);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menghapus akun.');
    }
  };

  // --- Category & Checklist Handlers ---
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    const res = await apiFetch<{ ok: true; category: MasterCategory }>('/api/master/categories', {
      method: 'POST',
      body: JSON.stringify({ name: newCatName, code: newCatCode, description: newCatDesc }),
    });
    setBusy(false);
    if (res.ok && res.data?.category) {
      notify('success', `Kategori "${res.data.category.name}" ditambahkan.`);
      setNewCatName('');
      setNewCatCode('');
      setNewCatDesc('');
      setSelectedCatId(res.data.category.id);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menambah kategori.');
    }
  };

  const handleDeleteCategory = async (cat: MasterCategory) => {
    const res = await apiFetch(`/api/master/categories/${cat.id}`, { method: 'DELETE' });
    if (res.ok) {
      notify('success', `Kategori "${cat.name}" dihapus.`);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menghapus kategori.');
    }
  };

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCatId || !newChkQuestion.trim()) return;
    setBusy(true);
    const res = await apiFetch('/api/master/checklists', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: selectedCatId,
        code: newChkCode,
        question: newChkQuestion,
        standardRef: newChkRef,
      }),
    });
    setBusy(false);
    if (res.ok) {
      notify('success', 'Pertanyaan checklist berhasil ditambahkan.');
      setNewChkCode('');
      setNewChkQuestion('');
      setNewChkRef('');
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menambah checklist.');
    }
  };

  const handleDeleteChecklist = async (item: MasterChecklistItem) => {
    const res = await apiFetch(`/api/master/checklists/${item.id}`, { method: 'DELETE' });
    if (res.ok) {
      notify('success', 'Item checklist dihapus.');
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menghapus item.');
    }
  };

  // --- Settings & Google Sheets Handlers ---
  const handleSaveSettings = async (e?: React.FormEvent, scope: 'all' | 'hospital' | 'sheets' = 'all') => {
    if (e) e.preventDefault();
    setBusy(true);
    const trimmedDraftGasUrl = draftGasUrl.trim();
    const effectiveAutoSync = isValidGasExecUrl(trimmedDraftGasUrl) ? autoSyncGas : false;

    const payload: Record<string, unknown> =
      scope === 'hospital'
        ? {
            hospitalName,
            hospitalAddress,
            appName,
            auditPeriodLabel,
            complianceTarget,
          }
        : scope === 'sheets'
        ? {
            gasWebAppUrl: trimmedDraftGasUrl,
            spreadsheetName,
            spreadsheetUrl,
            autoSyncGas: effectiveAutoSync,
          }
        : {
            hospitalName,
            hospitalAddress,
            appName,
            auditPeriodLabel,
            complianceTarget,
            gasWebAppUrl: trimmedDraftGasUrl,
            spreadsheetName,
            spreadsheetUrl,
            autoSyncGas: effectiveAutoSync,
          };

    const res = await apiFetch<{ ok: true; settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setBusy(false);
    if (res.ok) {
      if (scope === 'hospital' || scope === 'all') dirtyHospitalRef.current = false;
      if (scope === 'sheets' || scope === 'all') dirtySheetsRef.current = false;
      if (res.data?.settings) {
        const savedGasUrl = (res.data.settings.gasWebAppUrl || '').trim();
        if (scope === 'sheets' || scope === 'all') {
          setActiveGasUrl(savedGasUrl);
          setDraftGasUrl(savedGasUrl);
          setSpreadsheetName(res.data.settings.spreadsheetName || 'MHK_PPI_AUDIT_DATABASE');
          setSpreadsheetUrl(res.data.settings.spreadsheetUrl || '');
          setAutoSyncGas(Boolean(res.data.settings.autoSyncGas));
        }
        if (scope === 'hospital' || scope === 'all') {
          setHospitalName(res.data.settings.hospitalName || 'Mayapada Hospital Kuningan');
          setHospitalAddress(res.data.settings.hospitalAddress || '');
          setAppName(res.data.settings.appName || 'Dashboard Audit Supervisi PPI');
          setAuditPeriodLabel(res.data.settings.auditPeriodLabel || '');
          setComplianceTarget(res.data.settings.complianceTarget ?? 85);
        }
        updateSettingsLocal(res.data.settings);
      } else {
        if (scope === 'sheets' || scope === 'all') {
          setActiveGasUrl(trimmedDraftGasUrl);
        }
        await refreshState();
      }
      notify('success', 'Pengaturan sistem berhasil disimpan.');
    } else {
      notify('error', res.error || 'Gagal menyimpan pengaturan.');
    }
  };

  const handleGasSync = async (action: 'test' | 'init' | 'push' | 'pull') => {
    const activeTargetUrl = activeGasUrl.trim();
    if (draftGasUrl.trim() !== activeTargetUrl) {
      notify('info', 'URL Web App yang diubah belum disimpan. Klik tombol "Simpan URL" terlebih dahulu.');
      return;
    }
    if (!activeTargetUrl || !isValidGasExecUrl(activeTargetUrl)) {
      notify(
        'error',
        'URL Web App aktif belum valid. Simpan URL Google Apps Script yang diawali https://script.google.com/macros/s/ dan diakhiri /exec terlebih dahulu.'
      );
      return;
    }

    setSyncBusy(true);
    const res = await apiFetch<{ ok: true; message: string; state?: FullAppState }>('/api/gas/sync', {
      method: 'POST',
      body: JSON.stringify({
        action,
        webAppUrl: activeTargetUrl,
        spreadsheetName,
        spreadsheetUrl,
        autoSyncGas: isValidGasExecUrl(activeTargetUrl) ? autoSyncGas : false,
      }),
    });
    setSyncBusy(false);
    if (res.ok) {
      dirtySheetsRef.current = false;
      if (res.data?.state) {
        const syncedUrl = (res.data.state.settings.gasWebAppUrl || activeTargetUrl).trim();
        setActiveGasUrl(syncedUrl);
        replaceStateLocal(res.data.state);
        setDraftGasUrl(syncedUrl);
        setSpreadsheetName(res.data.state.settings.spreadsheetName || 'MHK_PPI_AUDIT_DATABASE');
        setSpreadsheetUrl(res.data.state.settings.spreadsheetUrl || '');
        setAutoSyncGas(Boolean(res.data.state.settings.autoSyncGas));
      } else {
        await refreshState();
      }
      notify('success', res.data?.message || `Sinkronisasi ${action} berhasil.`);
    } else {
      notify('error', res.error || 'Operasi Google Sheets gagal.');
    }
  };

  const handleDownloadGasZip = async () => {
    const res = await apiFetch<{ ok: true; files: Array<{ name: string; content: string }> }>('/api/gas/files');
    if (res.ok && res.data?.files) {
      await downloadGasBundleZip(res.data.files);
      notify('success', 'Paket Google Apps Script (.zip) berhasil diunduh.');
    } else {
      notify('error', res.error || 'Gagal mengunduh paket GAS.');
    }
  };

  const hasValidActiveGasUrl = isValidGasExecUrl(activeGasUrl);
  const hasUnsavedGasDraft = draftGasUrl.trim() !== activeGasUrl.trim();
  const syncStatus = state?.settings.lastGasSyncStatus || 'idle';
  const syncStatusText = syncBusy
    ? 'Syncing...'
    : !hasValidActiveGasUrl
    ? 'Belum Terhubung'
    : syncStatus === 'success'
    ? 'Connected'
    : syncStatus === 'error'
    ? 'Failed'
    : 'Siap Terhubung';

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#159D98]">PANEL ADMINISTRATOR &amp; INTEGRASI</p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
              Admin &amp; Pengaturan Sistem
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5">
              Kelola pengguna (4 role), kategori &amp; checklist dinamis, target kepatuhan, Google Sheets, dan log audit.
            </p>
          </div>
        </div>
      </section>

      {/* Segmented Tabs */}
      <section className="flex flex-wrap gap-2">
        {(
          [
            { id: 'users', label: 'Pengguna & Role', icon: Users },
            { id: 'categories', label: 'Kategori & Checklist', icon: ClipboardList },
            { id: 'hospital', label: 'Target & Identitas RS', icon: Shield },
            { id: 'sheets', label: 'Google Sheets & GAS', icon: Database },
            { id: 'logs', label: 'Audit Log', icon: History },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 rounded-full text-xs font-bold inline-flex items-center gap-2 transition-all ${
                active ? 'glass-btn-primary' : 'glass-btn text-[#163B55]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </section>

      {/* TAB 1: USERS & 4 ROLES */}
      {tab === 'users' && (
        <section className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#064B78] font-display">Manajemen Akun Pengguna</h2>
              <p className="text-xs text-[#78909C]">Role tersedia: Super Admin, Admin / IPCN, Auditor, dan Viewer.</p>
            </div>
            <button type="button" onClick={openAddUser} className="glass-btn-primary px-4 py-2 text-xs font-bold">
              <Plus className="w-3.5 h-3.5" />
              Tambah Pengguna
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#064B78]/10 text-[#064B78]">
                  <th className="py-2.5 px-3 font-bold">Nama Lengkap</th>
                  <th className="py-2.5 px-3 font-bold">Username</th>
                  <th className="py-2.5 px-3 font-bold">Role</th>
                  <th className="py-2.5 px-3 font-bold">Unit</th>
                  <th className="py-2.5 px-3 font-bold">Status</th>
                  <th className="py-2.5 px-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#064B78]/8">
                {users.map((u) => (
                  <tr key={u.id} className="glass-table-row">
                    <td className="py-2.5 px-3 font-bold text-[#064B78]">{u.fullName}</td>
                    <td className="py-2.5 px-3 font-mono text-[#163B55]">{u.username}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#159D98]">{getRoleLabel(u.role)}</td>
                    <td className="py-2.5 px-3 text-[#78909C]">{u.unit}</td>
                    <td className="py-2.5 px-3 font-bold">
                      <span className={u.active ? 'text-[#16A36A]' : 'text-[#F04452]'}>
                        {u.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="glass-btn px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUser(u);
                          setResetUsername(u.username);
                          setResetPassword('');
                        }}
                        className="glass-btn px-2.5 py-1 text-[11px] font-semibold text-[#1687B8]"
                      >
                        <KeyRound className="w-3 h-3" />
                        Reset
                      </button>
                      {u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteUser(u)}
                          className="glass-btn px-2 py-1 text-[11px] font-semibold text-[#F04452]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: CATEGORIES & CHECKLISTS */}
      {tab === 'categories' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="glass-card p-5 lg:col-span-5 space-y-4">
            <h2 className="text-sm font-bold text-[#064B78] font-display">Kategori Audit PPI ({categories.length})</h2>
            <div className="space-y-2">
              {categories.map((c) => {
                const active = selectedCatId === c.id;
                const itemCount = checklists.filter((k) => k.categoryId === c.id).length;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCatId(c.id)}
                    className={`rounded-[16px] p-3 cursor-pointer flex items-center justify-between gap-2 border transition-all ${
                      active
                        ? 'bg-[#064B78] text-white border-transparent shadow-md'
                        : 'bg-white/70 hover:bg-white border-white text-[#163B55]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{c.name}</p>
                      <p className={`text-[11px] ${active ? 'text-white/75' : 'text-[#78909C]'}`}>
                        {itemCount} indikator checklist
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCategory(c);
                      }}
                      className={`p-1.5 rounded-full ${active ? 'hover:bg-white/20 text-white' : 'hover:bg-[#F04452]/10 text-[#F04452]'}`}
                      title="Hapus Kategori"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddCategory} className="pt-3 border-t border-[#064B78]/10 space-y-2.5">
              <p className="text-xs font-bold text-[#064B78]">Tambah Kategori Baru</p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nama kategori"
                  className="glass-input col-span-2 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newCatCode}
                  onChange={(e) => setNewCatCode(e.target.value)}
                  placeholder="Kode"
                  className="glass-input px-3 py-2 text-xs font-mono"
                />
              </div>
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Deskripsi singkat kategori..."
                className="glass-input w-full px-3 py-2 text-xs"
              />
              <button type="submit" disabled={busy} className="glass-btn-primary w-full py-2 text-xs font-bold">
                <Plus className="w-3.5 h-3.5" />
                Tambah Kategori
              </button>
            </form>
          </div>

          <div className="glass-card p-5 lg:col-span-7 space-y-4">
            <h2 className="text-sm font-bold text-[#064B78] font-display">
              Item Checklist — {categories.find((c) => c.id === selectedCatId)?.name || 'Pilih Kategori'}
            </h2>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {checklists
                .filter((k) => k.categoryId === selectedCatId)
                .sort((a, b) => a.order - b.order)
                .map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-[14px] bg-white/75 border border-white px-3.5 py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#163B55]">
                        <span className="font-mono font-bold text-[#159D98] mr-1.5">{idx + 1}.</span>
                        {item.question}
                      </p>
                      <p className="text-[11px] text-[#78909C] mt-0.5">
                        {item.code} · {item.standardRef}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteChecklist(item)}
                      className="text-[#F04452] hover:text-[#C81E2B] p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>

            <form onSubmit={handleAddChecklist} className="pt-3 border-t border-[#064B78]/10 space-y-2.5">
              <p className="text-xs font-bold text-[#064B78]">Tambah Pertanyaan Checklist</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newChkCode}
                  onChange={(e) => setNewChkCode(e.target.value)}
                  placeholder="Kode (mis. HH-06)"
                  className="glass-input px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={newChkRef}
                  onChange={(e) => setNewChkRef(e.target.value)}
                  placeholder="Referensi Standar (WHO / PMK)"
                  className="glass-input sm:col-span-2 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={newChkQuestion}
                onChange={(e) => setNewChkQuestion(e.target.value)}
                placeholder="Tuliskan indikator penilaian checklist..."
                className="glass-input w-full px-3 py-2 text-xs"
              />
              <button type="submit" disabled={busy || !selectedCatId} className="glass-btn-primary px-4 py-2 text-xs font-bold">
                <Plus className="w-3.5 h-3.5" />
                Simpan Pertanyaan
              </button>
            </form>
          </div>
        </section>
      )}

      {/* TAB 3: HOSPITAL & TARGET SETTINGS */}
      {tab === 'hospital' && (
        <form onSubmit={(e) => void handleSaveSettings(e, 'hospital')} className="glass-card p-5 space-y-4 max-w-2xl">
          <h2 className="text-sm font-bold text-[#064B78] font-display">Identitas Rumah Sakit &amp; Target Kepatuhan</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Nama Rumah Sakit</label>
              <input
                type="text"
                value={hospitalName}
                onChange={(e) => {
                  dirtyHospitalRef.current = true;
                  setHospitalName(e.target.value);
                }}
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Judul Aplikasi</label>
              <input
                type="text"
                value={appName}
                onChange={(e) => {
                  dirtyHospitalRef.current = true;
                  setAppName(e.target.value);
                }}
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Alamat Rumah Sakit</label>
              <input
                type="text"
                value={hospitalAddress}
                onChange={(e) => {
                  dirtyHospitalRef.current = true;
                  setHospitalAddress(e.target.value);
                }}
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Label Periode Audit</label>
              <input
                type="text"
                value={auditPeriodLabel}
                onChange={(e) => {
                  dirtyHospitalRef.current = true;
                  setAuditPeriodLabel(e.target.value);
                }}
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Target Kepatuhan PPI (%)</label>
              <input
                type="number"
                min={50}
                max={100}
                value={complianceTarget}
                onChange={(e) => {
                  dirtyHospitalRef.current = true;
                  setComplianceTarget(Number(e.target.value));
                }}
                className="glass-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="glass-btn-primary px-5 py-2.5 text-xs font-bold">
              <Save className="w-4 h-4" />
              {busy ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: GOOGLE SHEETS & APPS SCRIPT */}
      {tab === 'sheets' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="glass-card p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#064B78] font-display">Integrasi Database Google Sheets</h2>
                <p className="text-xs text-[#78909C]">
                  Status: <strong className={syncStatus === 'success' ? 'text-[#16A36A]' : syncStatus === 'error' ? 'text-[#F04452]' : 'text-[#064B78]'}>{syncStatusText}</strong>
                  {state?.settings.lastGasSyncAt && (
                    <> · Last Synced: <span className="font-mono">{new Date(state.settings.lastGasSyncAt).toLocaleString('id-ID')}</span></>
                  )}
                </p>
              </div>
              {spreadsheetUrl && /^https?:\/\//i.test(spreadsheetUrl.trim()) && (
                <a
                  href={spreadsheetUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="glass-btn px-3 py-1.5 text-xs font-bold text-[#16A36A]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Spreadsheet
                </a>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#163B55] mb-1">URL Web App Google Apps Script</label>
                <input
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={draftGasUrl}
                  onChange={(e) => {
                    dirtySheetsRef.current = true;
                    setDraftGasUrl(e.target.value);
                  }}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="glass-input w-full px-3 py-2 text-xs font-mono"
                />
                {hasUnsavedGasDraft && (
                  <p className="mt-1 text-[11px] font-medium text-[#B45309]">
                    Perubahan URL belum disimpan — klik tombol &ldquo;Simpan URL&rdquo; untuk mengaktifkan koneksi.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#163B55] mb-1">Nama Spreadsheet</label>
                  <input
                    type="text"
                    value={spreadsheetName}
                    onChange={(e) => {
                      dirtySheetsRef.current = true;
                      setSpreadsheetName(e.target.value);
                    }}
                    className="glass-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#163B55] mb-1">Link Spreadsheet (Opsional)</label>
                  <input
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    value={spreadsheetUrl}
                    onChange={(e) => {
                      dirtySheetsRef.current = true;
                      setSpreadsheetUrl(e.target.value);
                    }}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="glass-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#163B55] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncGas}
                    onChange={(e) => {
                      dirtySheetsRef.current = true;
                      setAutoSyncGas(e.target.checked);
                    }}
                    className="w-4 h-4 accent-[#159D98]"
                  />
                  <span>Sinkronisasi otomatis ke Google Sheets setiap perubahan data</span>
                </label>
                {autoSyncGas && !hasValidActiveGasUrl && (
                  <p className="text-[11px] text-[#78909C]">
                    Sinkronisasi otomatis baru berjalan setelah URL Web App valid (<span className="font-mono">https://script.google.com/macros/s/.../exec</span>) disimpan.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button type="button" disabled={busy} onClick={() => void handleSaveSettings(undefined, 'sheets')} className="glass-btn px-4 py-2 text-xs font-bold text-[#064B78]">
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan URL'}
              </button>
              <button type="button" disabled={syncBusy} onClick={() => void handleGasSync('test')} className="glass-btn px-4 py-2 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A36A]" />
                Uji Koneksi
              </button>
              <button type="button" disabled={syncBusy} onClick={() => void handleGasSync('init')} className="glass-btn px-4 py-2 text-xs font-semibold">
                Inisialisasi 9 Sheet
              </button>
              <button type="button" disabled={syncBusy} onClick={() => void handleGasSync('push')} className="glass-btn-primary px-4 py-2 text-xs font-bold">
                <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                Sinkronkan Sekarang (Push)
              </button>
              <button type="button" disabled={syncBusy} onClick={() => void handleGasSync('pull')} className="glass-btn px-4 py-2 text-xs font-semibold">
                Tarik Data (Pull)
              </button>
            </div>
          </div>

          <div className="glass-card p-5 lg:col-span-5 space-y-3">
            <h3 className="text-sm font-bold text-[#064B78] font-display">Paket Google Apps Script (9 Sheet)</h3>
            <p className="text-xs text-[#78909C] leading-relaxed">
              Unduh file modular <strong>Code.gs</strong>, <strong>Index.html</strong>, <strong>Style.html</strong>, dan <strong>JavaScript.html</strong> yang otomatis membuat 9 sheet relasional:
            </p>
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px] font-semibold text-[#064B78]">
              {['USERS', 'UNITS', 'CATEGORIES', 'CHECKLIST', 'AUDIT_HEADER', 'AUDIT_DETAIL', 'SIGNATURE', 'FOLLOW_UP', 'AUDIT_LOG'].map((sh) => (
                <div key={sh} className="rounded-[10px] bg-white/75 border border-white px-2 py-1.5 text-center truncate">
                  {sh}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => void handleDownloadGasZip()} className="glass-btn-primary w-full py-2.5 text-xs font-bold mt-2">
              <Download className="w-4 h-4" />
              Unduh Paket Google Apps Script (.zip)
            </button>
          </div>
        </section>
      )}

      {/* TAB 5: AUDIT LOG */}
      {tab === 'logs' && (
        <section className="glass-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#064B78] font-display">Audit Log Aktivitas Sistem ({logs.length})</h2>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#064B78]/10 text-[#064B78]">
                  <th className="py-2.5 px-3 font-bold">Waktu</th>
                  <th className="py-2.5 px-3 font-bold">Pengguna</th>
                  <th className="py-2.5 px-3 font-bold">Aksi</th>
                  <th className="py-2.5 px-3 font-bold">Entitas</th>
                  <th className="py-2.5 px-3 font-bold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#064B78]/8">
                {logs.map((l) => (
                  <tr key={l.id} className="glass-table-row">
                    <td className="py-2 px-3 font-mono text-[11px] text-[#78909C] whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 px-3 font-bold text-[#064B78] whitespace-nowrap">
                      {l.username} <span className="font-normal text-[#78909C]">({getRoleLabel(l.role)})</span>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#159D98] whitespace-nowrap">{l.action}</td>
                    <td className="py-2 px-3 font-mono text-[#78909C] whitespace-nowrap">{l.entityType}</td>
                    <td className="py-2 px-3 text-[#163B55]">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add/Edit User Modal */}
      <GlassModal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit Pengguna — ${editingUser.username}` : 'Tambah Pengguna Baru'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveUser} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Nama Lengkap *</label>
              <input type="text" required value={uFullName} onChange={(e) => setUFullName(e.target.value)} className="glass-input w-full px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Username *</label>
              <input type="text" required value={uUsername} onChange={(e) => setUUsername(e.target.value)} className="glass-input w-full px-3 py-2 text-xs font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Role Hak Akses *</label>
              <select value={uRole} onChange={(e) => setURole(e.target.value as UserRole)} className="glass-input w-full px-3 py-2 text-xs font-semibold">
                {canAssignSuperAdmin && <option value="super_admin">Super Admin</option>}
                <option value="admin">Admin / IPCN</option>
                <option value="auditor">Auditor</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Unit / Bagian</label>
              <input type="text" value={uUnit} onChange={(e) => setUUnit(e.target.value)} className="glass-input w-full px-3 py-2 text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Email</label>
              <input type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} className="glass-input w-full px-3 py-2 text-xs" />
            </div>
            {!editingUser && (
              <div>
                <label className="block text-xs font-semibold text-[#163B55] mb-1">Password Awal * (min. 6)</label>
                <input type="password" required value={uPassword} onChange={(e) => setUPassword(e.target.value)} className="glass-input w-full px-3 py-2 text-xs" />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserModalOpen(false)} className="glass-btn px-4 py-2 text-xs font-semibold">Batal</button>
            <button type="submit" disabled={busy} className="glass-btn-primary px-5 py-2 text-xs font-bold">
              {busy ? 'Menyimpan...' : 'Simpan Pengguna'}
            </button>
          </div>
        </form>
      </GlassModal>

      {/* Reset Credentials Modal */}
      <GlassModal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title={`Reset Username / Password — ${resetUser?.fullName || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleResetCredentials} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1">Username Baru (Opsional)</label>
            <input type="text" value={resetUsername} onChange={(e) => setResetUsername(e.target.value)} className="glass-input w-full px-3 py-2 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1">Password Baru (Opsional, min. 6 karakter)</label>
            <input type="password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="Kosongkan jika hanya mengganti username" className="glass-input w-full px-3 py-2 text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResetUser(null)} className="glass-btn px-4 py-2 text-xs font-semibold">Batal</button>
            <button type="submit" disabled={busy} className="glass-btn-primary px-5 py-2 text-xs font-bold">
              {busy ? 'Mereset...' : 'Simpan Reset'}
            </button>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};

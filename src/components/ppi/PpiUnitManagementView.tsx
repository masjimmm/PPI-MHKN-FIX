import React, { useMemo, useState } from 'react';
import { Building2, Edit3, ExternalLink, Plus, Power, Search } from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import { isAdminRole, type MasterUnit } from '../../types/ppi';
import { GlassModal } from './GlassModal';

const UNIT_TYPES = [
  'Gawat Darurat',
  'Rawat Inap',
  'Rawat Jalan',
  'Perawatan Intensif',
  'Tindakan & Bedah',
  'Penunjang Medis',
  'Layanan Khusus',
];

export const PpiUnitManagementView: React.FC = () => {
  const { currentUser, state, filteredAudits, navigateWithFilter, apiFetch, refreshState, notify } = usePpiStore();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<MasterUnit | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [unitType, setUnitType] = useState('Rawat Inap');
  const [floorOrArea, setFloorOrArea] = useState('');
  const [picName, setPicName] = useState('');
  const [saving, setSaving] = useState(false);

  const canManage = isAdminRole(currentUser?.role);
  const units = state?.units ?? [];
  const target = state?.settings.complianceTarget ?? 85;

  const enrichedUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units
      .filter((u) => {
        if (typeFilter !== 'ALL' && (u.unitType || '') !== typeFilter) return false;
        if (q && !`${u.name} ${u.code} ${u.picName} ${u.unitType || ''}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .map((u) => {
        const list = filteredAudits.filter((a) => a.unitId === u.id);
        const patuh = list.reduce((s, a) => s + a.totalCompliant, 0);
        const app = list.reduce((s, a) => s + a.totalApplicable, 0);
        const lastAudit = list[0]?.auditDate || '-';
        return {
          unit: u,
          totalAudits: list.length,
          compliance: app > 0 ? Math.round((patuh / app) * 1000) / 10 : null,
          lastAudit,
        };
      });
  }, [filteredAudits, search, typeFilter, units]);

  const openAdd = () => {
    setEditingUnit(null);
    setName('');
    setCode('');
    setUnitType('Rawat Inap');
    setFloorOrArea('');
    setPicName('');
    setModalOpen(true);
  };

  const openEdit = (u: MasterUnit) => {
    setEditingUnit(u);
    setName(u.name);
    setCode(u.code);
    setUnitType(u.unitType || 'Rawat Inap');
    setFloorOrArea(u.floorOrArea || '');
    setPicName(u.picName || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const url = editingUnit ? `/api/master/units/${editingUnit.id}` : '/api/master/units';
    const method = editingUnit ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      body: JSON.stringify({ name, code, unitType, floorOrArea, picName }),
    });
    setSaving(false);
    if (res.ok) {
      notify('success', editingUnit ? 'Data unit diperbarui.' : 'Unit baru berhasil ditambahkan.');
      setModalOpen(false);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menyimpan unit.');
    }
  };

  const handleToggleActive = async (u: MasterUnit) => {
    const res = await apiFetch(`/api/master/units/${u.id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !u.active }),
    });
    if (res.ok) {
      notify('success', `Unit ${u.name} ${!u.active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal mengubah status unit.');
    }
  };

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#1687B8] text-white flex items-center justify-center shadow-md shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#159D98]">DIREKTORI UNIT LAYANAN</p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
              Manajemen Unit Rumah Sakit
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5">
              {units.filter((u) => u.active).length} unit aktif terdaftar · Klik riwayat untuk melihat seluruh audit unit.
            </p>
          </div>
        </div>
        {canManage && (
          <button type="button" onClick={openAdd} className="glass-btn-primary px-4 py-2.5 text-xs font-bold shrink-0">
            <Plus className="w-4 h-4" />
            Tambah Unit
          </button>
        )}
      </section>

      <section className="glass-card p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#78909C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama unit, kode, atau penanggung jawab..."
            className="glass-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="glass-input px-3 py-2 text-xs font-semibold"
        >
          <option value="ALL">Semua Jenis Unit</option>
          {UNIT_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {enrichedUnits.map(({ unit, totalAudits, compliance, lastAudit }) => (
          <div
            key={unit.id}
            className={`glass-card p-4 flex flex-col justify-between gap-3 ${!unit.active ? 'opacity-60' : ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#064B78] font-display truncate">{unit.name}</p>
                <p className="text-[11px] text-[#78909C] mt-0.5">
                  {unit.unitType || 'Layanan Klinis'} · {unit.floorOrArea || 'Mayapada Kuningan'}
                </p>
                <p className="text-[11px] text-[#163B55] mt-1">
                  PIC: <span className="font-semibold">{unit.picName || 'Belum ditetapkan'}</span>
                </p>
              </div>
              <div className="text-right shrink-0">
                <p
                  className={`text-lg font-extrabold font-mono tabular-nums ${
                    compliance === null
                      ? 'text-[#94A3B8]'
                      : compliance >= target
                      ? 'text-[#16A36A]'
                      : compliance >= 70
                      ? 'text-[#D9820B]'
                      : 'text-[#F04452]'
                  }`}
                >
                  {compliance === null ? '—' : `${compliance}%`}
                </p>
                <p className="text-[10.5px] text-[#78909C]">{totalAudits} audit</p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#064B78]/10 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#78909C]">
                {unit.active ? 'Aktif' : 'Nonaktif'} · Audit terakhir: <span className="font-mono">{lastAudit}</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => navigateWithFilter('data_audit', { unitId: unit.id })}
                  className="glass-btn px-2.5 py-1 text-[11px] font-semibold text-[#1687B8]"
                  title="Riwayat Audit Unit"
                >
                  <ExternalLink className="w-3 h-3" />
                  Riwayat
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(unit)}
                      className="p-1.5 rounded-full hover:bg-white text-[#064B78]"
                      title="Edit Unit"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(unit)}
                      className={`p-1.5 rounded-full hover:bg-white ${unit.active ? 'text-[#F5A623]' : 'text-[#16A36A]'}`}
                      title={unit.active ? 'Nonaktifkan Unit' : 'Aktifkan Unit'}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </section>

      <GlassModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingUnit ? `Edit Unit — ${editingUnit.name}` : 'Tambah Unit Rumah Sakit'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Nama Unit *</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="glass-input w-full px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Kode Unit</label>
              <input type="text" value={code} onChange={(e) => setCode(e.target.value)} className="glass-input w-full px-3 py-2 text-xs font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Jenis Unit</label>
              <select value={unitType} onChange={(e) => setUnitType(e.target.value)} className="glass-input w-full px-3 py-2 text-xs font-semibold">
                {UNIT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Lokasi / Lantai</label>
              <input type="text" value={floorOrArea} onChange={(e) => setFloorOrArea(e.target.value)} placeholder="Contoh: Lantai 5" className="glass-input w-full px-3 py-2 text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1">Penanggung Jawab Unit (PIC)</label>
            <input type="text" value={picName} onChange={(e) => setPicName(e.target.value)} placeholder="Nama Kepala Ruangan / PIC" className="glass-input w-full px-3 py-2 text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="glass-btn px-4 py-2 text-xs font-semibold">Batal</button>
            <button type="submit" disabled={saving} className="glass-btn-primary px-5 py-2 text-xs font-bold">
              {saving ? 'Menyimpan...' : 'Simpan Unit'}
            </button>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};

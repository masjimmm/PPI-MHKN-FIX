import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Save,
  Send,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import type {
  AuditFindingEntry,
  AuditShift,
  DigitalSignatureRecord,
} from '../../types/ppi';
import { DigitalSignaturePad } from './DigitalSignaturePad';

const MIN_SECTIONS = 5;
const MAX_SECTIONS = 10;
const MAX_SUB_ITEMS = 6;

interface DraftFindingSection {
  id: string;
  categoryId: string;
  findings: string[];
  recommendations: string[];
  photoDataUrl: string;
  photoCaption: string;
  repairNotes: string[];
  repairPhotoDataUrl: string;
  repairPhotoCaption: string;
}

function createEmptySection(idx: number, defaultCategoryId: string): DraftFindingSection {
  return {
    id: `SEC-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    categoryId: defaultCategoryId,
    findings: [''],
    recommendations: [''],
    photoDataUrl: '',
    photoCaption: '',
    repairNotes: [''],
    repairPhotoDataUrl: '',
    repairPhotoCaption: '',
  };
}

function readImageAsCompressedDataUrl(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas tidak tersedia'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal memuat gambar.'));
    reader.readAsDataURL(file);
  });
}

function splitLegacyLines(list: string[] | undefined, legacyText: string | undefined): string[] {
  if (Array.isArray(list) && list.length > 0) {
    return list.map((s) => s.trim()).filter(Boolean);
  }
  if (legacyText && legacyText.trim()) {
    return legacyText
      .split(/\r?\n/)
      .map((line) => line.replace(/^\d+\.\s*/, '').trim())
      .filter(Boolean);
  }
  return [];
}

function formatNumberedText(items: string[]): string {
  const filled = items.map((s) => s.trim()).filter(Boolean);
  if (filled.length === 0) return '';
  if (filled.length === 1) return filled[0];
  return filled.map((item, idx) => `${idx + 1}. ${item}`).join('\n');
}

export const PpiInputAuditView: React.FC = () => {
  const {
    currentUser,
    state,
    nextAuditNumber,
    editingAudit,
    setEditingAudit,
    setActivePage,
    refreshState,
    notify,
    apiFetch,
    getNextAuditNumberForDate,
  } = usePpiStore();

  const activeUnits = useMemo(() => (state?.units ?? []).filter((u) => u.active), [state?.units]);
  const activeCategories = useMemo(
    () => (state?.categories ?? []).filter((c) => c.active),
    [state?.categories]
  );
  const defaultCategoryId = editingAudit?.categoryId || activeCategories[0]?.id || '';

  const [auditNumber, setAuditNumber] = useState(editingAudit?.auditNumber || nextAuditNumber);
  const [auditDate, setAuditDate] = useState(
    editingAudit?.auditDate || new Date().toISOString().slice(0, 10)
  );
  const [auditTime, setAuditTime] = useState(
    editingAudit?.auditTime || new Date().toTimeString().slice(0, 5)
  );
  const [shift, setShift] = useState<AuditShift>(editingAudit?.shift || 'Pagi');
  const [unitId, setUnitId] = useState(editingAudit?.unitId || activeUnits[0]?.id || '');
  const [auditedStaffName, setAuditedStaffName] = useState(editingAudit?.auditedStaffName || '');
  const [notes, setNotes] = useState(editingAudit?.notes || '');

  // Repeating stacked pairs of Box 3 (Ringkasan Temuan & Dokumentasi Lapangan) + Box 4 (Dokumentasi Perbaikan)
  const [sections, setSections] = useState<DraftFindingSection[]>(() => {
    if (editingAudit?.findingEntries && editingAudit.findingEntries.length > 0) {
      const mapped: DraftFindingSection[] = editingAudit.findingEntries
        .slice(0, MAX_SECTIONS)
        .map((e, idx) => ({
          id: e.id || `SEC-EDIT-${idx + 1}`,
          categoryId: e.categoryId || defaultCategoryId,
          findings: e.findings.length > 0 ? e.findings : [''],
          recommendations: e.recommendations.length > 0 ? e.recommendations : [''],
          photoDataUrl: e.photoDataUrl || '',
          photoCaption: e.photoCaption || '',
          repairNotes: e.repairNotes.length > 0 ? e.repairNotes : [''],
          repairPhotoDataUrl: e.repairPhotoDataUrl || '',
          repairPhotoCaption: e.repairPhotoCaption || '',
        }));
      while (mapped.length < MIN_SECTIONS) {
        mapped.push(createEmptySection(mapped.length + 1, defaultCategoryId));
      }
      return mapped;
    }

    if (editingAudit) {
      const legacyFindings = splitLegacyLines(editingAudit.findingsList, editingAudit.findingsSummary);
      const legacyRecs = splitLegacyLines(editingAudit.recommendationsList, editingAudit.recommendation);
      const legacyRepairs = splitLegacyLines(editingAudit.repairNotesList, editingAudit.repairNotes);
      const count = Math.min(
        MAX_SECTIONS,
        Math.max(MIN_SECTIONS, legacyFindings.length, legacyRecs.length, legacyRepairs.length)
      );
      return Array.from({ length: count }, (_, idx) => ({
        id: `SEC-LEG-${idx + 1}`,
        categoryId: defaultCategoryId,
        findings: [legacyFindings[idx] || ''],
        recommendations: [legacyRecs[idx] || ''],
        photoDataUrl: idx === 0 ? editingAudit.photoDataUrl || '' : '',
        photoCaption: idx === 0 ? editingAudit.photoCaption || '' : '',
        repairNotes: [legacyRepairs[idx] || ''],
        repairPhotoDataUrl: idx === 0 ? editingAudit.repairPhotoDataUrl || '' : '',
        repairPhotoCaption: idx === 0 ? editingAudit.repairPhotoCaption || '' : '',
      }));
    }

    return Array.from({ length: MIN_SECTIONS }, (_, idx) =>
      createEmptySection(idx + 1, defaultCategoryId)
    );
  });

  const [auditorSig, setAuditorSig] = useState<DigitalSignatureRecord | undefined>(
    editingAudit?.signatures.auditor
  );
  const [unitPicSig, setUnitPicSig] = useState<DigitalSignatureRecord | undefined>(
    editingAudit?.signatures.unitPic
  );
  const [submitting, setSubmitting] = useState(false);

  const selectedUnit = useMemo(() => activeUnits.find((u) => u.id === unitId), [activeUnits, unitId]);

  useEffect(() => {
    if (!unitId && activeUnits.length > 0) setUnitId(activeUnits[0].id);
  }, [activeUnits, unitId]);

  // Fill empty categoryId on sections once master categories finish loading
  useEffect(() => {
    if (activeCategories.length === 0) return;
    const firstCatId = activeCategories[0].id;
    setSections((prev) =>
      prev.some((s) => !s.categoryId)
        ? prev.map((s) => (s.categoryId ? s : { ...s, categoryId: firstCatId }))
        : prev
    );
  }, [activeCategories]);

  // Update auto audit number when date changes on new audit
  useEffect(() => {
    if (!editingAudit && auditDate) {
      void getNextAuditNumberForDate(auditDate).then((num) => {
        if (num) setAuditNumber(num);
      });
    }
  }, [auditDate, editingAudit, getNextAuditNumberForDate]);

  const summaryStats = useMemo(() => {
    let findings = 0;
    let recommendations = 0;
    let repairNotes = 0;
    sections.forEach((sec) => {
      findings += sec.findings.filter((f) => f.trim().length > 0).length;
      recommendations += sec.recommendations.filter((r) => r.trim().length > 0).length;
      repairNotes += sec.repairNotes.filter((n) => n.trim().length > 0).length;
    });
    return { findings, recommendations, repairNotes };
  }, [sections]);

  const updateSection = (idx: number, patch: Partial<DraftFindingSection>) => {
    setSections((prev) => prev.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)));
  };

  const updateSectionArrayItem = (
    secIdx: number,
    field: 'findings' | 'recommendations' | 'repairNotes',
    itemIdx: number,
    value: string
  ) => {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === secIdx
          ? {
              ...sec,
              [field]: sec[field].map((item, j) => (j === itemIdx ? value : item)),
            }
          : sec
      )
    );
  };

  const addSectionArrayItem = (
    secIdx: number,
    field: 'findings' | 'recommendations' | 'repairNotes'
  ) => {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== secIdx) return sec;
        if (sec[field].length >= MAX_SUB_ITEMS) {
          notify('info', `Maksimal ${MAX_SUB_ITEMS} isian per bagian.`);
          return sec;
        }
        return { ...sec, [field]: [...sec[field], ''] };
      })
    );
  };

  const removeSectionArrayItem = (
    secIdx: number,
    field: 'findings' | 'recommendations' | 'repairNotes',
    itemIdx: number
  ) => {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === secIdx && sec[field].length > 1
          ? { ...sec, [field]: sec[field].filter((_, j) => j !== itemIdx) }
          : sec
      )
    );
  };

  const handleAddSection = () => {
    if (sections.length >= MAX_SECTIONS) {
      notify('info', `Maksimal ${MAX_SECTIONS} bagian temuan & dokumentasi perbaikan per audit.`);
      return;
    }
    const fallbackCat = sections[0]?.categoryId || activeCategories[0]?.id || '';
    setSections((prev) => [...prev, createEmptySection(prev.length + 1, fallbackCat)]);
  };

  const handleRemoveSection = (idx: number) => {
    if (sections.length <= MIN_SECTIONS) return;
    setSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (targetStatus: 'Draft' | 'Terkirim') => {
    if (!unitId) return notify('error', 'Pilih unit rumah sakit yang diaudit.');

    const categoryById = new Map(activeCategories.map((c) => [c.id, c]));

    const structuredEntries: AuditFindingEntry[] = sections
      .map((sec, idx) => {
        const cleanFindings = sec.findings.map((s) => s.trim()).filter(Boolean);
        const cleanRecs = sec.recommendations.map((s) => s.trim()).filter(Boolean);
        const cleanRepairs = sec.repairNotes.map((s) => s.trim()).filter(Boolean);
        const hasAnyContent =
          cleanFindings.length > 0 ||
          cleanRecs.length > 0 ||
          cleanRepairs.length > 0 ||
          Boolean(sec.photoDataUrl) ||
          Boolean(sec.repairPhotoDataUrl);
        if (!hasAnyContent) return null;

        const cat = categoryById.get(sec.categoryId) || activeCategories[0];
        return {
          id: sec.id || `ENTRY-${idx + 1}`,
          categoryId: cat?.id || sec.categoryId || 'CAT-HH',
          categoryName: cat?.name || 'Hand Hygiene',
          findings: cleanFindings,
          recommendations: cleanRecs,
          photoDataUrl: sec.photoDataUrl || undefined,
          photoCaption: sec.photoCaption.trim() || undefined,
          repairNotes: cleanRepairs,
          repairPhotoDataUrl: sec.repairPhotoDataUrl || undefined,
          repairPhotoCaption: sec.repairPhotoCaption.trim() || undefined,
        } as AuditFindingEntry;
      })
      .filter((e): e is AuditFindingEntry => e !== null);

    const primaryCategoryId =
      structuredEntries[0]?.categoryId || sections[0]?.categoryId || activeCategories[0]?.id || '';
    if (!primaryCategoryId) {
      return notify('error', 'Pilih kategori audit PPI terlebih dahulu.');
    }

    const allFindings = structuredEntries.flatMap((e) =>
      e.findings.map((f) =>
        structuredEntries.length > 1 && e.categoryName ? `[${e.categoryName}] ${f}` : f
      )
    );
    const allRecs = structuredEntries.flatMap((e) => e.recommendations);
    const allRepairs = structuredEntries.flatMap((e) => e.repairNotes);
    const firstFindingPhoto = structuredEntries.find((e) => e.photoDataUrl);
    const firstRepairPhoto = structuredEntries.find((e) => e.repairPhotoDataUrl);

    if (targetStatus === 'Terkirim') {
      if (allFindings.length === 0) {
        return notify(
          'error',
          'Isi minimal 1 Ringkasan Temuan Audit atau simpan sebagai Draft terlebih dahulu.'
        );
      }
      if (!auditorSig?.signaturePng || !unitPicSig?.signaturePng) {
        return notify(
          'error',
          'Tanda tangan digital Auditor/IPCN dan Penanggung Jawab Unit wajib dibubuhkan sebelum mengirim audit final.'
        );
      }
    }

    setSubmitting(true);
    const payload = {
      auditNumber,
      auditDate,
      auditTime,
      shift,
      auditorName: currentUser?.fullName || '',
      unitId,
      categoryId: primaryCategoryId,
      auditedStaffName: auditedStaffName.trim() || selectedUnit?.picName || 'Penanggung Jawab Unit',
      status: targetStatus,
      notes,
      findingEntries: structuredEntries,
      findingsList: allFindings.slice(0, 10),
      findingsSummary: formatNumberedText(allFindings),
      recommendationsList: allRecs.slice(0, 10),
      recommendation: formatNumberedText(allRecs),
      photoDataUrl: firstFindingPhoto?.photoDataUrl || null,
      photoCaption: firstFindingPhoto?.photoCaption || '',
      repairNotesList: allRepairs.slice(0, 10),
      repairNotes: formatNumberedText(allRepairs),
      repairPhotoDataUrl: firstRepairPhoto?.repairPhotoDataUrl || null,
      repairPhotoCaption: firstRepairPhoto?.repairPhotoCaption || '',
      details: [],
      signatures: {
        auditor: auditorSig,
        unitPic: unitPicSig,
      },
    };

    const url = editingAudit ? `/api/audits/${editingAudit.id}` : '/api/audits';
    const method = editingAudit ? 'PUT' : 'POST';
    const res = await apiFetch<{ ok: true }>(url, { method, body: JSON.stringify(payload) });
    setSubmitting(false);

    if (res.ok) {
      notify(
        'success',
        targetStatus === 'Draft'
          ? 'Draft audit berhasil disimpan permanen.'
          : `Audit supervisi ${auditNumber} berhasil disimpan permanen.`
      );
      setEditingAudit(null);
      await refreshState();
      setActivePage('data_audit');
    } else {
      notify('error', res.error || 'Gagal menyimpan data audit.');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Banner */}
      <section className="glass-header p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#159D98]">Formulir Supervisi Klinis PPI</p>
            <h1 className="text-base sm:text-xl font-extrabold text-[#064B78] font-display leading-snug">
              {editingAudit ? `Edit Audit — ${editingAudit.auditNumber}` : 'Input Audit Supervisi PPI'}
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5 leading-relaxed">
              Setiap bagian temuan dipasangkan langsung dengan kotak dokumentasi perbaikan (5–10 bagian) dan tersimpan permanen.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-white/85 border border-white px-3.5 py-2 sm:text-right shrink-0 shadow-sm flex sm:block items-center justify-between">
          <p className="text-[11px] font-semibold text-[#78909C]">ID Audit</p>
          <p className="text-sm font-extrabold font-mono tabular-nums text-[#064B78]">
            {auditNumber || 'PPI-AUTO'}
          </p>
        </div>
      </section>

      {/* Section 1: Informasi Umum Audit */}
      <section className="glass-card p-4 sm:p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#064B78] font-display">1. Informasi Umum Audit</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Tanggal Audit *</label>
            <input
              type="date"
              value={auditDate}
              onChange={(e) => setAuditDate(e.target.value)}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Waktu Audit</label>
            <input
              type="time"
              value={auditTime}
              onChange={(e) => setAuditTime(e.target.value)}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Shift Dinas</label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as AuditShift)}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs font-semibold"
            >
              <option value="Pagi">Pagi</option>
              <option value="Siang">Siang</option>
              <option value="Malam">Malam</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Nama Auditor / IPCN</label>
            <input
              type="text"
              readOnly
              value={currentUser?.fullName || ''}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs bg-white/40 text-[#78909C]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Unit yang Diaudit *</label>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs font-semibold"
            >
              <option value="">-- Pilih Unit Rumah Sakit --</option>
              {activeUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.unitType ? `(${u.unitType})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">
              Nama Petugas / Penanggung Jawab Unit (Opsional)
            </label>
            <input
              type="text"
              value={auditedStaffName}
              onChange={(e) => setAuditedStaffName(e.target.value)}
              placeholder={selectedUnit?.picName || 'Nama kepala ruangan / petugas jaga'}
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-[#163B55] mb-1.5">Keterangan Tambahan</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan kondisi ruangan atau konteks supervisi..."
              className="glass-input w-full min-h-[44px] px-3 py-2.5 text-sm sm:text-xs"
            />
          </div>
        </div>
      </section>

      {/* Toolbar Counter for Stacked Paired Sections (5-10 Bagian) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
        <div>
          <p className="text-xs sm:text-sm font-extrabold text-[#064B78] font-display">
            Daftar Temuan &amp; Dokumentasi Perbaikan ({sections.length} / {MAX_SECTIONS} Bagian)
          </p>
          <p className="text-[11px] text-[#78909C]">
            Tersedia 5 sampai 10 bagian berpasangan ke bawah. Isi bagian yang ditemukan di lapangan.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddSection}
          disabled={sections.length >= MAX_SECTIONS}
          className="glass-btn-primary min-h-[42px] px-4 py-2 text-xs font-bold disabled:opacity-45 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>
            {sections.length >= MAX_SECTIONS
              ? 'Maksimal 10 Bagian'
              : 'Tambah Bagian Temuan & Perbaikan'}
          </span>
        </button>
      </div>

      {/* Repeating Vertical Rows: Box 3 (Left) + Box 4 (Right) — Matching Reference Layout */}
      <div className="space-y-4 sm:space-y-5">
        {sections.map((sec, idx) => {
          const activeCat = activeCategories.find((c) => c.id === sec.categoryId);
          return (
            <section
              key={sec.id}
              className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
            >
              {/* LEFT CARD: 3. Ringkasan Temuan & Dokumentasi Lapangan */}
              <div className="glass-card p-4 sm:p-5 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#064B78] font-display">
                    3. Ringkasan Temuan &amp; Dokumentasi Lapangan
                  </h2>
                  <span className="text-xs font-extrabold text-[#159D98] tabular-nums shrink-0">
                    Bagian {idx + 1}
                  </span>
                </div>

                {/* Ringkasan Temuan Audit (+ tombol Tambah) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#163B55]">
                      Ringkasan Temuan Audit
                    </label>
                    <button
                      type="button"
                      onClick={() => addSectionArrayItem(idx, 'findings')}
                      disabled={sec.findings.length >= MAX_SUB_ITEMS}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF5FA] hover:bg-[#D7EEF7] text-[11px] font-bold text-[#064B78] disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3 text-[#159D98]" />
                      <span>Tambah</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {sec.findings.map((findingVal, fIdx) => (
                      <div key={`${sec.id}-f-${fIdx}`} className="flex items-start gap-1.5">
                        <textarea
                          rows={2}
                          value={findingVal}
                          onChange={(e) =>
                            updateSectionArrayItem(idx, 'findings', fIdx, e.target.value)
                          }
                          placeholder={
                            sec.findings.length > 1
                              ? `Tuliskan ringkasan temuan ke-${fIdx + 1}...`
                              : `Tuliskan ringkasan temuan utama bagian ${idx + 1} di unit...`
                          }
                          className="glass-input flex-1 px-3 py-2 text-sm sm:text-xs"
                        />
                        {sec.findings.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSectionArrayItem(idx, 'findings', fIdx)}
                            aria-label={`Hapus temuan ${fIdx + 1}`}
                            className="min-h-[36px] min-w-[36px] rounded-xl text-[#F04452] hover:bg-[#F04452]/10 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* TAB KATEGORI — Ditaruh DI ANTARA Text Area Ringkasan Temuan Audit dan Rekomendasi Perbaikan */}
                <div className="rounded-2xl bg-[#EAF5FA]/70 border border-[#064B78]/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#064B78]">
                      <Tag className="w-3.5 h-3.5 text-[#159D98]" />
                      Kategori Audit PPI
                    </span>
                    {activeCat && (
                      <span className="text-[11px] font-semibold text-[#159D98] truncate">
                        {activeCat.name}
                      </span>
                    )}
                  </div>
                  <div
                    role="tablist"
                    aria-label={`Tab Kategori Bagian ${idx + 1}`}
                    className="flex flex-wrap gap-1.5"
                  >
                    {activeCategories.map((cat) => {
                      const isSelected = sec.categoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          onClick={() => updateSection(idx, { categoryId: cat.id })}
                          className={`min-h-[36px] sm:min-h-[32px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all inline-flex items-center gap-1 cursor-pointer ${
                            isSelected
                              ? 'bg-gradient-to-r from-[#064B78] to-[#159D98] text-white border-transparent shadow-sm'
                              : 'bg-white/90 text-[#163B55] border-[#064B78]/12 hover:bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 shrink-0" />}
                          <span>{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rekomendasi Perbaikan (+ tombol Tambah) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#163B55]">
                      Rekomendasi Perbaikan
                    </label>
                    <button
                      type="button"
                      onClick={() => addSectionArrayItem(idx, 'recommendations')}
                      disabled={sec.recommendations.length >= MAX_SUB_ITEMS}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF5FA] hover:bg-[#D7EEF7] text-[11px] font-bold text-[#064B78] disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3 text-[#1687B8]" />
                      <span>Tambah</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {sec.recommendations.map((recVal, rIdx) => (
                      <div key={`${sec.id}-r-${rIdx}`} className="flex items-start gap-1.5">
                        <textarea
                          rows={2}
                          value={recVal}
                          onChange={(e) =>
                            updateSectionArrayItem(idx, 'recommendations', rIdx, e.target.value)
                          }
                          placeholder={
                            sec.recommendations.length > 1
                              ? `Saran tindak lanjut ke-${rIdx + 1}...`
                              : 'Saran tindak lanjut konkret untuk unit...'
                          }
                          className="glass-input flex-1 px-3 py-2 text-sm sm:text-xs"
                        />
                        {sec.recommendations.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSectionArrayItem(idx, 'recommendations', rIdx)}
                            aria-label={`Hapus rekomendasi ${rIdx + 1}`}
                            className="min-h-[36px] min-w-[36px] rounded-xl text-[#F04452] hover:bg-[#F04452]/10 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Unggah Foto Temuan */}
                <div className="pt-1 mt-auto space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="glass-btn min-h-[40px] px-3.5 py-2 text-xs font-semibold cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-[#1687B8]" />
                      <span>{sec.photoDataUrl ? 'Ganti Foto Temuan' : 'Unggah Foto Temuan'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const url = await readImageAsCompressedDataUrl(file);
                            updateSection(idx, { photoDataUrl: url });
                          } catch {
                            notify('error', 'Gagal memproses foto temuan.');
                          }
                        }}
                      />
                    </label>
                    {sec.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSection(idx, { photoDataUrl: '', photoCaption: '' })}
                        className="text-xs font-semibold text-[#F04452] cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  {sec.photoDataUrl && (
                    <div className="space-y-1.5">
                      <img
                        src={sec.photoDataUrl}
                        alt={`Dokumentasi temuan bagian ${idx + 1}`}
                        className="w-full max-h-48 object-cover rounded-2xl border border-white"
                      />
                      <input
                        type="text"
                        value={sec.photoCaption}
                        onChange={(e) => updateSection(idx, { photoCaption: e.target.value })}
                        placeholder="Keterangan foto temuan..."
                        className="glass-input w-full min-h-[40px] px-3 py-1.5 text-sm sm:text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT CARD: 4. Dokumentasi Perbaikan (Opsional) */}
              <div className="glass-card p-4 sm:p-5 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Wrench className="w-4 h-4 text-[#159D98] shrink-0" />
                    <h2 className="text-sm font-bold text-[#064B78] font-display truncate">
                      4. Dokumentasi Perbaikan (Opsional)
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-extrabold text-[#159D98] tabular-nums">
                      Bagian {idx + 1}
                    </span>
                    {sections.length > MIN_SECTIONS && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSection(idx)}
                        aria-label={`Hapus bagian ${idx + 1}`}
                        title={`Hapus Bagian ${idx + 1}`}
                        className="min-h-[34px] min-w-[34px] rounded-xl text-[#F04452] hover:bg-[#F04452]/10 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[#78909C] leading-relaxed">
                  Lampirkan bukti foto dan catatan perbaikan jika unit langsung menindaklanjuti temuan di tempat.
                </p>

                {/* Catatan Perbaikan (multiple with + Tambah) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#163B55]">
                      Catatan Perbaikan
                    </label>
                    <button
                      type="button"
                      onClick={() => addSectionArrayItem(idx, 'repairNotes')}
                      disabled={sec.repairNotes.length >= MAX_SUB_ITEMS}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF5FA] hover:bg-[#D7EEF7] text-[11px] font-bold text-[#064B78] disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3 text-[#16A36A]" />
                      <span>Tambah Catatan</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {sec.repairNotes.map((repVal, nIdx) => (
                      <div key={`${sec.id}-n-${nIdx}`} className="flex items-start gap-1.5">
                        <textarea
                          rows={3}
                          value={repVal}
                          onChange={(e) =>
                            updateSectionArrayItem(idx, 'repairNotes', nIdx, e.target.value)
                          }
                          placeholder={
                            sec.repairNotes.length > 1
                              ? `Uraian perbaikan ke-${nIdx + 1} yang telah dilakukan unit...`
                              : 'Uraian perbaikan yang telah dilakukan oleh unit...'
                          }
                          className="glass-input flex-1 px-3 py-2 text-sm sm:text-xs"
                        />
                        {sec.repairNotes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSectionArrayItem(idx, 'repairNotes', nIdx)}
                            aria-label={`Hapus catatan perbaikan ${nIdx + 1}`}
                            className="min-h-[36px] min-w-[36px] rounded-xl text-[#F04452] hover:bg-[#F04452]/10 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Unggah Foto Bukti Perbaikan */}
                <div className="pt-1 mt-auto space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="glass-btn min-h-[40px] px-3.5 py-2 text-xs font-semibold cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-[#16A36A]" />
                      <span>
                        {sec.repairPhotoDataUrl
                          ? 'Ganti Foto Perbaikan'
                          : 'Unggah Foto Bukti Perbaikan'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const url = await readImageAsCompressedDataUrl(file);
                            updateSection(idx, { repairPhotoDataUrl: url });
                          } catch {
                            notify('error', 'Gagal memproses foto perbaikan.');
                          }
                        }}
                      />
                    </label>
                    {sec.repairPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSection(idx, { repairPhotoDataUrl: '', repairPhotoCaption: '' })
                        }
                        className="text-xs font-semibold text-[#F04452] cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  {sec.repairPhotoDataUrl && (
                    <div className="space-y-1.5">
                      <img
                        src={sec.repairPhotoDataUrl}
                        alt={`Dokumentasi perbaikan bagian ${idx + 1}`}
                        className="w-full max-h-48 object-cover rounded-2xl border border-white"
                      />
                      <input
                        type="text"
                        value={sec.repairPhotoCaption}
                        onChange={(e) =>
                          updateSection(idx, { repairPhotoCaption: e.target.value })
                        }
                        placeholder="Keterangan foto perbaikan..."
                        className="glass-input w-full min-h-[40px] px-3 py-1.5 text-sm sm:text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Bottom Add Section Button (convenient after filling section 5..9) */}
      {sections.length < MAX_SECTIONS && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={handleAddSection}
            className="glass-btn min-h-[44px] w-full sm:w-auto px-5 py-2.5 text-xs font-bold text-[#064B78] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#159D98]" />
            <span>
              Tambah Bagian Temuan &amp; Dokumentasi Perbaikan ({sections.length}/{MAX_SECTIONS})
            </span>
          </button>
        </div>
      )}

      {/* Section 5: Digital Signatures */}
      <section className="glass-card p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#064B78] font-display">
            5. Pengesahan Tanda Tangan Digital
          </h2>
          <p className="text-xs text-[#78909C] mt-0.5">
            Tanda tangan disimpan sebagai gambar PNG terhubung dengan ID Audit dan ditampilkan di laporan PDF.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <DigitalSignaturePad
            title="Tanda Tangan Auditor / IPCN"
            signerType="auditor"
            defaultSignerName={currentUser?.fullName || ''}
            defaultSignerTitle="IPCN / Auditor PPI"
            defaultUnitName={currentUser?.unit || 'Komite PPI'}
            value={auditorSig}
            onChange={setAuditorSig}
          />
          <DigitalSignaturePad
            title="Tanda Tangan Penanggung Jawab Unit"
            signerType="unit_pic"
            defaultSignerName={auditedStaffName || selectedUnit?.picName || ''}
            defaultSignerTitle="Penanggung Jawab Unit"
            defaultUnitName={selectedUnit?.name || ''}
            value={unitPicSig}
            onChange={setUnitPicSig}
          />
        </div>
      </section>

      {/* Action Footer */}
      <section className="glass-strong rounded-[22px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2 text-xs text-[#163B55]">
          <CheckCircle2 className="w-4 h-4 text-[#159D98] shrink-0 mt-0.5 sm:mt-0" />
          <span className="tabular-nums leading-relaxed">
            {sections.length} bagian aktif · {summaryStats.findings} temuan ·{' '}
            {summaryStats.recommendations} rekomendasi · {summaryStats.repairNotes} catatan perbaikan
          </span>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          {editingAudit && (
            <button
              type="button"
              onClick={() => {
                setEditingAudit(null);
                setActivePage('data_audit');
              }}
              className="glass-btn min-h-[44px] px-4 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Batal Edit
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit('Draft')}
            className="glass-btn min-h-[44px] px-4 py-2.5 text-xs font-bold text-[#064B78] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4 text-[#1687B8]" />
            Simpan Draft
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit('Terkirim')}
            className="glass-btn-primary min-h-[46px] px-5 py-2.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Menyimpan...' : 'Submit Audit Final'}
          </button>
        </div>
      </section>
    </div>
  );
};

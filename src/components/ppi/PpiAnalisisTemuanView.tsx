import React, { useMemo, useState } from 'react';
import { AlertTriangle, Repeat, Search } from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';

interface FindingRow {
  id: string;
  auditId: string;
  auditNumber: string;
  auditDate: string;
  unitId: string;
  unitName: string;
  categoryId: string;
  categoryName: string;
  question: string;
  status: 'Temuan' | 'Perlu Perbaikan';
  note: string;
  recommendation: string;
}

export const PpiAnalisisTemuanView: React.FC = () => {
  const { state, filteredAudits, navigateWithFilter } = usePpiStore();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'Temuan' | 'Perlu Perbaikan'>('ALL');

  const allFindings = useMemo<FindingRow[]>(() => {
    const rows: FindingRow[] = [];
    filteredAudits.forEach((a) => {
      if (a.findingEntries && a.findingEntries.length > 0) {
        a.findingEntries.forEach((entry, eIdx) => {
          entry.findings.forEach((findingText, fIdx) => {
            rows.push({
              id: `${a.id}-E${eIdx + 1}-F${fIdx + 1}`,
              auditId: a.id,
              auditNumber: a.auditNumber,
              auditDate: a.auditDate,
              unitId: a.unitId,
              unitName: a.unitName,
              categoryId: entry.categoryId || a.categoryId,
              categoryName: entry.categoryName || a.categoryName,
              question: findingText,
              status: entry.repairNotes.length > 0 ? 'Perlu Perbaikan' : 'Temuan',
              note: entry.repairNotes.join(' · ') || a.notes || findingText,
              recommendation:
                entry.recommendations[fIdx] || entry.recommendations.join('; ') || a.recommendation || '-',
            });
          });
        });
      } else if (a.details.length > 0) {
        a.details.forEach((d) => {
          if (d.answer === 'Tidak Patuh' || d.answer === 'Perlu Perbaikan') {
            rows.push({
              id: d.id,
              auditId: a.id,
              auditNumber: a.auditNumber,
              auditDate: a.auditDate,
              unitId: a.unitId,
              unitName: a.unitName,
              categoryId: a.categoryId,
              categoryName: a.categoryName,
              question: d.question,
              status: d.answer === 'Perlu Perbaikan' ? 'Perlu Perbaikan' : 'Temuan',
              note: d.finding || d.note || a.findingsSummary || '-',
              recommendation: d.recommendation || a.recommendation || '-',
            });
          }
        });
      } else {
        const list =
          a.findingsList && a.findingsList.length > 0
            ? a.findingsList
            : a.findingsSummary
            ? a.findingsSummary
                .split(/\r?\n/)
                .map((l) => l.replace(/^\d+\.\s*/, '').trim())
                .filter(Boolean)
            : [];
        list.forEach((findingText, idx) => {
          rows.push({
            id: `${a.id}-F-${idx + 1}`,
            auditId: a.id,
            auditNumber: a.auditNumber,
            auditDate: a.auditDate,
            unitId: a.unitId,
            unitName: a.unitName,
            categoryId: a.categoryId,
            categoryName: a.categoryName,
            question: findingText,
            status: a.repairNotes ? 'Perlu Perbaikan' : 'Temuan',
            note: a.notes || findingText,
            recommendation:
              a.recommendationsList?.[idx] || a.recommendation || '-',
          });
        });
      }
    });
    return rows;
  }, [filteredAudits]);

  // Recurring Findings Detector (same category + unit + finding appearing >= 2 times)
  const recurringFindings = useMemo(() => {
    const map = new Map<string, { unitName: string; categoryName: string; question: string; count: number; lastDate: string }>();
    allFindings.forEach((f) => {
      const key = `${f.unitId}::${f.categoryId}::${f.question.toLowerCase().trim()}`;
      const cur = map.get(key);
      if (!cur) {
        map.set(key, {
          unitName: f.unitName,
          categoryName: f.categoryName,
          question: f.question,
          count: 1,
          lastDate: f.auditDate,
        });
      } else {
        cur.count += 1;
        if (f.auditDate > cur.lastDate) cur.lastDate = f.auditDate;
      }
    });
    return Array.from(map.values())
      .filter((r) => r.count >= 2)
      .sort((a, b) => b.count - a.count);
  }, [allFindings]);

  // Top Most Frequent Findings across entire hospital
  const topFindings = useMemo(() => {
    const map = new Map<string, { question: string; categoryName: string; count: number }>();
    allFindings.forEach((f) => {
      const key = f.question.toLowerCase().trim();
      const cur = map.get(key) ?? { question: f.question, categoryName: f.categoryName, count: 0 };
      cur.count += 1;
      map.set(key, cur);
    });
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [allFindings]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    allFindings.forEach((f) => map.set(f.categoryName, (map.get(f.categoryName) ?? 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [allFindings]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allFindings.filter((f) => {
      if (catFilter !== 'ALL' && f.categoryId !== catFilter) return false;
      if (unitFilter !== 'ALL' && f.unitId !== unitFilter) return false;
      if (severityFilter !== 'ALL' && f.status !== severityFilter) return false;
      if (q) {
        const hay = `${f.auditNumber} ${f.unitName} ${f.categoryName} ${f.question} ${f.note} ${f.recommendation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allFindings, catFilter, search, severityFilter, unitFilter]);

  const countPerbaikan = allFindings.filter((f) => f.status === 'Perlu Perbaikan').length;

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#F04452] to-[#F5A623] text-white flex items-center justify-center shadow-md shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <p className="text-[11px] font-bold text-[#F04452]">ROOT CAUSE &amp; POLA TEMUAN</p>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
            Analisis Temuan Audit PPI
          </h1>
          <p className="text-xs text-[#78909C] mt-0.5">
            Identifikasi temuan terbanyak, distribusi per kategori, dan deteksi otomatis temuan berulang di unit.
          </p>
        </div>
      </section>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="glass-card p-4">
          <p className="text-[11px] font-bold text-[#78909C]">TOTAL TEMUAN</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#064B78] mt-1">{allFindings.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-[11px] font-bold text-[#78909C]">PERLU PERBAIKAN</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#D9820B] mt-1">{countPerbaikan}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-[11px] font-bold text-[#78909C]">TEMUAN BERULANG</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1687B8] mt-1">{recurringFindings.length}</p>
        </div>
      </section>

      {/* Top Findings & Recurring Findings */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#064B78] font-display">Temuan Paling Sering Terjadi</h2>
          {topFindings.length === 0 ? (
            <p className="text-xs text-[#78909C] py-6 text-center">Belum ada temuan audit tercatat.</p>
          ) : (
            <div className="space-y-2">
              {topFindings.map((item, idx) => (
                <div
                  key={item.question}
                  className="rounded-[16px] bg-white/72 border border-white px-3.5 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#064B78]">
                      <span className="font-mono text-[#F04452] mr-1.5">#{idx + 1}</span>
                      {item.question}
                    </p>
                    <p className="text-[11px] text-[#78909C] mt-0.5">{item.categoryName}</p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-extrabold text-[#F04452] shrink-0">
                    {item.count}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Repeat className="w-4 h-4 text-[#D9820B]" />
            <h2 className="text-sm font-bold text-[#064B78] font-display">Deteksi Temuan Berulang (≥2× di Unit Sama)</h2>
          </div>
          {recurringFindings.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#78909C]">
              Tidak ada temuan berulang yang terdeteksi pada periode ini.
            </div>
          ) : (
            <div className="space-y-2">
              {recurringFindings.map((r, i) => (
                <div
                  key={`${r.unitName}-${i}`}
                  className="rounded-[16px] bg-[#F5A623]/10 border border-[#F5A623]/25 px-3.5 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#064B78]">
                      {r.unitName} · {r.categoryName}
                    </p>
                    <p className="text-[11px] text-[#163B55] mt-0.5">{r.question}</p>
                    <p className="text-[10.5px] text-[#78909C] mt-0.5">Terakhir tercatat: {r.lastDate}</p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-extrabold text-[#D9820B] shrink-0">
                    {r.count}×
                  </span>
                </div>
              ))}
            </div>
          )}

          {byCategory.length > 0 && (
            <div className="pt-3 border-t border-[#064B78]/10">
              <p className="text-[11px] font-bold text-[#78909C] mb-2">Sebaran per Kategori</p>
              <div className="flex flex-wrap gap-2 text-xs">
                {byCategory.map(([cat, cnt]) => (
                  <span key={cat} className="text-[#163B55] font-semibold">
                    {cat}: <strong className="font-mono text-[#F04452]">{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Searchable Findings Table */}
      <section className="glass-card p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#78909C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari temuan, unit, rekomendasi..."
              className="glass-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)} className="glass-input px-3 py-2 text-xs font-semibold">
            <option value="ALL">Semua Unit</option>
            {(state?.units ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="glass-input px-3 py-2 text-xs font-semibold">
            <option value="ALL">Semua Kategori</option>
            {(state?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as never)} className="glass-input px-3 py-2 text-xs font-semibold">
            <option value="ALL">Semua Jenis Temuan</option>
            <option value="Temuan">Temuan</option>
            <option value="Perlu Perbaikan">Perlu Perbaikan</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#064B78]/10 text-[#064B78]">
                <th className="py-2.5 px-3 font-bold">Audit &amp; Tanggal</th>
                <th className="py-2.5 px-3 font-bold">Unit</th>
                <th className="py-2.5 px-3 font-bold">Kategori</th>
                <th className="py-2.5 px-3 font-bold">Temuan &amp; Catatan</th>
                <th className="py-2.5 px-3 font-bold">Status</th>
                <th className="py-2.5 px-3 font-bold">Rekomendasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#064B78]/8">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#78909C]">
                    Tidak ada temuan yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((f) => (
                  <tr
                    key={f.id}
                    onClick={() => navigateWithFilter('data_audit', { search: f.auditNumber })}
                    className="glass-table-row cursor-pointer"
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <p className="font-mono font-bold text-[#064B78]">{f.auditNumber}</p>
                      <p className="font-mono text-[11px] text-[#78909C]">{f.auditDate}</p>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#163B55] whitespace-nowrap">{f.unitName}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{f.categoryName}</td>
                    <td className="py-2.5 px-3 max-w-md">
                      <p className="font-semibold text-[#163B55]">{f.question}</p>
                      <p className="text-[11px] text-[#78909C] mt-0.5">{f.note}</p>
                    </td>
                    <td className="py-2.5 px-3 font-bold whitespace-nowrap">
                      <span className={f.status === 'Temuan' ? 'text-[#F04452]' : 'text-[#D9820B]'}>
                        {f.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#78909C] max-w-xs">{f.recommendation}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

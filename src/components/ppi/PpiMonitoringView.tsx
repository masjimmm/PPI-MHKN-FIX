import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp, X } from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export const PpiMonitoringView: React.FC = () => {
  const { state, filteredAudits, navigateWithFilter } = usePpiStore();
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);

  const target = state?.settings.complianceTarget ?? 85;
  const categories = useMemo(() => (state?.categories ?? []).filter((c) => c.active), [state?.categories]);
  const units = useMemo(() => (state?.units ?? []).filter((u) => u.active), [state?.units]);

  // 1. Vertical Bar: Kepatuhan per Kategori vs Target
  const categoryData = useMemo(() => {
    return categories.map((cat) => {
      const list = filteredAudits.filter((a) => a.categoryId === cat.id);
      const patuh = list.reduce((s, a) => s + a.totalCompliant, 0);
      const app = list.reduce((s, a) => s + a.totalApplicable, 0);
      return {
        categoryId: cat.id,
        name: cat.name,
        shortName: cat.name.length > 18 ? `${cat.name.slice(0, 17)}…` : cat.name,
        kepatuhan: app > 0 ? Math.round((patuh / app) * 1000) / 10 : 0,
        target,
        audits: list.length,
      };
    });
  }, [categories, filteredAudits, target]);

  // 2. Horizontal Bar: Kepatuhan per ALL Active Units (clickable!)
  const unitData = useMemo(() => {
    return units
      .map((u) => {
        const list = filteredAudits.filter(
          (a) => a.unitId === u.id && (!selectedCatId || a.categoryId === selectedCatId)
        );
        const patuh = list.reduce((s, a) => s + a.totalCompliant, 0);
        const app = list.reduce((s, a) => s + a.totalApplicable, 0);
        return {
          unitId: u.id,
          name: u.name,
          kepatuhan: app > 0 ? Math.round((patuh / app) * 1000) / 10 : 0,
          audits: list.length,
        };
      })
      .sort((a, b) => b.kepatuhan - a.kepatuhan || b.audits - a.audits);
  }, [filteredAudits, selectedCatId, units]);

  // 3. Line Chart: Tren Kepatuhan Bulanan (Patuh %, Tidak Patuh, Perlu Perbaikan)
  const monthlyData = useMemo(() => {
    const map = new Map<string, { patuh: number; app: number; tp: number; pp: number }>();
    filteredAudits.forEach((a) => {
      const ym = (a.auditDate || '').slice(0, 7);
      if (!ym) return;
      const cur = map.get(ym) ?? { patuh: 0, app: 0, tp: 0, pp: 0 };
      cur.patuh += a.totalCompliant;
      cur.app += a.totalApplicable;
      cur.tp += a.totalFindings;
      cur.pp += a.totalNeedsImprovement ?? 0;
      map.set(ym, cur);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, v]) => {
        const mIdx = parseInt(ym.slice(5, 7), 10) - 1;
        return {
          month: `${MONTH_LABELS[mIdx] || ym.slice(5, 7)} ${ym.slice(2, 4)}`,
          patuhPct: v.app > 0 ? Math.round((v.patuh / v.app) * 1000) / 10 : 0,
          tidakPatuh: v.tp,
          perluPerbaikan: v.pp,
        };
      });
  }, [filteredAudits]);

  const selectedCatObj = categories.find((c) => c.id === selectedCatId) || null;

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#159D98]">VISUALISASI KEPATUHAN PPI</p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
              Monitoring Kepatuhan
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5">
              Perbandingan capaian kategori &amp; seluruh unit terhadap target standar {target}%.
            </p>
          </div>
        </div>
        {selectedCatObj && (
          <button
            type="button"
            onClick={() => setSelectedCatId(null)}
            className="glass-btn px-3.5 py-2 text-xs font-bold text-[#064B78]"
          >
            <span>Filter Kategori: {selectedCatObj.name}</span>
            <X className="w-3.5 h-3.5 text-[#F04452]" />
          </button>
        )}
      </section>

      {/* Chart 1: Vertical Bar Kepatuhan per Kategori vs Target */}
      <section className="glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
              1. Grafik Kepatuhan per Kategori vs Target ({target}%)
            </h2>
            <p className="text-xs text-[#78909C]">
              Klik batang kategori untuk memfilter grafik kepatuhan seluruh unit di bawahnya
            </p>
          </div>
        </div>
        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryData} margin={{ top: 12, right: 16, left: -10, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" vertical={false} />
              <XAxis dataKey="shortName" tick={{ fill: '#163B55', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} unit="%" tick={{ fill: '#78909C', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: 'rgba(255,255,255,0.95)', borderRadius: 14, border: '1px solid #fff', fontSize: 12 }}
                formatter={(val) => [`${val ?? 0}%`, 'Kepatuhan']}
              />
              <ReferenceLine y={target} stroke="#159D98" strokeWidth={2} strokeDasharray="5 4" label={{ value: `Target ${target}%`, position: 'insideTopRight', fill: '#159D98', fontSize: 11 }} />
              <Bar
                dataKey="kepatuhan"
                radius={[10, 10, 4, 4]}
                maxBarSize={54}
                cursor="pointer"
                onClick={(d) => {
                  const id = (d as unknown as { categoryId?: string })?.categoryId;
                  if (id) setSelectedCatId((prev) => (prev === id ? null : id));
                }}
              >
                {categoryData.map((entry) => (
                  <Cell
                    key={entry.categoryId}
                    fill={
                      entry.audits === 0
                        ? '#CBD5E1'
                        : entry.kepatuhan >= target
                        ? '#16A36A'
                        : entry.kepatuhan >= 70
                        ? '#F5A623'
                        : '#F04452'
                    }
                    stroke={selectedCatId === entry.categoryId ? '#064B78' : 'none'}
                    strokeWidth={selectedCatId === entry.categoryId ? 2 : 0}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Chart 2: Horizontal Bar Kepatuhan Seluruh Unit */}
      <section className="glass-card p-5">
        <div className="mb-4">
          <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
            2. Grafik Kepatuhan per Unit Rumah Sakit{selectedCatObj ? ` — ${selectedCatObj.name}` : ''}
          </h2>
          <p className="text-xs text-[#78909C]">
            Klik batang unit mana pun untuk langsung membuka daftar audit unit tersebut
          </p>
        </div>
        <div style={{ height: Math.max(360, unitData.length * 28) }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={unitData} layout="vertical" margin={{ top: 4, right: 20, left: 16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: '#78909C', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={132} tick={{ fill: '#163B55', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: 'rgba(255,255,255,0.95)', borderRadius: 14, border: '1px solid #fff', fontSize: 12 }}
                formatter={(val, _n, p) => [`${val ?? 0}% (${(p?.payload as { audits?: number } | undefined)?.audits ?? 0} audit)`, 'Kepatuhan']}
              />
              <ReferenceLine x={target} stroke="#159D98" strokeDasharray="4 4" />
              <Bar
                dataKey="kepatuhan"
                radius={[0, 8, 8, 0]}
                barSize={16}
                cursor="pointer"
                onClick={(d) => {
                  const uid = (d as unknown as { unitId?: string })?.unitId;
                  if (uid) {
                    navigateWithFilter('data_audit', {
                      unitId: uid,
                      categoryId: selectedCatId || undefined,
                    });
                  }
                }}
              >
                {unitData.map((u) => (
                  <Cell
                    key={u.unitId}
                    fill={
                      u.audits === 0
                        ? '#CBD5E1'
                        : u.kepatuhan >= target
                        ? '#159D98'
                        : u.kepatuhan >= 70
                        ? '#F5A623'
                        : '#F04452'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Chart 3: Line Chart Tren Kepatuhan Bulanan */}
      <section className="glass-card p-5">
        <div className="mb-4">
          <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
            3. Tren Kepatuhan Bulanan (Patuh, Tidak Patuh &amp; Perlu Perbaikan)
          </h2>
          <p className="text-xs text-[#78909C]">
            Pemantauan konsistensi kepatuhan dan tren temuan dari bulan ke bulan
          </p>
        </div>
        <div className="h-[280px] w-full">
          {monthlyData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#78909C]">
              Belum ada data audit untuk menampilkan tren bulanan.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData} margin={{ top: 10, right: 20, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" />
                <XAxis dataKey="month" tick={{ fill: '#163B55', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#78909C', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: 'rgba(255,255,255,0.95)', borderRadius: 14, border: '1px solid #fff', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="patuhPct" name="Kepatuhan (%)" stroke="#16A36A" strokeWidth={2.8} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="tidakPatuh" name="Tidak Patuh" stroke="#F04452" strokeWidth={2.2} dot={{ r: 3.5 }} />
                <Line type="monotone" dataKey="perluPerbaikan" name="Perlu Perbaikan" stroke="#F5A623" strokeWidth={2.2} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  );
};

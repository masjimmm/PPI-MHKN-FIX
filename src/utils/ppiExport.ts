import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import type { AppSettings, AuditRecord, DocumentLogRecord, SavedDocumentRecord } from '../types/ppi';

export type ExecutiveReportType =
  | 'monthly'
  | 'unit'
  | 'category'
  | 'compliance'
  | 'noncompliance'
  | 'followup';

function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  rightLine1: string,
  rightLine2: string
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  // Primary Navy header
  doc.setFillColor(6, 75, 120);
  doc.rect(0, 0, pageWidth, 26, 'F');
  // Mint-Teal accent bar
  doc.setFillColor(21, 157, 152);
  doc.rect(0, 26, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(title, 14, 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, 18.5);
  doc.text(rightLine1, pageWidth - 14, 11.5, { align: 'right' });
  doc.text(rightLine2, pageWidth - 14, 18.5, { align: 'right' });
}

export function exportAuditDetailPdf(audit: AuditRecord, settings: AppSettings) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  drawPdfHeader(
    doc,
    'MAYAPADA HOSPITAL KUNINGAN — AUDIT SUPERVISI PPI',
    settings.hospitalAddress || 'Komite Pencegahan dan Pengendalian Infeksi (PPI)',
    `No. Audit: ${audit.auditNumber}`,
    `Tanggal: ${audit.auditDate}${audit.auditTime ? ` · ${audit.auditTime}` : ''}`
  );

  doc.setTextColor(22, 59, 85);

  autoTable(doc, {
    startY: 34,
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 2.6, textColor: [22, 59, 85] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [234, 245, 250], cellWidth: 38 },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', fillColor: [234, 245, 250], cellWidth: 38 },
      3: { cellWidth: 53 },
    },
    body: [
      ['Unit yang Diaudit', audit.unitName, 'Kategori Audit', audit.categoryName],
      ['Auditor / IPCN', audit.auditorName, 'Petugas / PIC Unit', audit.auditedStaffName || '-'],
      ['Shift & Status', `${audit.shift || 'Pagi'} · ${audit.status}`, 'Status Tindak Lanjut', audit.followUpStatus],
      [
        'Tingkat Kepatuhan',
        `${audit.complianceRate}% (${audit.totalCompliant}/${audit.totalApplicable} Patuh)`,
        'Temuan / Perbaikan',
        `${audit.totalFindings} Tidak Patuh · ${audit.totalNeedsImprovement ?? 0} Perlu Perbaikan`,
      ],
    ],
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 76;

  let y = afterMetaY + 8;

  if (audit.details.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Hasil Pengamatan Checklist PPI', 14, afterMetaY + 8);

    autoTable(doc, {
      startY: afterMetaY + 11,
      head: [['No', 'Indikator / Pertanyaan Checklist', 'Status', 'Catatan / Temuan']],
      body: audit.details.map((d, idx) => [
        String(idx + 1),
        d.question,
        d.answer || '-',
        [d.note, d.finding, d.recommendation ? `Rek: ${d.recommendation}` : ''].filter(Boolean).join(' · ') || '-',
      ]),
      headStyles: { fillColor: [6, 75, 120], textColor: [255, 255, 255] },
      styles: { fontSize: 8.2, cellPadding: 2.4 },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 94 },
        2: { cellWidth: 28 },
        3: { cellWidth: 50 },
      },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150) + 8;
  }

  if (y > 225) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Ringkasan Temuan Audit:', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const findingsLines = doc.splitTextToSize(audit.findingsSummary || 'Tidak ada catatan temuan tambahan.', 182);
  doc.text(findingsLines, 14, y + 5);
  y += 8 + findingsLines.length * 4.4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Rekomendasi Perbaikan:', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const recLines = doc.splitTextToSize(
    [audit.recommendation, audit.followUp?.actionTaken ? `Tindak lanjut: ${audit.followUp.actionTaken}` : '']
      .filter(Boolean)
      .join('\n') || '-',
    182
  );
  doc.text(recLines, 14, y + 5);
  y += 8 + recLines.length * 4.4;

  if (audit.repairNotes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Dokumentasi / Catatan Perbaikan:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    const repLines = doc.splitTextToSize(audit.repairNotes, 182);
    doc.text(repLines, 14, y + 5);
    y += 8 + repLines.length * 4.4;
  }

  if (y > 230) {
    doc.addPage();
    y = 20;
  }

  // Digital Signatures
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Pengesahan Tanda Tangan Digital', 14, y);
  y += 5;

  const drawSigBox = (x: number, title: string, sig?: AuditRecord['signatures']['auditor']) => {
    doc.setDrawColor(190, 215, 228);
    doc.roundedRect(x, y, 86, 46, 2.5, 2.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(title, x + 4, y + 6);
    if (sig?.signaturePng) {
      try {
        doc.addImage(sig.signaturePng, 'PNG', x + 12, y + 8.5, 62, 20);
      } catch {
        // ignore invalid image
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.text(sig.signerName, x + 4, y + 33.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.text(sig.signerTitle || sig.unitName, x + 4, y + 38);
      doc.text(new Date(sig.signedAt).toLocaleString('id-ID'), x + 4, y + 42.5);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text('(Belum ditandatangani)', x + 22, y + 25);
    }
  };

  drawSigBox(14, 'Auditor / IPCN', audit.signatures.auditor);
  drawSigBox(110, 'Penanggung Jawab Unit', audit.signatures.unitPic);

  doc.save(`${audit.auditNumber}_${audit.unitName.replace(/\s+/g, '_')}.pdf`);
}

export function exportAuditsTablePdf(
  audits: AuditRecord[],
  settings: AppSettings,
  title = 'Laporan Data Audit Supervisi PPI'
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  drawPdfHeader(
    doc,
    title.toUpperCase(),
    `${settings.hospitalName} · ${settings.auditPeriodLabel}`,
    `Total Audit: ${audits.length}`,
    `Dicetak: ${new Date().toLocaleString('id-ID')}`
  );

  autoTable(doc, {
    startY: 33,
    head: [
      [
        'ID Audit',
        'Tanggal',
        'Unit',
        'Kategori',
        'Auditor',
        'Item',
        'Patuh',
        'Tidak Patuh',
        'Perbaikan',
        'Kepatuhan',
        'Status TL',
      ],
    ],
    body: audits.map((a) => [
      a.auditNumber,
      a.auditDate,
      a.unitName,
      a.categoryName,
      a.auditorName,
      String(a.totalApplicable),
      String(a.totalCompliant),
      String(a.totalFindings),
      String(a.totalNeedsImprovement ?? 0),
      `${a.complianceRate}%`,
      a.followUpStatus,
    ]),
    headStyles: { fillColor: [21, 157, 152], textColor: [255, 255, 255] },
    styles: { fontSize: 8.2, cellPadding: 2.3 },
  });

  doc.save(`Laporan_Audit_PPI_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportExecutiveReportPdf(
  reportType: ExecutiveReportType,
  audits: AuditRecord[],
  settings: AppSettings,
  periodLabel: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const titles: Record<ExecutiveReportType, string> = {
    monthly: 'Laporan Audit Supervisi PPI Bulanan',
    unit: 'Laporan Kepatuhan PPI per Unit Rumah Sakit',
    category: 'Laporan Kepatuhan PPI per Kategori Audit',
    compliance: 'Laporan Kepatuhan & Pencapaian Target PPI',
    noncompliance: 'Laporan Temuan Ketidakpatuhan & Perlu Perbaikan',
    followup: 'Laporan Evaluasi & Tindak Lanjut Audit PPI',
  };

  const totalCompliant = audits.reduce((s, a) => s + a.totalCompliant, 0);
  const totalApplicable = audits.reduce((s, a) => s + a.totalApplicable, 0);
  const totalNonComp = audits.reduce((s, a) => s + a.totalFindings, 0);
  const totalNeeds = audits.reduce((s, a) => s + (a.totalNeedsImprovement ?? 0), 0);
  const overallRate = totalApplicable > 0 ? Math.round((totalCompliant / totalApplicable) * 1000) / 10 : 0;

  drawPdfHeader(
    doc,
    `MAYAPADA HOSPITAL KUNINGAN — ${titles[reportType].toUpperCase()}`,
    `${settings.hospitalName} · ${periodLabel} · Target Kepatuhan: ${settings.complianceTarget}%`,
    `Kepatuhan Keseluruhan: ${overallRate}%`,
    `Dicetak: ${new Date().toLocaleString('id-ID')}`
  );

  // Executive KPI strip
  autoTable(doc, {
    startY: 32,
    theme: 'grid',
    head: [['Total Audit', 'Item Berlaku', 'Patuh', 'Tidak Patuh', 'Perlu Perbaikan', 'Kepatuhan (%)']],
    body: [
      [
        String(audits.length),
        String(totalApplicable),
        String(totalCompliant),
        String(totalNonComp),
        String(totalNeeds),
        `${overallRate}%`,
      ],
    ],
    headStyles: { fillColor: [6, 75, 120], textColor: [255, 255, 255] },
    styles: { fontSize: 9, halign: 'center', cellPadding: 2.5 },
  });

  const startY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 52) + 6;

  if (reportType === 'unit') {
    const map = new Map<string, { audits: number; patuh: number; app: number; tp: number; pp: number; done: number }>();
    audits.forEach((a) => {
      const cur = map.get(a.unitName) ?? { audits: 0, patuh: 0, app: 0, tp: 0, pp: 0, done: 0 };
      cur.audits += 1;
      cur.patuh += a.totalCompliant;
      cur.app += a.totalApplicable;
      cur.tp += a.totalFindings;
      cur.pp += a.totalNeedsImprovement ?? 0;
      if (a.followUpStatus === 'Selesai') cur.done += 1;
      map.set(a.unitName, cur);
    });
    autoTable(doc, {
      startY,
      head: [['Unit', 'Jml Audit', 'Patuh', 'Tidak Patuh', 'Perlu Perbaikan', 'Kepatuhan', 'TL Selesai']],
      body: Array.from(map.entries()).map(([unit, v]) => [
        unit,
        String(v.audits),
        String(v.patuh),
        String(v.tp),
        String(v.pp),
        `${v.app > 0 ? Math.round((v.patuh / v.app) * 1000) / 10 : 0}%`,
        `${v.done}/${v.audits}`,
      ]),
      headStyles: { fillColor: [21, 157, 152], textColor: [255, 255, 255] },
      styles: { fontSize: 8.5, cellPadding: 2.4 },
    });
  } else if (reportType === 'category') {
    const map = new Map<string, { audits: number; patuh: number; app: number; tp: number; pp: number }>();
    audits.forEach((a) => {
      const cur = map.get(a.categoryName) ?? { audits: 0, patuh: 0, app: 0, tp: 0, pp: 0 };
      cur.audits += 1;
      cur.patuh += a.totalCompliant;
      cur.app += a.totalApplicable;
      cur.tp += a.totalFindings;
      cur.pp += a.totalNeedsImprovement ?? 0;
      map.set(a.categoryName, cur);
    });
    autoTable(doc, {
      startY,
      head: [['Kategori Audit', 'Jml Audit', 'Item Berlaku', 'Patuh', 'Tidak Patuh', 'Perlu Perbaikan', 'Kepatuhan']],
      body: Array.from(map.entries()).map(([cat, v]) => [
        cat,
        String(v.audits),
        String(v.app),
        String(v.patuh),
        String(v.tp),
        String(v.pp),
        `${v.app > 0 ? Math.round((v.patuh / v.app) * 1000) / 10 : 0}%`,
      ]),
      headStyles: { fillColor: [21, 157, 152], textColor: [255, 255, 255] },
      styles: { fontSize: 8.5, cellPadding: 2.4 },
    });
  } else if (reportType === 'noncompliance') {
    const issueRows = audits.flatMap((a) =>
      a.details
        .filter((d) => d.answer === 'Tidak Patuh' || d.answer === 'Perlu Perbaikan')
        .map((d) => [
          a.auditNumber,
          a.auditDate,
          a.unitName,
          a.categoryName,
          d.question,
          d.answer,
          d.finding || d.note || a.findingsSummary || '-',
          d.recommendation || a.recommendation || '-',
        ])
    );
    autoTable(doc, {
      startY,
      head: [['ID Audit', 'Tanggal', 'Unit', 'Kategori', 'Item Temuan', 'Status', 'Catatan Temuan', 'Rekomendasi']],
      body: issueRows.length > 0 ? issueRows : [['-', '-', '-', '-', 'Tidak ada temuan ketidakpatuhan pada periode ini', '-', '-', '-']],
      headStyles: { fillColor: [240, 68, 82], textColor: [255, 255, 255] },
      styles: { fontSize: 8, cellPadding: 2.2 },
    });
  } else if (reportType === 'followup') {
    autoTable(doc, {
      startY,
      head: [['ID Audit', 'Tanggal', 'Unit', 'Kategori', 'Temuan', 'PIC Unit', 'Target', 'Status TL', 'Tindakan & Verifikasi']],
      body: audits.map((a) => [
        a.auditNumber,
        a.auditDate,
        a.unitName,
        a.categoryName,
        `${a.totalFindings} TP / ${a.totalNeedsImprovement ?? 0} PP`,
        a.followUp?.picName || a.auditedStaffName,
        a.followUp?.targetDate || '-',
        a.followUpStatus,
        [a.followUp?.actionTaken, a.followUp?.verifiedBy ? `Verif: ${a.followUp.verifiedBy}` : ''].filter(Boolean).join(' · ') || '-',
      ]),
      headStyles: { fillColor: [22, 135, 184], textColor: [255, 255, 255] },
      styles: { fontSize: 8.2, cellPadding: 2.3 },
    });
  } else {
    // monthly & compliance
    autoTable(doc, {
      startY,
      head: [['ID Audit', 'Tanggal', 'Unit', 'Kategori', 'Auditor', 'Patuh', 'Tidak Patuh', 'Perbaikan', 'Kepatuhan', 'Target']],
      body: audits.map((a) => [
        a.auditNumber,
        a.auditDate,
        a.unitName,
        a.categoryName,
        a.auditorName,
        String(a.totalCompliant),
        String(a.totalFindings),
        String(a.totalNeedsImprovement ?? 0),
        `${a.complianceRate}%`,
        a.complianceRate >= settings.complianceTarget ? 'Tercapai' : 'Di Bawah Target',
      ]),
      headStyles: { fillColor: [21, 157, 152], textColor: [255, 255, 255] },
      styles: { fontSize: 8.2, cellPadding: 2.3 },
    });
  }

  doc.save(`Laporan_PPI_${reportType}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportAuditsExcel(audits: AuditRecord[], fileName = 'Data_Audit_Supervisi_PPI_MHK.xlsx') {
  const auditRows = audits.map((a) => ({
    'ID Audit': a.auditNumber,
    'Tanggal Audit': a.auditDate,
    'Waktu': a.auditTime || '',
    'Shift': a.shift || '',
    'Unit': a.unitName,
    'Kategori': a.categoryName,
    'Auditor / IPCN': a.auditorName,
    'Petugas / PIC Unit': a.auditedStaffName,
    'Status Audit': a.status,
    'Item Berlaku': a.totalApplicable,
    'Patuh': a.totalCompliant,
    'Tidak Patuh': a.totalFindings,
    'Perlu Perbaikan': a.totalNeedsImprovement ?? 0,
    'Kepatuhan (%)': a.complianceRate,
    'Status Tindak Lanjut': a.followUpStatus,
    'Target Penyelesaian': a.followUp?.targetDate || '',
    'Verifikasi IPCN': a.followUp?.verifiedBy || '',
    'Ringkasan Temuan': a.findingsSummary,
    'Rekomendasi': a.recommendation,
  }));

  const detailRows = audits.flatMap((a) =>
    a.details.map((d) => ({
      'ID Audit': a.auditNumber,
      'Tanggal': a.auditDate,
      'Unit': a.unitName,
      'Kategori': a.categoryName,
      'Pertanyaan Checklist': d.question,
      'Status': d.answer || '-',
      'Catatan': d.note,
      'Temuan': d.finding || '',
      'Rekomendasi': d.recommendation || '',
    }))
  );

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(auditRows.length > 0 ? auditRows : [{ Info: 'Belum ada data audit' }]);
  const ws2 = XLSX.utils.json_to_sheet(detailRows.length > 0 ? detailRows : [{ Info: 'Belum ada detail checklist' }]);
  XLSX.utils.book_append_sheet(wb, ws1, 'AUDIT_HEADER');
  XLSX.utils.book_append_sheet(wb, ws2, 'AUDIT_DETAIL');
  XLSX.writeFile(wb, fileName);
}

export function exportRecapPdf(
  unitSummary: Array<{
    unitName: string;
    totalAudits: number;
    totalFindings: number;
    resolvedFindings: number;
    pendingFindings: number;
    avgCompliance: number;
  }>,
  settings: AppSettings
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawPdfHeader(
    doc,
    'REKAPITULASI KEPATUHAN AUDIT SUPERVISI PPI',
    `${settings.hospitalName} · ${settings.auditPeriodLabel}`,
    `Target: ${settings.complianceTarget}%`,
    `Dicetak: ${new Date().toLocaleDateString('id-ID')}`
  );

  autoTable(doc, {
    startY: 34,
    head: [['Unit Rumah Sakit', 'Jml Audit', 'Total Temuan', 'Selesai', 'Belum Selesai', 'Kepatuhan (%)']],
    body: unitSummary.map((r) => [
      r.unitName,
      String(r.totalAudits),
      String(r.totalFindings),
      String(r.resolvedFindings),
      String(r.pendingFindings),
      `${r.avgCompliance}%`,
    ]),
    headStyles: { fillColor: [6, 75, 120], textColor: [255, 255, 255] },
    styles: { fontSize: 8.8, cellPadding: 2.8 },
  });

  doc.save(`Rekapitulasi_PPI_MHK_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export async function downloadGasBundleZip(files: Array<{ name: string; content: string }>) {
  const zip = new JSZip();
  files.forEach((f) => {
    zip.file(f.name, f.content);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MHK_PPI_Google_Apps_Script.zip';
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCodeGsFile(content: string, fileName = 'Code.gs') {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(raw: unknown): string {
  const str = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsvRows(headers: string[], rows: unknown[][], fileName: string) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportDocumentLogsExcel(logs: DocumentLogRecord[]) {
  const rows = logs.map((l) => ({
    'ID Log': l.log_id,
    'Waktu': new Date(l.timestamp).toLocaleString('id-ID'),
    'Pengguna': l.user_name,
    'Email': l.user_email,
    'Peran': l.role,
    'Unit RS': l.unit_name,
    'Perangkat': l.device_info,
    'Kategori Dokumen': l.document_category,
    'Jenis Aksi': l.action_type,
    'Nomor Dokumen': l.doc_number || '-',
    'Judul Dokumen': l.document_title,
    'Metadata': l.document_metadata,
    'Status': l.compliance_or_status,
    'Tautan File': l.file_url_or_payload || '-',
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'Belum ada log aktivitas dokumen' }]);
  XLSX.utils.book_append_sheet(wb, ws, 'DOCUMENT_LOGS');
  XLSX.writeFile(wb, `Log_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportDocumentLogsCsv(logs: DocumentLogRecord[]) {
  const headers = [
    'ID Log',
    'Waktu',
    'Pengguna',
    'Email',
    'Peran',
    'Unit RS',
    'Perangkat',
    'Kategori Dokumen',
    'Jenis Aksi',
    'Nomor Dokumen',
    'Judul Dokumen',
    'Metadata',
    'Status Validasi',
    'Tautan File',
  ];
  const rows = logs.map((l) => [
    l.log_id,
    new Date(l.timestamp).toLocaleString('id-ID'),
    l.user_name,
    l.user_email,
    l.role,
    l.unit_name,
    l.device_info,
    l.document_category,
    l.action_type,
    l.doc_number || '-',
    l.document_title,
    l.document_metadata,
    l.compliance_or_status,
    l.file_url_or_payload || '-',
  ]);
  downloadCsvRows(headers, rows, `Log_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportDocumentLogsPdf(logs: DocumentLogRecord[], settings: AppSettings) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawPdfHeader(
    doc,
    'LOG AKTIVITAS DOKUMEN PPI — MAYAPADA HOSPITAL KUNINGAN',
    `${settings.hospitalName} · Komite Pencegahan & Pengendalian Infeksi`,
    `Total Log: ${logs.length}`,
    `Dicetak: ${new Date().toLocaleString('id-ID')}`
  );
  autoTable(doc, {
    startY: 33,
    head: [['Waktu', 'Pengguna & Unit', 'Kategori', 'Aksi', 'Judul & Nomor Dokumen', 'Status']],
    body: logs.map((l) => [
      new Date(l.timestamp).toLocaleString('id-ID'),
      `${l.user_name}\n${l.unit_name} (${l.role})`,
      l.document_category,
      l.action_type,
      `${l.doc_number ? `[${l.doc_number}] ` : ''}${l.document_title}\n${l.document_metadata}`,
      l.compliance_or_status,
    ]),
    headStyles: { fillColor: [14, 58, 99], textColor: [255, 255, 255] },
    styles: { fontSize: 7.8, cellPadding: 2.3 },
  });
  doc.save(`Log_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportSavedDocumentsExcel(docs: SavedDocumentRecord[]) {
  const rows = docs.map((d) => ({
    'ID Dokumen': d.doc_id,
    'Nomor Dokumen / SPO': d.doc_number,
    'Judul Dokumen': d.doc_title,
    'Kategori': d.category,
    'Unit Pemilik': d.unit_owner,
    'Diunggah Oleh': d.uploaded_by,
    'Diperbarui': new Date(d.updated_at).toLocaleString('id-ID'),
    'Format': d.file_format,
    'Status Validasi': d.validation_status,
    'Tautan Dokumen': d.drive_url || '-',
    'Catatan': d.notes || '',
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'Belum ada dokumen tersimpan' }]);
  XLSX.utils.book_append_sheet(wb, ws, 'SAVED_DOCUMENTS');
  XLSX.writeFile(wb, `Arsip_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportSavedDocumentsCsv(docs: SavedDocumentRecord[]) {
  const headers = [
    'ID Dokumen',
    'Nomor Dokumen / SPO',
    'Judul Dokumen',
    'Kategori',
    'Unit Pemilik',
    'Diunggah Oleh',
    'Terakhir Diperbarui',
    'Format',
    'Status Persetujuan',
    'Tautan File',
    'Catatan',
  ];
  const rows = docs.map((d) => [
    d.doc_id,
    d.doc_number,
    d.doc_title,
    d.category,
    d.unit_owner,
    d.uploaded_by,
    new Date(d.updated_at).toLocaleString('id-ID'),
    d.file_format,
    d.validation_status,
    d.drive_url || '-',
    d.notes || '',
  ]);
  downloadCsvRows(headers, rows, `Arsip_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.csv`);
}

export function exportSavedDocumentsPdf(docs: SavedDocumentRecord[], settings: AppSettings) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  drawPdfHeader(
    doc,
    'ARSIP DOKUMEN TERSIMPAN PPI — MAYAPADA HOSPITAL KUNINGAN',
    `${settings.hospitalName} · Pedoman, SPO, ICRA, Bundle & Laporan Audit PPI`,
    `Total Dokumen: ${docs.length}`,
    `Dicetak: ${new Date().toLocaleString('id-ID')}`
  );
  autoTable(doc, {
    startY: 33,
    head: [['Nomor Dokumen', 'Judul Dokumen', 'Kategori', 'Unit Pemilik', 'Format', 'Status Validasi', 'Diperbarui']],
    body: docs.map((d) => [
      d.doc_number,
      d.doc_title,
      d.category,
      d.unit_owner,
      d.file_format,
      d.validation_status,
      new Date(d.updated_at).toLocaleDateString('id-ID'),
    ]),
    headStyles: { fillColor: [0, 137, 150], textColor: [255, 255, 255] },
    styles: { fontSize: 8, cellPadding: 2.4 },
  });
  doc.save(`Arsip_Dokumen_PPI_MHK_${new Date().toISOString().slice(0, 10)}.pdf`);
}

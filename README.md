# Dashboard Audit Supervisi PPI — Mayapada Hospital Kuningan

Aplikasi web untuk audit supervisi dan monitoring umum (*general audit monitoring*) di lingkungan Mayapada Hospital Kuningan. Repo ini adalah versi aktif/terbaru dari dashboard audit PPI.

## Fitur utama

- **Modul audit PPI**: input audit, data audit, detail audit, analisis temuan, evaluasi dan tindak lanjut (*follow-up*), monitoring, serta rekap laporan.
- Pengelolaan unit dan pemantauan dokumen oleh admin, halaman panduan, dan pengaturan aplikasi.
- Tanda tangan digital pada proses audit.
- Modul pendukung: manajemen dokumen terkendali dengan kartu QR, timesheet, proyek, manajemen akun, audit log, dan pusat notifikasi.
- Sinkronisasi data melalui Google Apps Script (folder `google-apps-script/` dan endpoint `api/gas-sync.ts`), penyimpanan Firebase/Firestore, dan endpoint pemeriksaan kesehatan layanan (`api/health.ts`).
- Pengolahan dokumen Word/PDF dan ekspor laporan (PDF/Excel).

## Teknologi

- React + TypeScript, dibangun dengan Vite, Tailwind CSS untuk antarmuka
- Express sebagai server pendamping (`server.ts`)
- Google Apps Script untuk sinkronisasi data, Firebase / Firestore untuk penyimpanan
- Recharts/Chart.js untuk grafik, jsPDF untuk PDF, docx untuk dokumen Word, SheetJS (xlsx) untuk Excel, qrcode untuk QR code
- Vercel (`vercel.json`) untuk deployment, Bun sebagai package manager

## Menjalankan secara lokal

Prasyarat: [Bun](https://bun.sh) (repo ini memakai `bun.lock`).

```bash
bun install
bun run dev      # menjalankan server pengembangan (tsx server.ts)
bun run build    # build produksi dengan Vite
bun run start    # menjalankan server
bun run lint     # pemeriksaan TypeScript (tsc --noEmit)
```

Siapkan konfigurasi lingkungan lokal Anda sendiri sebelum menjalankan aplikasi. Jangan pernah membagikan kredensial atau file `.env`.

## Catatan kerahasiaan data

Repo ini berkaitan dengan proses audit internal. Jangan memasukkan data audit/temuan nyata, nama unit, kredensial, atau URL internal ke dalam repo, screenshot, maupun demo publik. Gunakan data contoh/dummy untuk keperluan dokumentasi dan portofolio.

## Status / versi

- **Status:** versi aktif/terbaru (Desember 2026).
- Menggantikan versi awal di repo `Dashboard-PPI-MHKN`.
- Istilah yang digunakan adalah *general audit monitoring* (sebelumnya *compliance*).

# Plan: Omni Jumphost

Daftar kerja sampai versi 1.0 dan sesudahnya, dari PRD. Diperbarui setiap kali satu item selesai.
`[x]` selesai dan sudah dicek · `[~]` sebagian · `[ ]` belum.

## Posisi sekarang

Test teknis (M0). Host diatur dari layar Hosts dan tersimpan di database.

- [x] SSH dengan password di tab browser, termasuk algoritma lama per host (test container)
- [x] Telnet untuk perangkat lama, dengan peringatan "Not encrypted" (perangkat tiruan)
- [x] RDP (NLA dan TLS), file lewat drive, download lewat folder `Download` (test container)
- [x] Tab multi-sesi, tree folder
- [x] Sesi bisa dipindah ke jendela sendiri (**New window**), ukurannya mengikuti jendela
- [x] Host key dan sertifikat RDP disimpan, yang berubah ditolak
- [x] Samples dan situs publik dibuang

## 0. Perbaikan dan sisa M0

- [x] 0.1 SSH/RDP ditolak di `jumphostalter.alterbytelabs.com` (alamat di `.env` masih yang lama)
- [x] 0.2 Pesan yang jelas kalau alamat halaman tidak cocok, dan boleh lebih dari satu alamat (`MORE_URLS`)
- [x] 0.3 Sesi putus ditinggal: sesi idle 6 menit bertahan, jadi koneksi dari laptop yang terputus (sleep atau jaringan)
- [~] 0.4 Cek browser yang kadang gagal: ganti tab dan gambar RDP sudah diperbaiki; cek `put`/`get` pernah 1 kali tanpa jawaban, sebabnya belum ketemu
- [~] 0.5 Kamu coba: Windows asli sudah connect (RDP); drive, `Download` dan switch/router asli belum dilaporkan
- [x] 0.6 M0 langkah 4: nama, ukuran dan arah file di gateway (test container)
- [x] 0.7 M0 langkah 5: web GUI di Chromium container (test container)
- [ ] 0.8 M0 langkah 6 dan 7: SCP/FTP/TFTP, temporary file server
- [ ] 0.9 Jawaban 8 pertanyaan M0 dan daftar perubahan PRD (pertanyaan 6 bagian kamu)

## 1. Kelola host dari layar (M1)

Dikerjakan berurutan. Spec dulu, karena ada tabel baru.

- [x] 1.1 Spec host ([hosts](../hosts/SPEC.md))
- [x] 1.2 Tambah, edit, hapus host: nama, tipe, alamat, port, folder, catatan (FR-1)
- [x] 1.3 Credential tersimpan terenkripsi dengan `VAULT_KEY`, tidak pernah ditampilkan lagi (FR-10, SEC-2, SEC-17)
- [x] 1.4 Alamat yang menunjuk ke jump host sendiri ditolak (SEC-3), kecuali IP LAN server itu sendiri
- [~] 1.5 Folder: All Hosts seperti file explorer, folder dibuat dan diubah namanya lewat pop up, dipilih di form host ([host-folders](../host-folders/SPEC.md)); unit test lulus, belum dicoba di browser. Belum bisa pindah banyak host sekaligus
- [~] 1.6 Login ditanya saat connect untuk host SSH/RDP yang dicentang **Ask at each connect** (FR-11): unit test lulus, belum dicoba di browser
- [~] 1.7 SSH dengan private key (FR-4): sudah dibuat ([session-audit](../session-audit/SPEC.md)), unit test lulus, belum dicoba di browser
- [~] 1.8 Approve host key yang berubah dari layar, di Edit host (SEC-5, AC-7): sudah dibuat ([host-keys](../host-keys/SPEC.md)), unit test lulus, belum dicoba di browser
- [~] 1.9 Import CSV di All Hosts (FR-1): unit test lulus, belum dicoba di browser

## 2. Akses dan audit (M1)

- [~] 2.1 Grant per orang atau grup untuk folder dan host (FR-2, FR-3, FR-55): sudah dibuat ([host-grants](../host-grants/SPEC.md)), unit test lulus, belum dicoba di browser
- ~~2.2 Wajib two-factor atau passkey untuk yang boleh connect (SEC-1)~~ tidak diwajibkan (diputuskan 30-12-2026); tetap bisa dipakai sendiri
- [~] 2.3 Audit log: koneksi, penolakan, perubahan host, export CSV (FR-24): di halaman Activity, unit test lulus, belum dicoba di browser
- [~] 2.4 Admin melihat sesi berjalan dan memutusnya (FR-22, FR-23): sudah dibuat ([live-sessions](../live-sessions/SPEC.md)), unit test lulus, belum dicoba di browser
- [~] 2.5 Satu isian Notes sebelum connect (boleh kosong), masuk audit log (FR-25): unit test lulus, belum dicoba di browser
- [ ] 2.6 Preview paste lebih dari satu baris (FR-26)
- [~] 2.7 Diagnosa gagal connect: DNS, port, sertifikat, login ditampilkan sebagai langkah di bawah pesan (FR-27): unit test lulus, belum dicoba di browser
- [~] 2.8 Batas idle dan durasi sesi (FR-9): sudah dibuat ([live-sessions](../live-sessions/SPEC.md)), unit test lulus, belum dicoba di browser
- [x] 2.9 Buang fitur kit yang tidak dipakai: `payments`, `automation`

## 3. Session manager dan sharing (M1b)

- [ ] 3.1 Cari di semua detail host, favorit dan terakhir dipakai (FR-42)
- [ ] 3.2 Setting folder diwariskan ke host (FR-43)
- [ ] 3.3 Pilih banyak host sekaligus (FR-44)
- [ ] 3.4 Halaman detail host dan field tambahan (FR-45)
- [ ] 3.5 Host pribadi operator (FR-46)
- [ ] 3.6 Share: detail saja, atau dengan credential (FR-47 sampai FR-50)

## 4. RDP, file, clipboard (M2)

- [~] 4.1 Clipboard: teks dua arah untuk RDP sudah; belum bisa diatur per folder (FR-21)
- [x] 4.2 File untuk SSH dan RDP: Temporary dan Persistent files per orang, drag and drop, SCP ([file-areas](../file-areas/SPEC.md)); SFTP tidak dibuat
- [~] 4.3 Transfer dicatat di log gateway dengan id orang dan host; belum masuk audit log, belum ada izin per folder (FR-18, FR-19)
- [ ] 4.4 Layout keyboard per host (FR-5)
- [~] 4.5 SCP client lewat sesi SSH sudah; FTP, TFTP dan halaman transfer belum (FR-37 sampai FR-40)
- [ ] 4.6 Temporary file server (FR-51 sampai FR-54)

## 5. Recording dan rilis 1.0 (M4, M5)

- [~] 5.1 Rekam sesi dan replay (FR-13 sampai FR-17): SSH dan Telnet direkam ([session-audit](../session-audit/SPEC.md)), layar RDP dan browser juga kalau dinyalakan super admin ([screen-recording](../screen-recording/SPEC.md)), semua di Audit log. Rekaman layar belum dicoba dengan server asli
- [~] 5.1b Salinan rekaman ke S3, SFTP, SMB atau WebDAV ([recording-storage](../recording-storage/SPEC.md)): sudah live, unit test lulus; belum dicoba ke storage asli
- [~] 5.2 Installer satu script (`install-jumphost.sh`, juga untuk update), backup dan restore (`backup-jumphost.sh`), Settings → Health: unit test lulus, backup sudah dicoba di server, restore database dicoba di database sementara; halaman belum dicoba di browser
- [ ] 5.3 Dokumentasi, `SECURITY.md`, versi dipin dan image ditandatangani (SEC-11)

## 6. Sesudah 1.0

- [x] 6.1 Public dan private browser (Chromium di container pada jump host), bebas ke alamat apa saja kecuali jump host sendiri ([virtual-browser](../virtual-browser/SPEC.md)). Belum dicoba dengan firewall atau vCenter asli
- [ ] 6.2 Change record (1.1)
- [ ] 6.3 Akses tamu untuk vendor (1.2)

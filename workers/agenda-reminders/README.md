# Pengingat Agenda melalui Gmail dan WhatsApp

Management atau Super Admin memilih PIC dan waktu pengingat (15, 30, atau 60 menit sebelum agenda). Worker memeriksa waktu setiap lima menit. Jadwal Agenda mengikuti WIB. Agenda lama dimigrasikan dengan pengingat nonaktif. Agenda bersama tidak dikirim ke seluruh tim.

## Urutan konfigurasi staging

1. Pada database **pengujian** Jobdesk yang sudah memiliki skema aplikasi, jalankan hanya migrasi baru [20261205_002_agenda_reminders.sql](../../supabase/migrations/20261205_002_agenda_reminders.sql) sebelum membangun frontend versi ini. Gunakan SQL Editor sebagai administrator jika migrasi basis aplikasi dikelola manual.
2. Aktifkan kanal bagi satu PIC penguji setelah persetujuan penerima. Gunakan UUID profil pemilik akun, yaitu nilai `team_members.user_id`. Contoh berikut harus diisi dengan UUID dan nomor penguji yang benar.

   ```sql
   insert into journeyfx_private.agenda_reminder_contacts
     (profile_id, gmail_enabled, whatsapp_e164)
   values ('UUID_PROFIL_PENGUJI', true, '+628123456789')
   on conflict (profile_id) do update
     set gmail_enabled = excluded.gmail_enabled,
         whatsapp_e164 = excluded.whatsapp_e164;
   ```

   Email dikirim ke alamat Supabase Auth PIC yang sudah terkonfirmasi. Gunakan `false` untuk mematikan email atau `null` untuk mematikan WhatsApp. Profil dan anggota tim harus aktif.
3. Buat **Worker terpisah** menggunakan [wrangler.jsonc](wrangler.jsonc). Cron dideklarasikan di file itu. Worker tidak memerlukan domain publik dan tidak menggantikan Worker frontend Jobdesk. Atur variabel dan rahasia server Worker sesuai tabel.
4. Setelah akun pengirim siap, deploy Worker pengingat dari root repo dengan `npx wrangler deploy --config workers/agenda-reminders/wrangler.jsonc`. Pastikan Cron terlihat pada trigger Worker. Deploy frontend Jobdesk sesudah migrasi, lalu buat agenda uji dengan PIC yang sudah menyetujui.

| Nama | Isi |
|---|---|
| `SUPABASE_URL` | URL proyek Jobdesk pengujian |
| `SUPABASE_SERVICE_ROLE_KEY` | Kunci server legacy `service_role` dari proyek yang sama, disimpan sebagai secret Worker |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | OAuth milik akun pengirim Gmail yang memberi izin `https://www.googleapis.com/auth/gmail.send` dan akses offline. Aktifkan Gmail API pada proyek Google Cloud. Simpan client secret dan refresh token sebagai secret Worker. |
| `GMAIL_FROM` | Alamat Gmail pengirim yang memberi izin |
| `WHATSAPP_TOKEN` | Access token server Meta dengan izin pengiriman WhatsApp Business, disimpan sebagai secret Worker |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` | ID nomor pengirim WhatsApp Business dan versi Graph API yang aktif untuk akun itu, termasuk awalan `v` |
| `WHATSAPP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANGUAGE` | Nama dan kode bahasa template Meta yang disetujui. Gunakan template dengan tiga variabel body berurutan: judul agenda, tanggal/jam WIB, lokasi. |

Satu kanal bisa diuji lebih dulu dengan mengisi hanya konfigurasi kanal tersebut. Simpan rahasia di Worker pengingat, tanpa awalan `VITE_`. Gunakan [Gmail API](https://developers.google.com/workspace/gmail/api/guides/sending) dan [WhatsApp Business Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/) untuk menyiapkan pengirim.

## Verifikasi pengiriman

- Jadwalkan agenda uji sekitar 25 menit lagi dan pilih pengingat 15 menit. Buka email atau ponsel penguji setelah jadwal cron berikutnya dalam jendela pengiriman. Ulangi dengan kedua kanal dan cek bahwa satu agenda tidak memicu pesan ganda untuk penerima serta kanal yang sama.
- SQL berikut menampilkan status tanpa mengungkap alamat email atau nomor telepon.

  ```sql
  select agenda_id, starts_at, channel, claimed_at, outcome, finished_at
  from journeyfx_private.agenda_reminder_deliveries
  order by claimed_at desc limit 30;
  ```

- `accepted` berarti API menerima permintaan, sedangkan penerimaan di inbox atau ponsel perlu dicek terpisah. `rejected` berarti provider menolak permintaan. `unknown` atau baris tanpa `finished_at` perlu diperiksa melalui log Worker dan riwayat provider. Scheduler menghindari pengiriman ulang otomatis setelah percobaan agar gangguan jaringan tidak menghasilkan pesan ganda.
- Worker mengambil maksimal 10 pesan per eksekusi dan hanya mengambil agenda yang belum dimulai. Sebelum memperluas pemakaian, uji volume agenda serentak sesuai kebutuhan tim.

TOP SPIN ARENA — WEBSITE CUSTOMER + DASHBOARD ADMIN

ISI PAKET
- index.html       : halaman booking customer (mobile friendly)
- admin.html       : dashboard admin (login Supabase Auth)
- customer.js      : pilih tanggal/meja/jam, buat booking, upload bukti, cek status
- admin.js         : verifikasi bukti, setujui/tolak/batalkan booking, aktif/nonaktif meja
- styles.css       : tampilan dark green premium
- config.js        : URL + publishable key Supabase sudah diisi
- supabase_patch.sql : tambahan workflow upload bukti dan fungsi admin

PENTING SEBELUM WEBSITE DIPAKAI
1. Di Supabase > SQL Editor, jalankan seluruh isi supabase_patch.sql.
2. Buat akun admin di Authentication > Users (Add user).
3. Beri role pada akun admin melalui jalur tepercaya. Cara yang disarankan:
   - Supabase Dashboard > Authentication > Users > pilih user.
   - Ubah app_metadata agar memuat {"role":"topspin_admin"} melalui fitur admin metadata yang tersedia.
   - Jangan gunakan user_metadata untuk role admin. Jangan pernah menaruh service_role key di browser.
   Jika dashboard tidak menyediakan pengeditan app_metadata, gunakan Supabase Management API/CLI dari lingkungan server tepercaya, bukan frontend.
4. Upload gambar QRIS ke hosting publik yang Anda kontrol atau bucket public khusus QRIS.
   Isi URL gambar tersebut ke QRIS_IMAGE_URL di config.js.
   Gambar QRIS yang pernah dikirim tidak ikut otomatis dimasukkan ke paket karena file sumber tidak tersedia di workspace saat pembuatan.
5. Opsional: isi WHATSAPP_ADMIN di config.js untuk tombol kontak pada pengembangan berikutnya.
6. Upload seluruh file website ke static hosting (Netlify, Vercel, Cloudflare Pages, atau hosting domain Anda).
   index.html harus berada di root folder.
7. Uji dengan booking percobaan dan lakukan pembatalan dari admin untuk memastikan slot kembali tersedia.

ALUR
- Customer memilih tanggal, salah satu meja aktif, dan beberapa slot berurutan.
- Slot ditampilkan sebagai rentang 06.00 - 07.00 sampai 23.00 - 00.00.
- Harga Rp50.000 per jam (mengikuti fungsi SQL bootstrap yang sudah dijalankan).
- RPC create_mahjong_booking membuat booking dan mengunci slot secara atomik.
- Customer scan QRIS statis, upload bukti. Status menjadi awaiting_verification.
- Admin melihat bukti, lalu menyetujui (confirmed) atau menolak (slot dilepas).
- Customer dapat cek status memakai kode booking + nomor WhatsApp.

BATASAN / CATATAN KEAMANAN
- QRIS statis tidak bisa mengonfirmasi transaksi otomatis. Admin wajib cek bukti dan mutasi pembayaran.
- Booking menahan slot sejak dibuat; bootstrap SQL tidak punya expiry otomatis. Admin harus membatalkan booking yang tidak dibayar agar slot terbuka.
- Belum ada notifikasi WhatsApp otomatis.
- Jangan menaruh sb_secret, service_role, atau password database di file frontend.
- Sebelum go-live, aktifkan CAPTCHA/rate limiting pada endpoint booking dan pertimbangkan expiry hold (mis. 10–15 menit) untuk booking yang tidak dibayar.

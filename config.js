// Konfigurasi publik frontend. Aman untuk browser: hanya Project URL + publishable key.
// Jangan pernah memasukkan sb_secret / service_role / password database di file ini.
window.TOPSPIN_CONFIG = {
  SUPABASE_URL: "https://sdjjelsvwmbttsjumyvz.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_lQckdSZyYRUxNjjk5sZsHw_M2deQ8-e",
  PRICE_PER_HOUR: 50000,
  OPEN_HOUR: 6,
  CLOSE_HOUR: 24,
  WHATSAPP_ADMIN: "", // isi nomor WA admin format 62xxxxxxxxxxx, tanpa tanda +
  QRIS_IMAGE_URL: "" // isi URL gambar QRIS setelah diunggah ke Supabase Storage/public hosting
};

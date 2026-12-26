(() => {
const cfg=window.TOPSPIN_CONFIG, $=id=>document.getElementById(id);
const client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0);
const pad=n=>String(n).padStart(2,'0');
const hourLabel=h=>`${pad(h)}.00 - ${pad((h+1)%24)}.00`;
const todayLocal=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
let tables=[], selectedTable=null, booked=[], selectedHours=[], currentBooking=null;
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function dateText(s){if(!s)return 'Belum dipilih';return new Date(s+'T12:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'})}
function sortedHours(){return [...selectedHours].sort((a,b)=>a-b)}
function consecutive(){const a=sortedHours();return a.length>0&&a.every((v,i)=>i===0||v===a[i-1]+1)}
function updateSummary(){
 const date=$('booking-date').value; const hours=sortedHours(); const total=hours.length*cfg.PRICE_PER_HOUR;
 $('duration-label').textContent=`${hours.length} jam`; $('total-label').textContent=rupiah(total);
 $('sum-date').textContent=dateText(date); $('sum-table').textContent=tables.find(t=>t.id===selectedTable)?.table_name||'Belum dipilih';
 $('sum-time').textContent=hours.length?`${pad(hours[0])}.00 – ${pad(hours[hours.length-1]+1===24?0:hours[hours.length-1]+1)}.00`:'Belum dipilih';
 $('sum-total').textContent=rupiah(total);
 $('book-button').disabled=!(date&&selectedTable&&hours.length&&consecutive());
}
function renderTables(){
 $('table-list').innerHTML=tables.map(t=>`<button type="button" class="table-option ${t.id===selectedTable?'active':''}" data-id="${t.id}"><span><b>${t.table_name}</b><small>Meja Mahjong</small></span><span class="check">${t.id===selectedTable?'✓':'+'}</span></button>`).join('')||'<div class="empty-state">Belum ada meja aktif.</div>';
 document.querySelectorAll('.table-option').forEach(b=>b.addEventListener('click',()=>{selectedTable=b.dataset.id;selectedHours=[];renderTables();loadAvailability()}));
}
async function loadTables(){const {data,error}=await client.from('mahjong_tables').select('id,table_name,table_number').eq('is_active',true).order('table_number');if(error){toast('Gagal memuat meja. Periksa konfigurasi Supabase.');return}tables=data||[];if(!selectedTable&&tables.length)selectedTable=tables[0].id;renderTables();loadAvailability()}
async function loadAvailability(){
 const date=$('booking-date').value;if(!date||!selectedTable)return;
 $('slot-grid').innerHTML='<div class="empty-state">Memuat jadwal...</div>';
 const {data,error}=await client.rpc('get_mahjong_booked_slots',{p_booking_date:date});
 if(error){$('slot-grid').innerHTML='<div class="empty-state">Jadwal belum dapat dimuat. Pastikan SQL setup sudah dijalankan.</div>';return}
 booked=(data||[]).filter(x=>x.table_id===selectedTable).map(x=>Number(x.slot_hour));
 const now=new Date(), today=todayLocal(), currentHour=now.getHours();
 $('slot-grid').innerHTML=Array.from({length:18},(_,i)=>i+6).map(h=>{
  const disabled=booked.includes(h)||(date===today&&h<=currentHour);
  const active=selectedHours.includes(h);
  return `<button type="button" class="slot ${active?'selected':''}" data-hour="${h}" ${disabled?'disabled':''}>${hourLabel(h)}</button>`;
 }).join('');
 document.querySelectorAll('.slot:not(:disabled)').forEach(b=>b.addEventListener('click',()=>{
   const h=Number(b.dataset.hour);
   if(selectedHours.includes(h))selectedHours=selectedHours.filter(x=>x!==h);
   else selectedHours=[...selectedHours,h];
   selectedHours.sort((a,b)=>a-b);
   // Selection must be contiguous; retain the clicked hour only if it connects to the current run.
   if(!consecutive()){selectedHours=selectedHours.filter(x=>x!==h);toast('Pilih jam yang berurutan.');}
   renderSlots();updateSummary();
 }));
 updateSummary();
}
function renderSlots(){
 document.querySelectorAll('.slot').forEach(b=>{const h=Number(b.dataset.hour);b.classList.toggle('selected',selectedHours.includes(h));});
}
$('booking-date').min=todayLocal();$('booking-date').value=todayLocal();
$('booking-date').addEventListener('change',()=>{selectedHours=[];updateSummary();loadAvailability()});
$('booking-form').addEventListener('submit',async e=>{
 e.preventDefault();const hours=sortedHours();if(!consecutive()||!hours.length)return;
 const btn=$('book-button');btn.disabled=true;btn.textContent='MEMPROSES...';
 const args={p_customer_name:$('customer-name').value.trim(),p_customer_phone:$('customer-phone').value.trim(),p_player_count:$('player-count').value,p_booking_date:$('booking-date').value,p_start_hour:hours[0],p_duration_hours:hours.length,p_table_id:selectedTable};
 const {data,error}=await client.rpc('create_mahjong_booking',args);
 btn.innerHTML='LANJUTKAN BOOKING <span>→</span>';
 if(error){toast(error.message||'Booking gagal.');updateSummary();loadAvailability();return}
 currentBooking=data?.[0]||data;
 if(!currentBooking?.booking_id){toast('Booking dibuat tetapi respons tidak lengkap.');return}
 $('payment-code').textContent=currentBooking.booking_code;$('payment-total').textContent=rupiah(currentBooking.total_amount);
 $('payment-section').classList.remove('hidden');$('payment-section').scrollIntoView({behavior:'smooth'});
 if(cfg.QRIS_IMAGE_URL){$('qris-image').src=cfg.QRIS_IMAGE_URL;$('qris-image').classList.remove('hidden');$('qris-placeholder').classList.add('hidden')}
 toast('Booking berhasil dibuat. Lanjutkan pembayaran.');
 loadAvailability();updateSummary();
});
$('proof-button').addEventListener('click',async()=>{
 if(!currentBooking){toast('Buat booking terlebih dahulu.');return}
 const file=$('proof-file').files[0];if(!file){toast('Pilih file bukti pembayaran.');return}
 if(file.size>5*1024*1024){toast('Ukuran file maksimal 5 MB.');return}
 const allowed=['image/jpeg','image/png','application/pdf'];if(!allowed.includes(file.type)){toast('Format file harus JPG, PNG, atau PDF.');return}
 const btn=$('proof-button');btn.disabled=true;btn.textContent='MENGUNGGAH...';
 const ext=file.name.split('.').pop().toLowerCase(),path=`${currentBooking.booking_id}/${Date.now()}.${ext}`;
 const {error:upErr}=await client.storage.from('mahjong-payment-proofs').upload(path,file,{upsert:false,contentType:file.type});
 if(upErr){$('payment-message').textContent='Upload gagal: '+upErr.message+'. Pastikan SQL patch dan bucket Storage sudah dibuat.';$('payment-message').classList.remove('hidden');btn.disabled=false;btn.textContent='KIRIM BUKTI PEMBAYARAN →';return}
 const {error}=await client.rpc('submit_mahjong_payment',{p_booking_id:currentBooking.booking_id,p_booking_code:currentBooking.booking_code,p_customer_phone:$('customer-phone').value.trim(),p_proof_path:path});
 btn.disabled=false;btn.innerHTML='KIRIM BUKTI PEMBAYARAN <span>→</span>';
 if(error){$('payment-message').textContent='Bukti terunggah, tetapi pengiriman status gagal: '+error.message;$('payment-message').classList.remove('hidden');return}
 $('payment-message').textContent='Bukti pembayaran berhasil dikirim. Admin akan memverifikasi secara manual.';$('payment-message').classList.remove('hidden');toast('Bukti pembayaran terkirim.');
});
$('lookup-button').addEventListener('click',async()=>{
 const code=$('lookup-code').value.trim(),phone=$('lookup-phone').value.trim();if(!code||!phone){toast('Isi kode booking dan nomor WhatsApp.');return}
 const {data,error}=await client.rpc('lookup_mahjong_booking',{p_booking_code:code,p_customer_phone:phone});
 const box=$('lookup-result');box.classList.remove('hidden');
 if(error||!data?.length){box.textContent='Booking tidak ditemukan. Periksa kembali kode booking dan nomor WhatsApp.';return}
 const b=data[0];box.innerHTML=`<b>${b.booking_code}</b> · ${b.table_name}<br>${dateText(b.booking_date)} · ${pad(b.start_hour)}.00 – ${pad((b.start_hour+b.duration_hours)%24)}.00 WIB<br>Total ${rupiah(b.total_amount)} · Status: <b>${statusLabel(b.status)}</b>`;
});
function statusLabel(s){return ({pending_payment:'Menunggu pembayaran',awaiting_verification:'Menunggu verifikasi admin',confirmed:'Terkonfirmasi',rejected:'Ditolak',cancelled:'Dibatalkan'})[s]||s}
loadTables();
})();
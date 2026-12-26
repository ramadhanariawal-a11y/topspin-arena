(() => {
const cfg=window.TOPSPIN_CONFIG,$=id=>document.getElementById(id),client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0),pad=n=>String(n).padStart(2,'0');
let bookings=[];
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function statusLabel(s){return ({pending_payment:'Menunggu bayar',awaiting_verification:'Perlu verifikasi',confirmed:'Terkonfirmasi',rejected:'Ditolak',cancelled:'Dibatalkan'})[s]||s}
function dateText(s){return new Date(s+'T12:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'})}
async function sessionCheck(){const {data}=await client.auth.getSession();if(data.session)showDashboard(data.session.user);else{$('login-panel').classList.remove('hidden');$('dashboard').classList.add('hidden')}}
function showDashboard(user){$('login-panel').classList.add('hidden');$('dashboard').classList.remove('hidden');$('admin-identity').textContent=user.email||'Admin TOP SPIN ARENA';loadAll()}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();const {data,error}=await client.auth.signInWithPassword({email:$('admin-email').value,password:$('admin-password').value});if(error){$('login-error').textContent=error.message;$('login-error').classList.remove('hidden');return}const role=data.user.app_metadata?.role;if(role!=='topspin_admin'){await client.auth.signOut();$('login-error').textContent='Akun ini belum memiliki role topspin_admin. Atur app_metadata melalui Supabase Dashboard.';$('login-error').classList.remove('hidden');return}showDashboard(data.user)});
$('logout-button').addEventListener('click',async()=>{await client.auth.signOut();sessionCheck()});
$('refresh-button').addEventListener('click',loadAll);$('status-filter').addEventListener('change',renderBookings);
async function loadAll(){
 const [{data:bs,error:bErr},{data:ps,error:pErr},{data:ts,error:tErr}]=await Promise.all([
  client.from('bookings').select('id,booking_code,customer_name,customer_phone,player_count,booking_date,start_hour,duration_hours,table_id,total_amount,status,created_at').order('created_at',{ascending:false}),
  client.from('payments').select('booking_id,proof_path,status,admin_note'),
  client.from('mahjong_tables').select('id,table_name,table_number,is_active').order('table_number')
 ]);
 if(bErr||pErr||tErr){toast('Tidak dapat memuat data. Pastikan role admin dan policy RLS benar.');return}
 const paymentMap=new Map((ps||[]).map(p=>[p.booking_id,p])),tableMap=new Map((ts||[]).map(t=>[t.id,t]));
 bookings=(bs||[]).map(b=>({...b,payment:paymentMap.get(b.id),table:tableMap.get(b.table_id)}));
 const need=bookings.filter(b=>b.status==='awaiting_verification').length,confirmed=bookings.filter(b=>b.status==='confirmed').length;
 $('stat-total').textContent=bookings.length;$('stat-pending').textContent=need;$('stat-confirmed').textContent=confirmed;
 $('stat-revenue').textContent=rupiah(bookings.filter(b=>b.status==='confirmed').reduce((s,b)=>s+b.total_amount,0));
 renderBookings();renderTables(ts||[]);
}
function renderBookings(){
 const filter=$('status-filter').value,rows=bookings.filter(b=>filter==='all'||b.status===filter);
 $('booking-rows').innerHTML=rows.length?rows.map(b=>{
  const p=b.payment,proof=p?.proof_path?`<button class="mini-btn" data-proof="${encodeURIComponent(p.proof_path)}">BUKTI</button>`:'';
  const actions=b.status==='awaiting_verification'?`${proof}<button class="mini-btn approve" data-action="approve" data-id="${b.id}">SETUJUI</button><button class="mini-btn danger" data-action="reject" data-id="${b.id}">TOLAK</button>`:b.status==='pending_payment'?`<button class="mini-btn danger" data-action="cancel" data-id="${b.id}">BATALKAN</button>`:'—';
  return `<tr><td><strong>${b.booking_code}</strong><small>${new Date(b.created_at).toLocaleString('id-ID')}</small></td><td><strong>${escapeHtml(b.customer_name)}</strong><small>${escapeHtml(b.customer_phone)} · ${b.player_count}</small></td><td>${dateText(b.booking_date)}<small>${pad(b.start_hour)}.00 – ${pad((b.start_hour+b.duration_hours)%24)}.00</small></td><td>${b.table?.table_name||'—'}</td><td>${rupiah(b.total_amount)}</td><td><span class="tag ${b.status}">${statusLabel(b.status)}</span></td><td><div class="row-actions">${actions}</div></td></tr>`;
 }).join(''):'<tr><td colspan="7" class="empty-state">Belum ada booking untuk filter ini.</td></tr>';
 document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>updateBooking(b.dataset.id,b.dataset.action)));
 document.querySelectorAll('[data-proof]').forEach(b=>b.addEventListener('click',()=>openProof(decodeURIComponent(b.dataset.proof))));
}
function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function openProof(path){const {data,error}=await client.storage.from('mahjong-payment-proofs').createSignedUrl(path,300);if(error){toast('Tidak dapat membuka bukti: '+error.message);return}window.open(data.signedUrl,'_blank','noopener')}
async function updateBooking(id,action){
 const b=bookings.find(x=>x.id===id);if(!b)return;
 if(action==='approve'){
  const {error}=await client.rpc('admin_review_mahjong_payment',{p_booking_id:id,p_decision:'approved',p_admin_note:'Pembayaran diverifikasi.'});
  if(error){toast(error.message);return}
 }else{
  const decision=action==='reject'?'rejected':'cancelled';
  const note=prompt(action==='reject'?'Alasan penolakan (opsional):':'Alasan pembatalan (opsional):','')||'';
  const {error}=await client.rpc('admin_release_mahjong_booking',{p_booking_id:id,p_new_status:decision,p_admin_note:note});
  if(error){toast(error.message);return}
 }
 toast('Status booking diperbarui.');loadAll();
}
function renderTables(ts){$('table-management-list').innerHTML=ts.map(t=>`<div class="manage-row"><div><b>${t.table_name}</b><small>Nomor meja ${t.table_number}</small></div><button class="mini-btn" data-table="${t.id}" data-active="${t.is_active}">${t.is_active?'NONAKTIFKAN':'AKTIFKAN'}</button></div>`).join('');document.querySelectorAll('[data-table]').forEach(b=>b.addEventListener('click',async()=>{const active=b.dataset.active==='true';const {error}=await client.from('mahjong_tables').update({is_active:!active}).eq('id',b.dataset.table);if(error){toast(error.message);return}loadAll()}))}
sessionCheck();
})();
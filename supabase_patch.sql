-- TOP SPIN ARENA: patch workflow customer + admin.
-- Jalankan SEKALI di Supabase SQL Editor setelah bootstrap database sebelumnya.
-- QRIS statis tetap diverifikasi manual; tidak ada auto-confirm pembayaran.

-- Bucket bukti pembayaran privat (maksimum 5 MB per file).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mahjong-payment-proofs','mahjong-payment-proofs',false,5242880,
        array['image/jpeg','image/png','application/pdf'])
on conflict (id) do update set public=false, file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','application/pdf'];

-- Customer boleh upload bukti hanya ke folder booking ID yang valid dan masih menunggu pembayaran.
-- Helper SECURITY DEFINER diperlukan karena customer tidak memiliki SELECT langsung
-- pada tabel bookings (data customer tetap privat).
create or replace function public.can_upload_mahjong_proof(p_booking_id text)
returns boolean language sql stable security definer set search_path=''
as $$
  select case
    when coalesce(p_booking_id,'') !~* '^[0-9a-f-]{36}$' then false
    else exists (
      select 1 from public.bookings b
      where b.id::text = p_booking_id and b.status = 'pending_payment'
    )
  end;
$$;
revoke all on function public.can_upload_mahjong_proof(text) from public;
grant execute on function public.can_upload_mahjong_proof(text) to anon,authenticated;

drop policy if exists "customer uploads own booking proof" on storage.objects;
create policy "customer uploads own booking proof"
on storage.objects for insert to anon, authenticated
with check (
  bucket_id = 'mahjong-payment-proofs'
  and public.can_upload_mahjong_proof((storage.foldername(name))[1])
);

drop policy if exists "admin reads payment proof files" on storage.objects;
create policy "admin reads payment proof files"
on storage.objects for select to authenticated
using (bucket_id='mahjong-payment-proofs' and public.is_topspin_admin());

-- Customer submits proof using booking code + WhatsApp verification.
create or replace function public.submit_mahjong_payment(
  p_booking_id uuid, p_booking_code text, p_customer_phone text, p_proof_path text
) returns void
language plpgsql security definer set search_path=''
as $$
declare v_booking public.bookings%rowtype;
begin
  select * into v_booking from public.bookings
  where id=p_booking_id and booking_code=upper(trim(p_booking_code))
    and regexp_replace(customer_phone,'[^0-9]','','g')=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
  for update;
  if not found then raise exception 'Booking tidak ditemukan atau data verifikasi tidak cocok'; end if;
  if v_booking.status <> 'pending_payment' then raise exception 'Booking tidak dalam status menunggu pembayaran'; end if;
  if split_part(p_proof_path,'/',1) <> p_booking_id::text then raise exception 'Lokasi bukti tidak valid'; end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='mahjong-payment-proofs' and o.name=p_proof_path) then
    raise exception 'File bukti pembayaran tidak ditemukan';
  end if;
  insert into public.payments(booking_id,method,amount,proof_path,status)
  values(p_booking_id,'QRIS_STATIC',v_booking.total_amount,p_proof_path,'submitted')
  on conflict(booking_id) do update set proof_path=excluded.proof_path,status='submitted',admin_note=null,created_at=now();
  update public.bookings set status='awaiting_verification',updated_at=now() where id=p_booking_id;
end; $$;

-- Public status lookup only returns non-sensitive booking summary when code + phone match.
create or replace function public.lookup_mahjong_booking(p_booking_code text,p_customer_phone text)
returns table(booking_code text,booking_date date,start_hour smallint,duration_hours smallint,total_amount integer,status text,table_name text)
language sql stable security definer set search_path=''
as $$
 select b.booking_code,b.booking_date,b.start_hour,b.duration_hours,b.total_amount,b.status,t.table_name
 from public.bookings b join public.mahjong_tables t on t.id=b.table_id
 where b.booking_code=upper(trim(p_booking_code))
 and regexp_replace(b.customer_phone,'[^0-9]','','g')=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
 limit 1;
$$;

-- Admin approval: confirm payment and booking.
create or replace function public.admin_review_mahjong_payment(p_booking_id uuid,p_decision text,p_admin_note text default null)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.is_topspin_admin() then raise exception 'Akses admin diperlukan'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Keputusan tidak valid'; end if;
 update public.payments set status=p_decision,admin_note=p_admin_note,verified_at=now() where booking_id=p_booking_id;
 if not found then raise exception 'Data pembayaran tidak ditemukan'; end if;
 if p_decision='approved' then
   update public.bookings set status='confirmed',updated_at=now() where id=p_booking_id;
 else
   update public.bookings set status='rejected',updated_at=now() where id=p_booking_id;
   delete from public.booking_slots where booking_id=p_booking_id;
 end if;
end; $$;

-- Admin cancellation/rejection for bookings with no submitted proof.
create or replace function public.admin_release_mahjong_booking(p_booking_id uuid,p_new_status text,p_admin_note text default null)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if not public.is_topspin_admin() then raise exception 'Akses admin diperlukan'; end if;
 if p_new_status not in ('rejected','cancelled') then raise exception 'Status tidak valid'; end if;
 update public.bookings set status=p_new_status,updated_at=now() where id=p_booking_id
 and status in ('pending_payment','awaiting_verification');
 if not found then raise exception 'Booking tidak dapat dibatalkan pada status ini'; end if;
 update public.payments set status='rejected',admin_note=p_admin_note,verified_at=now() where booking_id=p_booking_id;
 delete from public.booking_slots where booking_id=p_booking_id;
end; $$;

revoke all on function public.submit_mahjong_payment(uuid,text,text,text) from public;
grant execute on function public.submit_mahjong_payment(uuid,text,text,text) to anon,authenticated;
revoke all on function public.lookup_mahjong_booking(text,text) from public;
grant execute on function public.lookup_mahjong_booking(text,text) to anon,authenticated;
revoke all on function public.admin_review_mahjong_payment(uuid,text,text) from public;
grant execute on function public.admin_review_mahjong_payment(uuid,text,text) to authenticated;
revoke all on function public.admin_release_mahjong_booking(uuid,text,text) from public;
grant execute on function public.admin_release_mahjong_booking(uuid,text,text) to authenticated;

-- IMPORTANT: the existing get_mahjong_booked_slots function is retained.
-- For rejected/cancelled bookings, slot rows are removed by the admin RPC above.

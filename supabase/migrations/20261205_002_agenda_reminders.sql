begin;

alter table public.agendas
  add column reminder_minutes smallint,
  add constraint agendas_reminder_requires_pic check (
    reminder_minutes is null or (reminder_minutes in (15, 30, 60) and pic_id is not null)
  );

-- Admin-managed preferences. Email uses the confirmed Supabase Auth address.
create table journeyfx_private.agenda_reminder_contacts (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  gmail_enabled boolean not null default false,
  whatsapp_e164 text check (whatsapp_e164 ~ '^\+[1-9][0-9]{7,14}$')
);

create table journeyfx_private.agenda_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  agenda_id text not null references public.agendas(id) on delete cascade,
  starts_at timestamptz not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('gmail', 'whatsapp')),
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text check (outcome in ('accepted', 'rejected', 'unknown')),
  unique (agenda_id, starts_at, profile_id, channel)
);

alter table journeyfx_private.agenda_reminder_contacts enable row level security;
alter table journeyfx_private.agenda_reminder_deliveries enable row level security;
revoke all on journeyfx_private.agenda_reminder_contacts,
  journeyfx_private.agenda_reminder_deliveries from public, anon, authenticated;

create function public.claim_agenda_reminders(p_channels text[])
returns table (
  id uuid, channel text, recipient text, title text, agenda_date date,
  agenda_time time without time zone, location text
)
language sql security definer set search_path = ''
as $$
  with candidates as materialized (
    select a.id as agenda_id, schedule.starts_at, p.id as profile_id, contact.channel,
      contact.recipient, a.title, a.date as agenda_date, a.time as agenda_time, a.location
    from public.agendas a
    join public.team_members m on m.id = a.pic_id and m.is_active
    join public.profiles p on p.id = m.user_id and p.is_active
    join auth.users u on u.id = p.id
    join journeyfx_private.agenda_reminder_contacts preferences on preferences.profile_id = p.id
    cross join lateral (
      select (a.date + a.time) at time zone 'Asia/Jakarta' as starts_at
    ) schedule
    cross join lateral (
      values ('gmail', case when preferences.gmail_enabled and u.email_confirmed_at is not null then u.email end),
        ('whatsapp', preferences.whatsapp_e164)
    ) contact(channel, recipient)
    where a.reminder_minutes is not null
      and a.date between (now() at time zone 'Asia/Jakarta')::date
        and ((now() at time zone 'Asia/Jakarta')::date + 1)
      and schedule.starts_at > now()
      and schedule.starts_at - make_interval(mins => a.reminder_minutes) <= now()
      and contact.recipient is not null and contact.channel = any(p_channels)
      and not exists (
        select 1 from journeyfx_private.agenda_reminder_deliveries d
        where (d.agenda_id, d.starts_at, d.profile_id, d.channel) =
          (a.id, schedule.starts_at, p.id, contact.channel)
      )
    order by schedule.starts_at, a.id, contact.channel
    limit 10
  ), claimed as (
    insert into journeyfx_private.agenda_reminder_deliveries (agenda_id, starts_at, profile_id, channel)
    select agenda_id, starts_at, profile_id, channel from candidates
    on conflict (agenda_id, starts_at, profile_id, channel) do nothing
    returning id, agenda_id, starts_at, profile_id, channel
  )
  select d.id, d.channel, c.recipient, c.title, c.agenda_date, c.agenda_time, c.location
  from claimed d join candidates c using (agenda_id, starts_at, profile_id, channel);
$$;

create function public.finish_agenda_reminder(p_id uuid, p_outcome text)
returns boolean language sql security definer set search_path = ''
as $$
  update journeyfx_private.agenda_reminder_deliveries
  set outcome = p_outcome, finished_at = now()
  where id = p_id and finished_at is null
  returning true;
$$;

revoke all on function public.claim_agenda_reminders(text[]),
  public.finish_agenda_reminder(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_agenda_reminders(text[]),
  public.finish_agenda_reminder(uuid, text) to service_role;

commit;

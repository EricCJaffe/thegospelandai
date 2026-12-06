-- Support tickets: the board for the Support Center (support.html -> /api/support).
-- R-234 (2026-12-01): every app files into its own board, and FSA OS reads it
-- (ticket-sweep mirrors open rows into project_tickets; fsa-ticket writes status
-- and notes back). Shape follows the BusinessOS support_tickets board, so the
-- same status and priority words work in both tools.
--
-- Applied 2026-12-05 to Supabase qlxpasbmzltfnyjxemnm via MCP apply_migration; ledger version 20261205215342.
-- Safe to re-run.

create table if not exists public.support_tickets (
  id                 uuid primary key default gen_random_uuid(),
  ticket_number      bigint generated always as identity unique,
  subject            text not null check (char_length(subject) between 1 and 200),
  description        text not null check (char_length(description) between 10 and 5000),
  category           text not null default 'other'
                     check (category in ('companion','resources','book','email','other')),
  priority           text not null default 'normal'
                     check (priority in ('low','normal','high','urgent')),
  status             text not null default 'new'
                     check (status in ('new','triage','in_progress','waiting_on_requester','resolved','closed')),
  created_by_email   text check (created_by_email is null or char_length(created_by_email) <= 254),
  page_url           text check (page_url is null or char_length(page_url) <= 500),
  source             text not null default 'support_page',
  admin_notes        text,
  remediation_status text not null default 'none'
                     check (remediation_status in ('none','approved','generating','pr_created','merged','failed')),
  remediation_pr_url text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  closed_at          timestamptz
);

create index if not exists support_tickets_open_idx
  on public.support_tickets (created_at desc)
  where status not in ('resolved','closed');

-- updated_at on every change; closed_at stamped when a ticket reaches
-- resolved/closed and cleared when it is reopened.
create or replace function public.support_tickets_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status in ('resolved','closed') then
    new.closed_at := coalesce(new.closed_at, now());
  else
    new.closed_at := null;
  end if;
  return new;
end $$;

drop trigger if exists support_tickets_touch on public.support_tickets;
create trigger support_tickets_touch
  before update on public.support_tickets
  for each row execute function public.support_tickets_touch();

-- Same rule as every other table here: RLS on, no policies. Only api/ (the
-- service-role key) reads or writes it, so a leaked anon key reaches nothing.
alter table public.support_tickets enable row level security;
revoke all on public.support_tickets from anon, authenticated;

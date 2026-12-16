set lock_timeout = '5s';

alter table public.projects add column if not exists is_archived boolean;
comment on column public.projects.is_archived is 'Owner-managed catalogue visibility for new orders; NULL retains legacy defaults.';

-- A missing archive value from an older client never undoes an explicit choice.
create function public.ledger_preserve_project_archive()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.is_archived := coalesce(new.is_archived, old.is_archived);
  return new;
end;
$$;
revoke execute on function public.ledger_preserve_project_archive() from public, anon, authenticated;
create trigger ledger_00_preserve_project_archive before update on public.projects
for each row execute function public.ledger_preserve_project_archive();

reset lock_timeout;

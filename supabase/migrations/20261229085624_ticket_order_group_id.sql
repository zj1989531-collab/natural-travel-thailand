alter table public.tickets
  add column if not exists order_group_id uuid;

create index if not exists tickets_user_order_group_idx
  on public.tickets (user_id, order_group_id)
  where order_group_id is not null;

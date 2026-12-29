create or replace function public.change_cruise_order(g uuid, lines jsonb, remove_order boolean)
returns setof public.tickets language plpgsql security invoker set search_path='' as $$
declare n int; changed int;
begin
 perform 1 from public.tickets where user_id=auth.uid() and order_group_id=g order by id for update;
 get diagnostics n = row_count;
 if n not between 1 and 2 or jsonb_array_length(lines) is distinct from n or remove_order is null then raise exception '订单已变化，请同步'; end if;
 return query
 update public.tickets t set
 guest_name=case when remove_order then t.guest_name else lines->0->>'guestName' end,
 issue_date=case when remove_order then t.issue_date else (lines->0->>'issueDate')::date end,
 issue_time=case when remove_order then t.issue_time else (lines->0->>'issueTime')::time end,
 note=case when remove_order then t.note else lines->0->>'note' end,
 person_count=case when remove_order then t.person_count else (x->>'personCount')::integer end,
 agent_price_thb=case when remove_order then t.agent_price_thb else (x->>'agentPriceThb')::numeric end,
 cost_thb=case when remove_order then t.cost_thb else (x->>'costThb')::numeric end,
 deleted_at=case when remove_order then now() else null end,
 updated_at=greatest(clock_timestamp(),t.updated_at+interval '1 millisecond')
 from jsonb_array_elements(lines) x
 where t.user_id=auth.uid() and t.order_group_id=g and t.deleted_at is null
 and t.project_name='2027黑珍珠跨年游船' and t.amount_basis='per_person'
 and t.id=(x->>'id')::uuid and t.updated_at=(x->>'updatedAt')::timestamptz
 and (remove_order or (x->>'personCount')::int>0)
 returning t.*;
 get diagnostics changed = row_count;
 if changed<>n then raise exception '订单已变化，请同步后重试'; end if;
end $$;
revoke all on function public.change_cruise_order(uuid,jsonb,boolean) from public,anon;
grant execute on function public.change_cruise_order(uuid,jsonb,boolean) to authenticated;
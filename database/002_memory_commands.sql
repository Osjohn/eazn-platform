-- Resolve explicit commands before the existing pending-turn notification.
create or replace function eazn_worker.memory_command() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  u uuid := auth.uid();
  msg text := btrim(new.prompt);
  k text;
  v text;
  matches text[];
  old_keys text[];
  labels text[];
  removing boolean := false;
  bundled boolean;
begin
  if u is null or new.user_id is distinct from u or new.reply is not null then return new; end if;
  if msg ~* '^(what do you remember about me|show my (saved )?(memories|preferences))[?.!]?$' then
    select string_agg(fact_key || ' — ' || fact_value, E'\n' order by created_at desc)
      into v from public.memories where user_id=u;
    new.reply := coalesce(v,'You have no saved preferences.');
  elsif msg ~* '^forget my [^?!]+[.!]?$' then
    removing := true;
    k := btrim(regexp_replace(msg,'^forget my |[.!]$','','gi'));
  elsif msg ~* '^(remember (that )?i am (a |an )?|remember (that )?my profession is )' then
    k := 'Profession';
    v := regexp_replace(msg,'^remember (that )?(i am (an? )?|my profession is )','','i');
  elsif msg ~* '^(remember (that )?)?i (now )?prefer ' and
        msg ~* '^(remember |i now prefer )' then
    k := 'Communication Style';
    v := regexp_replace(msg,'^(remember (that )?)?i (now )?prefer ','','i');
  elsif msg ~* '^(remember|update) (my )?[^:]+:' then
    matches := regexp_match(msg,'^(remember|update) (my )?([^:]+):(.*)$','i');
    k := btrim(matches[3]); v := matches[4];
  elsif msg ~* '^remember (that |this )' then
    new.reply := 'Please use Remember label: value. For example, Remember timezone: Africa/Lagos.';
  else
    return new;
  end if;
  if new.reply is null then
    v := btrim(v);
    if length(k) not between 1 and 60 or (not removing and coalesce(length(v),0) not between 1 and 400)
       or msg ~ '[[:cntrl:]]' then
      new.reply := 'Use one label of 1–60 characters and a value of 1–400 characters.';
    else
      labels := array[lower(k)];
      if lower(k) in ('profession','professional','job') then
        labels := array['profession','professional','job']; k := 'Profession';
      elsif lower(k) in ('style','communication style','writing style') then
        labels := array['style','communication style','writing style']; k := 'Communication Style';
      end if;
      select array_agg(fact_key) into old_keys from public.memories
        where user_id=u and lower(fact_key)=any(labels);
      select exists(select from public.memories where user_id=u and
        lower(fact_key)='professional background and communication style') into bundled;
      if cardinality(old_keys)>1 or (bundled and k in ('Profession','Communication Style')) then
        new.reply := 'Your saved entries overlap. Edit or split them in the Memory panel first. Nothing changed.';
      elsif removing then
        delete from public.memories where user_id=u and fact_key=old_keys[1];
        new.reply := case when found then 'Removed '||old_keys[1]||' from saved memory. Earlier chats remain.'
          else 'No matching preference. Try Show my memories.' end;
      else
        k := coalesce(old_keys[1],k);
        insert into public.memories(user_id,fact_key,fact_value,created_at) values(u,k,v,clock_timestamp())
        on conflict(user_id,fact_key) do update set fact_value=excluded.fact_value,created_at=excluded.created_at;
        new.reply := 'Saved '||k||' — '||v;
      end if;
    end if;
  end if;
  new.completed_at := clock_timestamp();
  return new;
end $$;
revoke all on function eazn_worker.memory_command() from public,anon,authenticated;
create trigger eazn_memory_command before insert on public.eazn_turns
for each row execute function eazn_worker.memory_command();

-- Add one optional cloud file link per Work Queue task; ownership policies unchanged.
alter table public.eazn_tasks
  add column file_url text,
  add constraint eazn_task_file_url_check check (
    file_url is null or (
      length(file_url) between 12 and 2048
      and file_url ~ '^[!-~]+$'
      and position(chr(92) in file_url) = 0
      and file_url ~* '^https://(drive[.]google[.]com|docs[.]google[.]com|1drv[.]ms|onedrive[.]live[.]com|[a-z0-9-]+[.]sharepoint[.]com)(/|[?])'
    )
  );
grant insert (file_url), update (file_url) on public.eazn_tasks to authenticated;
create index eazn_tasks_owner_files on public.eazn_tasks (user_id,created_at desc,id) where file_url is not null;

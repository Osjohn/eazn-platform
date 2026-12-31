begin;
alter table public.eazn_tasks add column mail_bookmark text;
alter table public.eazn_tasks drop constraint eazn_tasks_source_type_check;
alter table public.eazn_tasks add constraint eazn_tasks_source_type_check check(source_type in ('manual','gmail','outlook','chat'));
alter table public.eazn_tasks drop constraint eazn_task_source;
alter table public.eazn_tasks add constraint eazn_task_source check(
 (source_type='manual' and source_ref is null and mail_bookmark is null)
 or (source_type='chat' and source_ref ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' and source_ref is not null and mail_bookmark is null)
 or (source_type='gmail' and source_ref is not null and source_ref ~ '^[A-Za-z0-9_-]{1,128}$')
 or (source_type='outlook' and source_ref is not null and source_ref ~ '^[A-Za-z0-9_+=/-]{1,1024}$' and mail_bookmark is not null)
);
alter table public.eazn_tasks add constraint eazn_task_mail_bookmark check(mail_bookmark is null or (source_type in ('gmail','outlook') and length(mail_bookmark) between 28 and 4096 and mail_bookmark ~ '^[A-Za-z0-9+/]+={0,2}$'));
commit;

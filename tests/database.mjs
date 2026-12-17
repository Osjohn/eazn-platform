// Local PostgreSQL only. No Supabase connection, API key or network required.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
try {
  await db.exec(`
    create publication supabase_realtime;
    create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('request.jwt.claim.sub', true)::uuid
    $$;
    grant usage on schema auth to authenticated;
  `);
  for (const path of ['database/001_private_prototype.sql', 'database/002_memory_commands.sql', 'database/003_contextual_memory.sql', 'database/004_profile_responses.sql', 'database/005_reply_signals.sql', 'tests/isolation.sql', 'tests/memory.sql', 'tests/context.sql', 'database/013_conversational_memory_followups.sql', 'tests/isolation.sql', 'tests/memory.sql', 'tests/context.sql', 'tests/context-followups.sql']) {
    await db.exec(readFileSync(path, 'utf8'));
    console.log(path, 'passed');
  }
} finally {
  await db.close();
}

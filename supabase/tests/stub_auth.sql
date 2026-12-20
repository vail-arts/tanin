-- LOCAL TEST ONLY. A minimal stand-in for the parts of Supabase that 0001_init.sql relies on, so the migration
-- can be applied and its row security exercised on a plain PostgreSQL. Never run this against a Supabase project.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
-- Supabase reads the caller from the request's JWT; here the test sets request.jwt.claim.sub directly.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;

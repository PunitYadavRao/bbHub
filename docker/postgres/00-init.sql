CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS citext;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bbhub_migrator') THEN
    CREATE ROLE bbhub_migrator LOGIN PASSWORD 'bbhub-migrator-local';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bbhub_app') THEN
    CREATE ROLE bbhub_app LOGIN PASSWORD 'bbhub-app-local';
  END IF;
END
$$;

GRANT CONNECT ON DATABASE bbhub TO bbhub_migrator, bbhub_app;
GRANT CREATE ON DATABASE bbhub TO bbhub_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO bbhub_migrator;
GRANT USAGE ON SCHEMA public TO bbhub_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bbhub_app;

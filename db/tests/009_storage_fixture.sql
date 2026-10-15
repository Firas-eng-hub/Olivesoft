-- Local metadata fixture only: not a running Supabase Storage server.
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text NOT NULL,public boolean,
 file_size_limit bigint,allowed_mime_types text[]);

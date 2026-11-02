-- Candidate recovery baseline before 006. Requires deployed-schema comparison and peer review.
-- Supabase auth/storage schemas are provider prerequisites, not recreated here.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  source text NOT NULL,
  raw_payload jsonb NOT NULL,
  extracted jsonb NOT NULL,
  relevance_score numeric NOT NULL,
  status text NOT NULL,
  deadline date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id),
  asset_type text NOT NULL,
  asset_ref text NOT NULL,
  document_id text NOT NULL,
  title text NOT NULL,
  evidence jsonb NOT NULL,
  score numeric NOT NULL
);
CREATE TABLE public.prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id),
  org_name text,
  sector text,
  revenue_estimate numeric,
  projects jsonb NOT NULL DEFAULT '[]'::jsonb,
  partners jsonb NOT NULL DEFAULT '[]'::jsonb,
  needs jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  partial boolean NOT NULL DEFAULT false,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  retrieved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.knowledge_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), doc_id text NOT NULL,
 asset_type text NOT NULL CHECK(asset_type IN ('cv','project','stack')),
 title text NOT NULL, content_hash text NOT NULL, version integer NOT NULL,
 state text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(doc_id,version)
);

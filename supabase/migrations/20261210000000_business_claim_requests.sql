-- ============================================================================
-- MIGRATION IDEMPOTENTE : Demandes de revendication, correction & suppression
-- Table : public.business_claim_requests
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.business_claim_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('claim', 'correction', 'removal')),
  requester_name TEXT NOT NULL,
  requester_role TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_claim_requests_business ON public.business_claim_requests(business_id);
CREATE INDEX IF NOT EXISTS idx_claim_requests_status ON public.business_claim_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claim_requests_user ON public.business_claim_requests(user_id);

ALTER TABLE public.business_claim_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture demandes fiches réservée aux admins" ON public.business_claim_requests;
CREATE POLICY "Lecture demandes fiches réservée aux admins"
  ON public.business_claim_requests FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Traitement demandes fiches réservé aux admins" ON public.business_claim_requests;
CREATE POLICY "Traitement demandes fiches réservé aux admins"
  ON public.business_claim_requests FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.business_claim_requests FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.business_claim_requests TO authenticated;
GRANT ALL ON TABLE public.business_claim_requests TO service_role;

-- =====================================================================
-- GABON BUSINESS MAP — MIGRATION IDEMPOTENTE DE SÉCURITÉ RBAC
-- Règle stricte :
--   1. SEUL un Super Administrateur actif (status = 'active' ET
--      (admin_role = 'super_admin' OR role = 'super_admin')) peut
--      attribuer, modifier ou révoquer TOUS les rôles (super_admin,
--      admin, moderator, business_owner, visitor) sur tout profil.
--   2. Aucun simple admin ou modérateur ne peut modifier le moindre rôle
--      (ni sur lui-même, ni sur autrui).
--   3. La protection contre la suppression/rétrogradation/suspension du
--      dernier Super Administrateur actif reste strictement appliquée.
-- =====================================================================

-- 1. Helpers RBAC (sans récursion RLS, search_path strict)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND (role IN ('admin', 'super_admin') OR admin_role = 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon, service_role;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND (admin_role = 'super_admin' OR role = 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, anon, service_role;

-- Helper conservé pour compatibilité : seuls les Super Administrateurs actifs sont habilités à gérer les rôles
CREATE OR REPLACE FUNCTION public.is_admin_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_super_admin();
$$;

REVOKE ALL ON FUNCTION public.is_admin_manager() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_manager() TO authenticated, anon, service_role;

-- Helper strict : vérifie que role, admin_role et status restent inchangés lors d'une auto-mise à jour de profil
CREATE OR REPLACE FUNCTION public.is_own_profile_role_unchanged(
  p_role TEXT,
  p_admin_role TEXT,
  p_status TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IS NOT DISTINCT FROM p_role
      AND admin_role IS NOT DISTINCT FROM p_admin_role
      AND status IS NOT DISTINCT FROM p_status
  );
$$;

REVOKE ALL ON FUNCTION public.is_own_profile_role_unchanged(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_own_profile_role_unchanged(TEXT, TEXT, TEXT) TO authenticated, anon, service_role;

-- 2. Trigger de protection stricte des rôles et du dernier Super Administrateur actif
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw_claims TEXT;
  v_jwt_role TEXT;
  v_is_service_or_bootstrap BOOLEAN;
  v_is_caller_super_admin BOOLEAN;
  v_old_is_super BOOLEAN;
  v_new_is_super BOOLEAN;
  v_new_is_privileged BOOLEAN;
  v_role_or_status_changed BOOLEAN;
  v_remaining_super_admins INTEGER;
  v_lock_key BIGINT := 84466488339912046;
BEGIN
  v_raw_claims := current_setting('request.jwt.claims', true);
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    CASE
      WHEN v_raw_claims IS NOT NULL AND v_raw_claims LIKE '{%'
      THEN v_raw_claims::jsonb->>'role'
      ELSE NULL
    END
  );

  -- Note critique : utiliser session_user (jamais current_user qui vaut toujours postgres dans SECURITY DEFINER)
  v_is_service_or_bootstrap := (
    auth.role() = 'service_role' OR
    v_jwt_role = 'service_role' OR
    session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin') OR
    current_setting('app.bootstrap_in_progress', true) = 'true'
  );
  v_is_caller_super_admin := public.is_super_admin();

  IF TG_OP = 'DELETE' THEN
    IF NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur actif peut supprimer un profil utilisateur.';
    END IF;

    v_old_is_super := (OLD.admin_role = 'super_admin' OR OLD.role = 'super_admin');
    IF v_old_is_super AND OLD.status = 'active' THEN
      PERFORM pg_advisory_xact_lock(v_lock_key);
      SELECT COUNT(*) INTO v_remaining_super_admins
      FROM public.profiles
      WHERE id <> OLD.id
        AND status = 'active'
        AND (admin_role = 'super_admin' OR role = 'super_admin');

      IF v_remaining_super_admins = 0 THEN
        RAISE EXCEPTION 'Opération interdite : impossible de supprimer le dernier Super Administrateur actif de la plateforme.';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_new_is_privileged := (
      NEW.role IN ('admin', 'super_admin', 'moderator') OR
      NEW.admin_role IS NOT NULL
    );
    IF v_new_is_privileged AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur actif peut attribuer un rôle administrateur ou modérateur.';
    END IF;

    IF NEW.role = 'super_admin' THEN
      NEW.role := 'admin';
      NEW.admin_role := 'super_admin';
    ELSIF NEW.role = 'moderator' THEN
      NEW.role := 'admin';
      NEW.admin_role := 'moderator';
    ELSIF NEW.role = 'admin' AND COALESCE(NEW.admin_role, '') NOT IN ('super_admin', 'admin', 'moderator') THEN
      NEW.admin_role := 'admin';
    ELSIF NEW.role <> 'admin' THEN
      NEW.admin_role := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  v_role_or_status_changed := (
    NEW.role IS DISTINCT FROM OLD.role OR
    NEW.admin_role IS DISTINCT FROM OLD.admin_role OR
    NEW.status IS DISTINCT FROM OLD.status
  );

  -- Autoriser la mise à jour des champs non privilégiés (nom, téléphone, favoris, etc.) si role/admin_role/status ne changent pas
  IF NOT v_role_or_status_changed THEN
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  -- Tout changement de role, admin_role ou status est exclusivement réservé à un Super Administrateur actif (ou service_role / bootstrap)
  IF NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
    RAISE EXCEPTION 'Action refusée : seul un Super Administrateur actif peut attribuer, modifier ou révoquer les rôles et statuts des utilisateurs.';
  END IF;

  -- Normalisation canonique pour tous les rôles (super_admin, admin, moderator, business_owner, visitor)
  IF NEW.role = 'super_admin' THEN
    NEW.role := 'admin';
    NEW.admin_role := 'super_admin';
  ELSIF NEW.role = 'moderator' THEN
    NEW.role := 'admin';
    NEW.admin_role := 'moderator';
  ELSIF NEW.role = 'admin' AND COALESCE(NEW.admin_role, '') NOT IN ('super_admin', 'admin', 'moderator') THEN
    NEW.admin_role := 'admin';
  ELSIF NEW.role <> 'admin' THEN
    NEW.admin_role := NULL;
  END IF;

  v_old_is_super := (OLD.admin_role = 'super_admin' OR OLD.role = 'super_admin');
  v_new_is_super := (NEW.admin_role = 'super_admin' OR NEW.role = 'super_admin');

  -- Protection contre la rétrogradation ou suspension du dernier Super Administrateur actif
  IF v_old_is_super AND OLD.status = 'active' AND (NOT v_new_is_super OR NEW.status <> 'active') THEN
    PERFORM pg_advisory_xact_lock(v_lock_key);
    SELECT COUNT(*) INTO v_remaining_super_admins
    FROM public.profiles
    WHERE id <> OLD.id
      AND status = 'active'
      AND (admin_role = 'super_admin' OR role = 'super_admin');

    IF v_remaining_super_admins = 0 THEN
      RAISE EXCEPTION 'Opération interdite : impossible de rétrograder, suspendre ou supprimer le dernier Super Administrateur actif de la plateforme.';
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.profiles;
CREATE TRIGGER trg_protect_profile_roles
  BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_roles();

-- 3. Durcissement des politiques RLS sur public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Purge de toute éventuelle ancienne politique RLS permissive non répertoriée sur public.profiles
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname NOT IN (
        'Lecture profils : soi-même ou admin',
        'Mise a jour de son propre profil',
        'Super Admins : gestion complète profils'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', pol.policyname);
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS "Lecture profils : soi-même ou admin" ON public.profiles;
CREATE POLICY "Lecture profils : soi-même ou admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Mise a jour de son propre profil" ON public.profiles;
CREATE POLICY "Mise a jour de son propre profil"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (
      public.is_super_admin()
      OR public.is_own_profile_role_unchanged(role, admin_role, status)
    )
  );

DROP POLICY IF EXISTS "Admins : gestion complète profils" ON public.profiles;
DROP POLICY IF EXISTS "Admins : insertion profils non super_admin" ON public.profiles;
DROP POLICY IF EXISTS "Admins : insertion profils non admin" ON public.profiles;
DROP POLICY IF EXISTS "Admins : mise à jour profils non super_admin" ON public.profiles;
DROP POLICY IF EXISTS "Admins : mise à jour profils non admin" ON public.profiles;
DROP POLICY IF EXISTS "Super Admins : gestion complète profils" ON public.profiles;
CREATE POLICY "Super Admins : gestion complète profils"
  ON public.profiles FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- =====================================================================
-- GABON BUSINESS MAP — MIGRATION IDEMPOTENTE DE SÉCURITÉ RBAC
-- Restriction stricte : seul un super_admin peut attribuer, modifier
-- ou révoquer les rôles admin et super_admin (y compris auto-promotion)
-- =====================================================================

-- 1. Helper strict : administrateur habilité à gérer les utilisateurs non-admin (hors modérateur)
CREATE OR REPLACE FUNCTION public.is_admin_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND status = 'active'
      AND COALESCE(admin_role, 'admin') IN ('super_admin', 'admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_manager() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_manager() TO authenticated, anon, service_role;

-- 1B. Helper strict : vérifie que role, admin_role et status restent inchangés lors d'une auto-mise à jour de profil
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

-- 2. Trigger de protection stricte des rôles admin/super_admin et du dernier Super Administrateur actif
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_service_or_bootstrap BOOLEAN;
  v_is_caller_super_admin BOOLEAN;
  v_is_caller_admin_manager BOOLEAN;
  v_old_is_super BOOLEAN;
  v_new_is_super BOOLEAN;
  v_old_is_privileged BOOLEAN;
  v_new_is_privileged BOOLEAN;
  v_touches_privileged BOOLEAN;
  v_role_or_status_changed BOOLEAN;
  v_remaining_super_admins INTEGER;
  v_lock_key BIGINT := 84466488339912046;
BEGIN
  v_is_service_or_bootstrap := (
    auth.role() = 'service_role' OR
    current_setting('request.jwt.claim.role', true) = 'service_role' OR
    current_setting('app.bootstrap_in_progress', true) = 'true'
  );
  v_is_caller_super_admin := public.is_super_admin();
  v_is_caller_admin_manager := public.is_admin_manager();

  IF TG_OP = 'DELETE' THEN
    v_old_is_super := (OLD.role = 'admin' AND OLD.admin_role = 'super_admin') OR OLD.role = 'super_admin';
    v_old_is_privileged := (OLD.role IN ('admin', 'super_admin') OR COALESCE(OLD.admin_role, '') IN ('admin', 'super_admin'));

    IF v_old_is_privileged AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut supprimer un compte Administrateur ou Super Administrateur.';
    END IF;

    IF v_old_is_super AND OLD.status = 'active' THEN
      PERFORM pg_advisory_xact_lock(v_lock_key);
      SELECT COUNT(*) INTO v_remaining_super_admins
      FROM public.profiles
      WHERE id <> OLD.id
        AND role = 'admin'
        AND admin_role = 'super_admin'
        AND status = 'active';

      IF v_remaining_super_admins = 0 THEN
        RAISE EXCEPTION 'Opération interdite : impossible de supprimer le dernier Super Administrateur actif de la plateforme.';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_new_is_privileged := (NEW.role IN ('admin', 'super_admin') OR COALESCE(NEW.admin_role, '') IN ('admin', 'super_admin'));
    IF v_new_is_privileged AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer un rôle Administrateur ou Super Administrateur.';
    END IF;
    IF NEW.role <> 'admin' THEN
      NEW.admin_role := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  v_old_is_super := (OLD.role = 'admin' AND OLD.admin_role = 'super_admin') OR OLD.role = 'super_admin';
  v_new_is_super := (NEW.role = 'admin' AND NEW.admin_role = 'super_admin') OR NEW.role = 'super_admin';
  v_old_is_privileged := (OLD.role IN ('admin', 'super_admin') OR COALESCE(OLD.admin_role, '') IN ('admin', 'super_admin'));
  v_new_is_privileged := (NEW.role IN ('admin', 'super_admin') OR COALESCE(NEW.admin_role, '') IN ('admin', 'super_admin'));
  v_touches_privileged := v_old_is_privileged OR v_new_is_privileged;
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

  IF NOT (v_is_caller_admin_manager OR v_is_service_or_bootstrap) THEN
    IF v_touches_privileged THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer, modifier ou révoquer un rôle Administrateur ou Super Administrateur.';
    END IF;
    NEW.role := OLD.role;
    NEW.admin_role := OLD.admin_role;
    NEW.status := OLD.status;
  ELSE
    IF v_touches_privileged AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer, modifier ou révoquer un rôle Administrateur ou Super Administrateur.';
    END IF;

    IF auth.uid() IS NOT NULL AND OLD.id = auth.uid() AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : vous ne pouvez pas modifier votre propre rôle ou statut.';
    END IF;

    IF v_old_is_super AND OLD.status = 'active' AND (
      NEW.role <> 'admin' OR
      COALESCE(NEW.admin_role, '') <> 'super_admin' OR
      NEW.status <> 'active'
    ) THEN
      PERFORM pg_advisory_xact_lock(v_lock_key);
      SELECT COUNT(*) INTO v_remaining_super_admins
      FROM public.profiles
      WHERE id <> OLD.id
        AND role = 'admin'
        AND admin_role = 'super_admin'
        AND status = 'active';

      IF v_remaining_super_admins = 0 THEN
        RAISE EXCEPTION 'Opération interdite : impossible de rétrograder, suspendre ou supprimer le dernier Super Administrateur actif de la plateforme.';
      END IF;
    END IF;
  END IF;

  IF NEW.role <> 'admin' THEN
    NEW.admin_role := NULL;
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
        'Super Admins : gestion complète profils',
        'Admins : insertion profils non admin',
        'Admins : mise à jour profils non admin'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', pol.policyname);
  END LOOP;
END;
$$;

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
DROP POLICY IF EXISTS "Super Admins : gestion complète profils" ON public.profiles;
CREATE POLICY "Super Admins : gestion complète profils"
  ON public.profiles FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Admins : insertion profils non super_admin" ON public.profiles;
DROP POLICY IF EXISTS "Admins : insertion profils non admin" ON public.profiles;
CREATE POLICY "Admins : insertion profils non admin"
  ON public.profiles FOR INSERT
  WITH CHECK (
    public.is_admin_manager()
    AND role <> 'admin'
    AND role <> 'super_admin'
    AND COALESCE(admin_role, '') NOT IN ('admin', 'super_admin')
  );

DROP POLICY IF EXISTS "Admins : mise à jour profils non super_admin" ON public.profiles;
DROP POLICY IF EXISTS "Admins : mise à jour profils non admin" ON public.profiles;
CREATE POLICY "Admins : mise à jour profils non admin"
  ON public.profiles FOR UPDATE
  USING (
    public.is_admin_manager()
    AND id <> auth.uid()
    AND role <> 'admin'
    AND role <> 'super_admin'
    AND COALESCE(admin_role, '') NOT IN ('admin', 'super_admin')
  )
  WITH CHECK (
    public.is_admin_manager()
    AND id <> auth.uid()
    AND role <> 'admin'
    AND role <> 'super_admin'
    AND COALESCE(admin_role, '') NOT IN ('admin', 'super_admin')
  );

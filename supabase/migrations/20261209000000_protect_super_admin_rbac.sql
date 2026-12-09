-- =====================================================================
-- GABON BUSINESS MAP — MIGRATION IDEMPOTENTE DE SÉCURITÉ RBAC
-- Correction de l'élévation de privilèges super_admin sur public.profiles
-- =====================================================================

-- 1. Helper strict : administrateur habilité à gérer les utilisateurs (hors modérateur)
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

-- 2. Trigger de protection stricte des rôles et du dernier Super Administrateur actif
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
  v_touches_super BOOLEAN;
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
    v_old_is_super := (OLD.role = 'admin' AND OLD.admin_role = 'super_admin');
    IF v_old_is_super THEN
      IF NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
        RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut supprimer un compte Super Administrateur.';
      END IF;

      IF OLD.status = 'active' THEN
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
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_new_is_super := (NEW.role = 'admin' AND NEW.admin_role = 'super_admin') OR (NEW.admin_role = 'super_admin');
    IF v_new_is_super AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer le rôle Super Administrateur.';
    END IF;
    IF NEW.role <> 'admin' THEN
      NEW.admin_role := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  v_old_is_super := (OLD.role = 'admin' AND OLD.admin_role = 'super_admin');
  v_new_is_super := (NEW.role = 'admin' AND NEW.admin_role = 'super_admin');
  v_touches_super := v_old_is_super OR v_new_is_super OR (NEW.admin_role = 'super_admin');

  IF NOT (v_is_caller_admin_manager OR v_is_service_or_bootstrap) THEN
    IF v_touches_super AND (
      NEW.role IS DISTINCT FROM OLD.role OR
      NEW.admin_role IS DISTINCT FROM OLD.admin_role OR
      NEW.status IS DISTINCT FROM OLD.status
    ) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer, modifier ou révoquer le rôle Super Administrateur.';
    END IF;
    NEW.role := OLD.role;
    NEW.admin_role := OLD.admin_role;
    NEW.status := OLD.status;
  ELSE
    IF v_touches_super AND NOT (v_is_caller_super_admin OR v_is_service_or_bootstrap) THEN
      RAISE EXCEPTION 'Action refusée : seul un Super Administrateur peut attribuer, modifier ou révoquer le rôle Super Administrateur.';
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

DROP POLICY IF EXISTS "Mise a jour de son propre profil" ON public.profiles;
CREATE POLICY "Mise a jour de son propre profil"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (
      public.is_super_admin()
      OR COALESCE(admin_role, '') <> 'super_admin'
    )
  );

DROP POLICY IF EXISTS "Admins : gestion complète profils" ON public.profiles;
DROP POLICY IF EXISTS "Super Admins : gestion complète profils" ON public.profiles;
CREATE POLICY "Super Admins : gestion complète profils"
  ON public.profiles FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Admins : insertion profils non super_admin" ON public.profiles;
CREATE POLICY "Admins : insertion profils non super_admin"
  ON public.profiles FOR INSERT
  WITH CHECK (
    public.is_admin_manager()
    AND COALESCE(admin_role, '') <> 'super_admin'
  );

DROP POLICY IF EXISTS "Admins : mise à jour profils non super_admin" ON public.profiles;
CREATE POLICY "Admins : mise à jour profils non super_admin"
  ON public.profiles FOR UPDATE
  USING (
    public.is_admin_manager()
    AND COALESCE(admin_role, '') <> 'super_admin'
  )
  WITH CHECK (
    public.is_admin_manager()
    AND COALESCE(admin_role, '') <> 'super_admin'
  );

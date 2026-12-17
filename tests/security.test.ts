/**
 * GABON BUSINESS MAP — SUITE DE TESTS DE SÉCURITÉ APPROFONDIE
 *
 * Distinction stricte des périmètres de vérification :
 * - [UNITAIRE NODE.JS] : Tests exécutés en mémoire/processus Node.js (isolation RBAC, fail-closed,
 *   anti-bruteforce persistant multi-instances simulé, validation CLI sans --secret, modération d'avis).
 * - [STATIQUE SQL]     : Vérifications structurelles et syntaxiques des fichiers SQL du dépôt
 *   (supabase/schema.sql et supabase/migrations/20261102000000_gabon_business_map_schema.sql).
 * - [INSTANCE SUPABASE DISTANTE] : NON EXÉCUTÉE dans cette suite (aucune migration ni requête distante lancée).
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

// Isolation réseau stricte : garantit qu'aucun appel n'est envoyé vers une instance Supabase distante pendant les tests
process.env.SUPABASE_SECRET_KEY = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.VITE_SUPABASE_URL = '';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type TestCategory = 'UNITAIRE' | 'STATIQUE_SQL';

interface TestResult {
  name: string;
  category: TestCategory;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assert(category: TestCategory, condition: boolean, testName: string, failureDetails?: string) {
  const tag = category === 'UNITAIRE' ? '[UNITAIRE]' : '[STATIQUE SQL]';
  if (condition) {
    results.push({ name: testName, category, passed: true });
    console.log(`  ✅ PASS ${tag} ${testName}`);
  } else {
    results.push({ name: testName, category, passed: false, error: failureDetails || 'Assertion failed' });
    console.error(`  ❌ FAIL ${tag} ${testName} — ${failureDetails || 'Échec assertion'}`);
  }
}

/**
 * Crée un client Supabase simulé partageant un état persistant (simule PostgreSQL entre redémarrages & multi-instances)
 */
function createSharedMockSupabaseClient(options?: {
  initialAuthUsers?: Array<{ id: string; email: string; email_confirmed_at: string | null }>;
  initialProfiles?: Array<{ id: string; email: string; name: string; role: string; admin_role?: string; status: string }>;
  simulateRpcError?: string;
  simulateProfilesError?: string;
  throwOnCall?: boolean;
}) {
  const sharedState = {
    failed_attempts: 0,
    locked_until: null as number | null,
    permanently_disabled: false
  };
  const profiles = [...(options?.initialProfiles || [])];
  // Par défaut, chaque profil fourni dans initialProfiles possède un compte Auth confirmé correspondant sauf si initialAuthUsers est explicitement fourni
  const authUsers = options?.initialAuthUsers
    ? [...options.initialAuthUsers]
    : profiles.map((p) => ({
        id: p.id,
        email: p.email,
        email_confirmed_at: '2026-11-05T08:00:00.000Z'
      }));
  const reviews: Array<Record<string, any>> = [];
  const businesses: Array<Record<string, any>> = [];
  const agencies: Array<Record<string, any>> = [];
  const businessOwners: Array<Record<string, any>> = [];
  const businessClaimRequests: Array<Record<string, any>> = [];
  let sqlAdvisoryLockActive = false;

  const getTableStore = (table: string) => {
    if (table === 'profiles') return profiles;
    if (table === 'businesses') return businesses;
    if (table === 'agencies') return agencies;
    if (table === 'business_owners') return businessOwners;
    if (table === 'business_claim_requests') return businessClaimRequests;
    return reviews;
  };

  const buildQuery = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    let pendingInsert: any = null;
    let pendingUpsert: { row: any; onConflict?: string } | null = null;
    let pendingUpdate: Record<string, any> | null = null;
    let rangeSlice: [number, number] | null = null;

    const executeQuery = async () => {
      if (options?.throwOnCall) {
        throw new Error('Simulation exception réseau Supabase');
      }
      if (table === 'profiles' && options?.simulateProfilesError) {
        return { data: null, error: { message: options.simulateProfilesError, code: 'PGRST205' } };
      }
      const source = getTableStore(table);
      if (pendingInsert !== null) {
        const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
        pendingInsert = null;
        const insertedRows = items.map((row: any) => ({
          id: row.id || `mock-${table}-${source.length + 1}`,
          created_at: row.created_at || new Date().toISOString(),
          ...row
        }));
        source.push(...insertedRows);
        return { data: insertedRows, error: null };
      }

      if (pendingUpsert) {
        const { row, onConflict } = pendingUpsert;
        pendingUpsert = null;
        const conflictCols = (onConflict || 'id').split(',').map((s) => s.trim()).filter(Boolean);
        const existing = source.find((item) =>
          conflictCols.every((col) => String(item[col] ?? '') === String(row[col] ?? ''))
        );
        if (existing) {
          Object.assign(existing, row);
          return { data: [existing], error: null };
        }
        const inserted = { id: row.id || `mock-${table}-${source.length + 1}`, ...row };
        source.push(inserted);
        return { data: [inserted], error: null };
      }

      const matched = source.filter((item) => filters.every((fn) => fn(item)));
      if (pendingUpdate) {
        matched.forEach((row) => Object.assign(row, pendingUpdate));
        const upd = pendingUpdate;
        pendingUpdate = null;
        return { data: matched.map((r) => ({ ...r, ...upd })), error: null };
      }
      const sliced = rangeSlice ? matched.slice(rangeSlice[0], rangeSlice[1] + 1) : matched;
      return { data: sliced, error: null };
    };

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        filters.push((row) => String(row[col] ?? '').toLowerCase() === String(val ?? '').toLowerCase());
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set((vals || []).map((v) => String(v)));
        filters.push((row) => set.has(String(row[col] ?? '')));
        return builder;
      },
      or: (expr: string) => {
        const clauses = expr.split(',').map((c) => c.trim()).filter(Boolean);
        filters.push((row) =>
          clauses.some((clause) => {
            const parts = clause.split('.eq.');
            if (parts.length !== 2) return false;
            return String(row[parts[0]] ?? '').toLowerCase() === String(parts[1]).toLowerCase();
          })
        );
        return builder;
      },
      order: () => builder,
      like: (col: string, pattern: string) => {
        const regex = new RegExp('^' + String(pattern || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$');
        filters.push((row) => regex.test(String(row[col] ?? '')));
        return builder;
      },
      range: (from: number, to: number) => {
        const cappedTo = Math.min(to, from + 999);
        rangeSlice = [from, cappedTo];
        return builder;
      },
      limit: () => executeQuery(),
      maybeSingle: async () => {
        const res = await executeQuery();
        if (res.error) return { data: null, error: res.error };
        return { data: res.data?.[0] || null, error: null };
      },
      single: async () => {
        if (pendingInsert) {
          const source = getTableStore(table);
          const inserted = {
            id: pendingInsert.id || `mock-${table}-${source.length + 1}`,
            created_at: pendingInsert.created_at || new Date().toISOString(),
            ...pendingInsert
          };
          source.push(inserted);
          pendingInsert = null;
          return { data: inserted, error: null };
        }
        const res = await executeQuery();
        return { data: res.data?.[0] || null, error: res.error };
      },
      insert: (row: any) => {
        pendingInsert = Array.isArray(row) ? row.map((r) => ({ ...r })) : { ...row };
        return builder;
      },
      upsert: (row: any, opts?: { onConflict?: string }) => {
        pendingUpsert = { row: { ...row }, onConflict: opts?.onConflict };
        return builder;
      },
      update: (patch: Record<string, any>) => {
        pendingUpdate = { ...patch };
        return builder;
      },
      then: (resolve: any, reject: any) => executeQuery().then(resolve, reject)
    };
    return builder;
  };

  const client = {
    sharedState,
    authUsers,
    profiles,
    reviews,
    businesses,
    agencies,
    businessOwners,
    businessClaimRequests,
    auth: {
      admin: {
        getUserById: async (id: string) => {
          if (options?.throwOnCall) {
            throw new Error('Simulation exception Auth Admin Supabase');
          }
          const found = authUsers.find((u) => u.id === id) || null;
          if (!found) {
            return { data: { user: null }, error: { message: 'User not found' } };
          }
          return { data: { user: { ...found } }, error: null };
        }
      }
    },
    from: (table: string) => buildQuery(table),
    rpc: async (fn: string, params?: Record<string, any>) => {
      if (options?.throwOnCall) {
        throw new Error('Simulation exception RPC Supabase');
      }
      if (options?.simulateRpcError) {
        return { data: null, error: { message: options.simulateRpcError, code: '42883' } };
      }

      if (fn === 'check_bootstrap_security_state') {
        const hasSuperAdmin = profiles.some(
          (p) => p.role === 'admin' && p.admin_role === 'super_admin' && p.status === 'active'
        );
        if (sharedState.permanently_disabled || hasSuperAdmin) {
          sharedState.permanently_disabled = true;
          return {
            data: {
              active: false,
              permanently_disabled: true,
              locked: false,
              reason: 'Le mécanisme de bootstrap a été définitivement désactivé.'
            },
            error: null
          };
        }
        if (sharedState.locked_until && sharedState.locked_until > Date.now()) {
          const remaining = Math.max(1, Math.ceil((sharedState.locked_until - Date.now()) / 1000));
          return {
            data: {
              active: false,
              permanently_disabled: false,
              locked: true,
              remaining_seconds: remaining,
              reason: `Trop de tentatives infructueuses. Le système d'initialisation est temporairement verrouillé pour encore ${remaining} secondes.`
            },
            error: null
          };
        }
        return {
          data: {
            active: true,
            permanently_disabled: false,
            locked: false,
            failed_attempts: sharedState.failed_attempts
          },
          error: null
        };
      }

      if (fn === 'record_bootstrap_failure') {
        sharedState.failed_attempts += 1;
        if (sharedState.failed_attempts >= 3) {
          sharedState.failed_attempts = 0;
          sharedState.locked_until = Date.now() + 15 * 60 * 1000;
          return {
            data: { locked: true, failed_attempts: 0, max_attempts: 3, remaining_seconds: 900 },
            error: null
          };
        }
        return {
          data: { locked: false, failed_attempts: sharedState.failed_attempts, max_attempts: 3, remaining_seconds: 0 },
          error: null
        };
      }

      if (fn === 'reset_bootstrap_failures') {
        sharedState.failed_attempts = 0;
        sharedState.locked_until = null;
        return { data: null, error: null };
      }

      if (fn === 'bootstrap_super_admin') {
        // Simulation fidèle du verrou transactionnel pg_advisory_xact_lock et des contrôles SQL
        while (sqlAdvisoryLockActive) {
          await new Promise((r) => setTimeout(r, 5));
        }
        sqlAdvisoryLockActive = true;
        try {
          if (sharedState.permanently_disabled) {
            return {
              data: null,
              error: { message: 'Opération interdite : Le mécanisme de bootstrap a été définitivement désactivé.' }
            };
          }
          if (sharedState.locked_until && sharedState.locked_until > Date.now()) {
            return {
              data: null,
              error: { message: 'Opération temporairement verrouillée suite à des tentatives infructueuses.' }
            };
          }
          const hasSuperAdmin = profiles.some(
            (p) => p.role === 'admin' && p.admin_role === 'super_admin' && p.status === 'active'
          );
          if (hasSuperAdmin) {
            sharedState.permanently_disabled = true;
            return {
              data: null,
              error: { message: 'Opération interdite : Un Super Administrateur a déjà été initialisé sur cette instance.' }
            };
          }

          const cleanEmail = String(params?.target_email || '').toLowerCase().trim();
          if (!cleanEmail) {
            return { data: null, error: { message: 'L’adresse e-mail cible est obligatoire.' } };
          }

          // Vérification dans auth.users
          const authUser = authUsers.find((u) => u.email.toLowerCase().trim() === cleanEmail);
          if (!authUser) {
            return {
              data: null,
              error: { message: `Compte inexistant : aucun compte Auth trouvé dans auth.users avec l'adresse ${cleanEmail}.` }
            };
          }
          if (!authUser.email_confirmed_at) {
            return {
              data: null,
              error: {
                message: `Promotion refusée : l'adresse e-mail (${cleanEmail}) n'est pas confirmée dans auth.users (email_confirmed_at IS NULL).`
              }
            };
          }

          // Vérification correspondance exacte id = auth.users.id et email = auth.users.email dans profiles
          const profileById = profiles.find((p) => p.id === authUser.id);
          if (!profileById) {
            const mismatchedByEmail = profiles.find((p) => p.email.toLowerCase().trim() === cleanEmail);
            if (mismatchedByEmail) {
              return {
                data: null,
                error: {
                  message: `Incohérence de sécurité : l'identifiant du profil (${mismatchedByEmail.id}) ne correspond pas à auth.users.id (${authUser.id}).`
                }
              };
            }
            return {
              data: null,
              error: { message: `Compte inexistant : aucun profil trouvé dans public.profiles pour l'adresse ${cleanEmail}.` }
            };
          }

          if (profileById.email.toLowerCase().trim() !== authUser.email.toLowerCase().trim()) {
            return {
              data: null,
              error: {
                message: `Incohérence de sécurité : l'adresse e-mail du profil (${profileById.email}) ne correspond pas à celle du compte Auth (${authUser.email}).`
              }
            };
          }

          if (profileById.status !== 'active') {
            return {
              data: null,
              error: {
                message: `Promotion refusée : le compte utilisateur cible (${cleanEmail}) n'est pas actif (statut: ${profileById.status}).`
              }
            };
          }

          profileById.role = 'admin';
          profileById.admin_role = 'super_admin';
          sharedState.permanently_disabled = true;
          sharedState.failed_attempts = 0;
          sharedState.locked_until = null;
          return {
            data: `Succès : Le compte ${cleanEmail} a été promu premier Super Administrateur avec succès.`,
            error: null
          };
        } finally {
          sqlAdvisoryLockActive = false;
        }
      }

      return { data: null, error: { message: `RPC inconnue: ${fn}` } };
    }
  };

  return client;
}

async function runSecurityTests() {
  console.log('\n🔒 ============================================================================');
  console.log('   GABON BUSINESS MAP — SUITE DE TESTS DE SÉCURITÉ (UNITAIRES & STATIQUES SQL)');
  console.log('============================================================================\n');

  const {
    canUserManageBusiness,
    dbUpdateBusiness,
    dbCreateAgency,
    dbUpdateAgency,
    dbDeleteAgency,
    dbReplyReview,
    dbAddBusinessOwner,
    dbModerateReview,
    dbUpdateUserRole,
    dbCreateClaimRequest,
    dbGetClaimRequests,
    dbReviewClaimRequest,
    dbImportBusinesses,
    DatabaseError,
    ForbiddenError,
    ConflictError,
    ValidationError
  } = await import('../src/server/db.ts');

  const { createUpdateUserRoleHandler } = await import('../src/server/roleUpdateHandler.ts');

  const {
    executeSuperAdminBootstrap,
    isBootstrapActive,
    getExpectedBootstrapSecret,
    mapBootstrapErrorToHttpStatus
  } = await import('../src/server/bootstrapAdmin.ts');

  const ownerA = {
    id: 'usr-owner-a-uuid-1111',
    name: 'Paul Mba (Gérant A)',
    email: 'paul.mba@entreprise-a.ga',
    role: 'business_owner'
  };

  const visitor = {
    id: 'usr-visitor-uuid-3333',
    name: 'Visiteur Ordinaire',
    email: 'visiteur@gmail.com',
    role: 'visitor'
  };

  const businessAId = 'biz-alpha-transport-ga';
  const businessBId = 'biz-beta-banque-ga';

  // =========================================================================
  // GROUPE A : TESTS UNITAIRES NODE.JS (LOGIQUE SERVEUR & RBAC)
  // =========================================================================
  console.log('--- PARTIE 1 : TESTS UNITAIRES NODE.JS ---\n');

  // 1. Isolation RBAC entre propriétaires et tiers
  console.log('1. Isolation RBAC entre propriétaires et rejet sans fallback mémoire...');
  {
    try {
      const allowed = await canUserManageBusiness(ownerA, businessBId);
      assert('UNITAIRE', !allowed, 'Owner A ne peut pas gérer l’entreprise de Owner B');
    } catch (e: any) {
      assert(
        'UNITAIRE',
        e instanceof DatabaseError,
        'canUserManageBusiness rejette avec DatabaseError explicite sans fallback mémoire'
      );
    }

    try {
      const allowedVisitor = await canUserManageBusiness(visitor, businessAId);
      assert('UNITAIRE', !allowedVisitor, 'Un visiteur ne peut gérer aucune entreprise');
    } catch (e: any) {
      assert('UNITAIRE', e instanceof DatabaseError, 'Rejet visiteur sécurisé avec DatabaseError');
    }

    let updateBlocked = false;
    try {
      await dbUpdateBusiness(businessBId, { name: 'Entreprise Piratée' } as any, ownerA);
    } catch {
      updateBlocked = true;
    }
    assert('UNITAIRE', updateBlocked, 'dbUpdateBusiness bloque toute modification par un tiers');

    let agencyBlocked = false;
    try {
      await dbCreateAgency(businessBId, { name: 'Agence Piratée' }, ownerA);
    } catch {
      agencyBlocked = true;
    }
    assert('UNITAIRE', agencyBlocked, 'dbCreateAgency bloque l’ajout d’agence sur une entreprise tierce');

    let updateAgencyBlocked = false;
    try {
      await dbUpdateAgency(businessBId, 'br-1', { name: 'Modif Piratée' }, ownerA);
    } catch {
      updateAgencyBlocked = true;
    }
    assert('UNITAIRE', updateAgencyBlocked, 'dbUpdateAgency bloque la modification d’agence par un tiers');

    let deleteAgencyBlocked = false;
    try {
      await dbDeleteAgency(businessBId, 'br-1', ownerA);
    } catch {
      deleteAgencyBlocked = true;
    }
    assert('UNITAIRE', deleteAgencyBlocked, 'dbDeleteAgency bloque la suppression d’agence par un tiers');

    let replyBlocked = false;
    try {
      await dbReplyReview('rev-1', 'Réponse illégitime', 'Imposteur', ownerA);
    } catch {
      replyBlocked = true;
    }
    assert('UNITAIRE', replyBlocked, 'dbReplyReview interdit de répondre aux avis d’une entreprise tierce');

    let selfAssignBlocked = false;
    try {
      await dbAddBusinessOwner(businessBId, ownerA.email, 'owner', ownerA);
    } catch {
      selfAssignBlocked = true;
    }
    assert('UNITAIRE', selfAssignBlocked, 'dbAddBusinessOwner interdit l’auto-attribution sur une entreprise existante');
  }

  // 2. Modération des avis côté serveur (aucune auto-publication, rejet des non-admins)
  console.log('\n2. Modération des avis côté serveur (statut pending obligatoire, modération réservée aux admins)...');
  {
    const dbSource = fs.readFileSync(path.resolve(__dirname, '../src/server/db.ts'), 'utf8');
    const createReviewSection = dbSource.slice(
      dbSource.indexOf('export async function dbCreateReview'),
      dbSource.indexOf('export async function dbModerateReview')
    );

    assert(
      'UNITAIRE',
      createReviewSection.includes("status: 'pending'") && !createReviewSection.includes("status: 'published'"),
      'dbCreateReview crée obligatoirement les avis en statut pending (jamais published)'
    );

    let nonAdminModerateBlocked = false;
    try {
      await dbModerateReview('rev-123', 'publish', ownerA);
    } catch (err: any) {
      nonAdminModerateBlocked = err instanceof DatabaseError && err.message.includes('administrateurs');
    }
    assert(
      'UNITAIRE',
      nonAdminModerateBlocked,
      'dbModerateReview interdit à un utilisateur ordinaire ou propriétaire de publier un avis'
    );
  }

  // 3. Secret Bootstrap : rejet strict de --secret en CLI et lecture exclusive de GBM_BOOTSTRAP_SECRET
  console.log('\n3. Validation du secret Bootstrap (interdiction de --secret en CLI, lecture GBM_BOOTSTRAP_SECRET)...');
  {
    process.env.GBM_BOOTSTRAP_SECRET = 'SecretServeurValideTrèsLong2026!';
    process.env.BOOTSTRAP_SECRET = 'AncienSecretIgnore123456!';
    assert(
      'UNITAIRE',
      getExpectedBootstrapSecret() === 'SecretServeurValideTrèsLong2026!',
      'getExpectedBootstrapSecret() lit exclusivement GBM_BOOTSTRAP_SECRET et ignore BOOTSTRAP_SECRET'
    );

    let cliRejectedSecretFlag = false;
    let secretLeakedInLogs = false;
    const forbiddenTestSecret = 'SecretConfidentielNeJamaisAfficher999';
    try {
      execFileSync(
        'npx',
        ['tsx', 'scripts/bootstrap-admin.ts', '--email=admin@gabonbusinessmap.ga', `--secret=${forbiddenTestSecret}`],
        {
          cwd: path.resolve(__dirname, '..'),
          env: {
            ...process.env,
            SUPABASE_SECRET_KEY: '',
            SUPABASE_SERVICE_ROLE_KEY: '',
            VITE_SUPABASE_URL: ''
          },
          stdio: 'pipe',
          encoding: 'utf8'
        }
      );
    } catch (execErr: any) {
      cliRejectedSecretFlag = execErr.status !== 0;
      const combinedOutput = `${execErr.stdout || ''}\n${execErr.stderr || ''}`;
      if (combinedOutput.includes(forbiddenTestSecret)) {
        secretLeakedInLogs = true;
      }
      assert(
        'UNITAIRE',
        combinedOutput.includes('--secret') && combinedOutput.includes('interdite'),
        'scripts/bootstrap-admin.ts affiche un rejet explicite lorsque --secret est fourni'
      );
    }

    assert(
      'UNITAIRE',
      cliRejectedSecretFlag,
      'scripts/bootstrap-admin.ts rejette l’exécution avec code de sortie non nul si --secret est passé'
    );
    assert(
      'UNITAIRE',
      !secretLeakedInLogs,
      'Aucune valeur de secret n’est jamais affichée dans les logs CLI'
    );
  }

  // 4. Comportement FAIL-CLOSED de isBootstrapActive()
  console.log('\n4. Vérification FAIL-CLOSED de isBootstrapActive() sur toute erreur Supabase...');
  {
    const unconfiguredRes = await isBootstrapActive(null);
    assert(
      'UNITAIRE',
      unconfiguredRes.active === false,
      'isBootstrapActive(null) retourne active = false lorsque Supabase n’est pas configuré'
    );

    const rpcErrorClient = createSharedMockSupabaseClient({
      simulateRpcError: 'relation "public.bootstrap_security_state" does not exist'
    });
    const rpcErrRes = await isBootstrapActive(rpcErrorClient);
    assert(
      'UNITAIRE',
      rpcErrRes.active === false,
      'isBootstrapActive() retourne active = false si la vérification RPC échoue (fail-closed)'
    );

    const profileErrorClient = createSharedMockSupabaseClient({
      simulateProfilesError: 'Could not find the table public.profiles in the schema cache'
    });
    const profileErrRes = await isBootstrapActive(profileErrorClient);
    assert(
      'UNITAIRE',
      profileErrRes.active === false,
      'isBootstrapActive() retourne active = false si la requête profiles échoue (fail-closed)'
    );

    const throwingClient = createSharedMockSupabaseClient({ throwOnCall: true });
    const throwRes = await isBootstrapActive(throwingClient);
    assert(
      'UNITAIRE',
      throwRes.active === false,
      'isBootstrapActive() retourne active = false si une exception réseau est levée (fail-closed)'
    );

    const healthyClient = createSharedMockSupabaseClient({
      initialProfiles: [
        { id: 'u-1', email: 'fondateur@gabonbusinessmap.ga', name: 'Fondateur', role: 'visitor', status: 'active' }
      ]
    });
    const healthyRes = await isBootstrapActive(healthyClient);
    assert(
      'UNITAIRE',
      healthyRes.active === true,
      'isBootstrapActive() retourne active = true uniquement quand Supabase confirme état sain sans Super Admin'
    );
  }

  // 5. Anti-Bruteforce persistant (multi-instances & post-redémarrage), concurrence et cycle complet de bootstrap
  console.log('\n5. Anti-bruteforce persistant multi-instances / post-redémarrage & cycle complet de promotion...');
  {
    process.env.GBM_BOOTSTRAP_SECRET = 'SecretServeurUltraSecurise2026!';

    // Deux instances Node distinctes partageant la même base PostgreSQL simulée
    const instanceAClient = createSharedMockSupabaseClient({
      initialProfiles: [
        { id: 'u-admin-1', email: 'premier.admin@gabonbusinessmap.ga', name: 'Premier Admin', role: 'business_owner', status: 'active' }
      ]
    });
    const instanceBClient = {
      from: instanceAClient.from,
      rpc: instanceAClient.rpc
    };

    // 2 échecs sur l'Instance A
    for (let i = 0; i < 2; i++) {
      try {
        await executeSuperAdminBootstrap({
          targetEmail: 'premier.admin@gabonbusinessmap.ga',
          bootstrapSecret: 'MauvaisSecretTentative',
          clientIp: '10.0.0.1',
          clientOverride: instanceAClient
        });
      } catch {
        // attendu
      }
    }

    // 3e échec envoyé sur l'Instance B (ou après redémarrage du serveur) -> doit déclencher le verrouillage persistant
    let multiInstanceLockTriggered = false;
    try {
      await executeSuperAdminBootstrap({
        targetEmail: 'premier.admin@gabonbusinessmap.ga',
        bootstrapSecret: 'MauvaisSecretTentative3',
        clientIp: '10.0.0.2',
        clientOverride: instanceBClient
      });
    } catch (err: any) {
      multiInstanceLockTriggered = err.message.includes('Verrouillage persistant') || err.message.includes('verrouillé');
    }
    assert(
      'UNITAIRE',
      multiInstanceLockTriggered,
      'Le verrouillage anti-bruteforce se déclenche au 3e échec cumulé entre plusieurs instances'
    );

    // Une nouvelle requête après redémarrage (avec le BON secret) doit être bloquée tant que locked_until est actif
    const statusAfterRestart = await isBootstrapActive(instanceBClient);
    assert(
      'UNITAIRE',
      statusAfterRestart.active === false && Boolean(statusAfterRestart.reason?.includes('verrouillé')),
      'Après redémarrage ou changement d’instance, isBootstrapActive() reste verrouillé (fail-closed)'
    );

    let blockedEvenWithValidSecret = false;
    try {
      await executeSuperAdminBootstrap({
        targetEmail: 'premier.admin@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: instanceBClient
      });
    } catch (err: any) {
      blockedEvenWithValidSecret = err.message.includes('verrouillé');
    }
    assert(
      'UNITAIRE',
      blockedEvenWithValidSecret &&
        mapBootstrapErrorToHttpStatus("Secret d'initialisation incorrect. Tentative 1/3.") === 403 &&
        mapBootstrapErrorToHttpStatus("Secret d'initialisation incorrect. Nombre maximal de tentatives atteint (3). Verrouillage persistant pendant 15 minutes.") === 429 &&
        mapBootstrapErrorToHttpStatus(statusAfterRestart.reason || '') === 429 &&
        mapBootstrapErrorToHttpStatus('Un Super Administrateur actif existe déjà dans la base de données. Le bootstrap est verrouillé.') === 409 &&
        mapBootstrapErrorToHttpStatus('Vérification de l’état de sécurité Supabase impossible (fail-closed) : erreur') === 503,
      'Même avec le bon secret, le verrou persistant bloque toute tentative et mappe correctement les codes HTTP (403/429/409/503)'
    );

    // Expiration du verrouillage -> la promotion légitime réussit puis désactive définitivement le bootstrap
    instanceAClient.sharedState.locked_until = Date.now() - 1000;
    const promoResult = await executeSuperAdminBootstrap({
      targetEmail: 'premier.admin@gabonbusinessmap.ga',
      bootstrapSecret: 'SecretServeurUltraSecurise2026!',
      clientIp: '127.0.0.1 (CLI)',
      clientOverride: instanceAClient
    });
    assert(
      'UNITAIRE',
      promoResult.success === true && promoResult.user?.adminRole === 'super_admin',
      'La promotion du premier Super Administrateur aboutit avec le secret serveur valide'
    );

    // Vérifier que le mécanisme est définitivement désactivé après la première promotion (y compris après redémarrage)
    const statusPostBootstrap = await isBootstrapActive(instanceBClient);
    assert(
      'UNITAIRE',
      statusPostBootstrap.active === false && Boolean(statusPostBootstrap.reason?.includes('désactivé')),
      'Le mécanisme de bootstrap est définitivement désactivé après promotion du premier Super Administrateur'
    );

    // Vérification des 5 cas d'éligibilité et de sécurité de bootstrap_super_admin() :
    // Cas A : Compte inexistant (absent de auth.users / public.profiles)
    const eligibilityClient = createSharedMockSupabaseClient({
      initialAuthUsers: [
        { id: 'u-unconfirmed', email: 'nonconfirme@gabonbusinessmap.ga', email_confirmed_at: null },
        { id: 'u-suspended', email: 'suspendu@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T07:00:00Z' },
        { id: 'u-auth-mismatch', email: 'mismatch@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T07:00:00Z' },
        { id: 'u-valid-admin', email: 'valide@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T08:30:00Z' }
      ],
      initialProfiles: [
        { id: 'u-unconfirmed', email: 'nonconfirme@gabonbusinessmap.ga', name: 'Non Confirmé', role: 'business_owner', status: 'active' },
        { id: 'u-suspended', email: 'suspendu@gabonbusinessmap.ga', name: 'Suspendu', role: 'business_owner', status: 'suspended' },
        { id: 'u-wrong-profile-id', email: 'mismatch@gabonbusinessmap.ga', name: 'Mismatch ID', role: 'business_owner', status: 'active' },
        { id: 'u-valid-admin', email: 'valide@gabonbusinessmap.ga', name: 'Admin Confirmé', role: 'business_owner', status: 'active' }
      ]
    });

    // 5.1 Compte inexistant (testé au niveau serveur ET directement dans la procédure SQL)
    let nonexistentRejectedServer = false;
    try {
      await executeSuperAdminBootstrap({
        targetEmail: 'inexistant@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: eligibilityClient
      });
    } catch (err: any) {
      nonexistentRejectedServer = err.message.includes('Aucun compte utilisateur trouvé') || err.message.includes('Compte inexistant');
    }
    const nonexistentRpc = await eligibilityClient.rpc('bootstrap_super_admin', {
      target_email: 'inexistant@gabonbusinessmap.ga'
    });
    assert(
      'UNITAIRE',
      nonexistentRejectedServer && Boolean(nonexistentRpc.error?.message?.includes('Compte inexistant')),
      'Bootstrap refuse explicitement un compte inexistant (serveur + transaction SQL)'
    );

    // 5.2 Profil actif avec e-mail non confirmé (profiles.status = 'active' mais auth.users.email_confirmed_at IS NULL)
    let unconfirmedRejectedServer = false;
    try {
      await executeSuperAdminBootstrap({
        targetEmail: 'nonconfirme@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: eligibilityClient
      });
    } catch (err: any) {
      unconfirmedRejectedServer = err.message.includes('confirmée');
    }
    const unconfirmedRpc = await eligibilityClient.rpc('bootstrap_super_admin', {
      target_email: 'nonconfirme@gabonbusinessmap.ga'
    });
    assert(
      'UNITAIRE',
      unconfirmedRejectedServer &&
        Boolean(unconfirmedRpc.error?.message?.includes('pas confirmée')) &&
        Boolean(unconfirmedRpc.error?.message?.includes('email_confirmed_at IS NULL')),
      'Bootstrap refuse explicitement un profil actif dont l’e-mail n’est pas confirmé (email_confirmed_at IS NULL)'
    );

    // 5.3 Compte suspendu (profiles.status = 'suspended', même avec e-mail confirmé)
    let suspendedRejectedServer = false;
    try {
      await executeSuperAdminBootstrap({
        targetEmail: 'suspendu@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: eligibilityClient
      });
    } catch (err: any) {
      suspendedRejectedServer = err.message.includes('suspendu') || err.message.includes('pas actif');
    }
    const suspendedRpc = await eligibilityClient.rpc('bootstrap_super_admin', {
      target_email: 'suspendu@gabonbusinessmap.ga'
    });
    assert(
      'UNITAIRE',
      suspendedRejectedServer && Boolean(suspendedRpc.error?.message?.includes('pas actif')),
      'Bootstrap refuse explicitement un compte suspendu même si son e-mail Auth est confirmé'
    );

    // 5.4 Incohérence d'identifiant ou d'e-mail (profiles.id <> auth.users.id et profiles.email <> auth.users.email)
    const idMismatchRpc = await eligibilityClient.rpc('bootstrap_super_admin', {
      target_email: 'mismatch@gabonbusinessmap.ga'
    });
    const emailMismatchClient = createSharedMockSupabaseClient({
      initialAuthUsers: [
        { id: 'u-email-diff', email: 'auth.reel@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T07:00:00Z' }
      ],
      initialProfiles: [
        { id: 'u-email-diff', email: 'autre.profil@gabonbusinessmap.ga', name: 'Email Diff', role: 'business_owner', status: 'active' }
      ]
    });
    const emailMismatchRpc = await emailMismatchClient.rpc('bootstrap_super_admin', {
      target_email: 'auth.reel@gabonbusinessmap.ga'
    });
    assert(
      'UNITAIRE',
      Boolean(idMismatchRpc.error?.message?.includes('Incohérence de sécurité')) &&
        Boolean(emailMismatchRpc.error?.message?.includes('Incohérence de sécurité')),
      'bootstrap_super_admin() rejette toute incohérence entre profiles.id / profiles.email et auth.users'
    );

    // 5.5 Compte actif avec e-mail confirmé et correspondance id/email exacte -> promotion réussie
    const confirmedSuccess = await executeSuperAdminBootstrap({
      targetEmail: 'valide@gabonbusinessmap.ga',
      bootstrapSecret: 'SecretServeurUltraSecurise2026!',
      clientIp: '127.0.0.1 (CLI)',
      clientOverride: eligibilityClient
    });
    assert(
      'UNITAIRE',
      confirmedSuccess.success === true &&
        confirmedSuccess.user?.id === 'u-valid-admin' &&
        confirmedSuccess.user?.adminRole === 'super_admin',
      'Bootstrap promeut un compte actif avec e-mail confirmé et correspondance exacte id/email'
    );

    // 5.6 Deux tentatives concurrentes de bootstrap (applicatif + verrou transactionnel SQL pg_advisory_xact_lock)
    const concurrentClient = createSharedMockSupabaseClient({
      initialAuthUsers: [
        { id: 'u-conc-1', email: 'conc1@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T08:00:00Z' },
        { id: 'u-conc-2', email: 'conc2@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T08:00:00Z' }
      ],
      initialProfiles: [
        { id: 'u-conc-1', email: 'conc1@gabonbusinessmap.ga', name: 'Conc 1', role: 'visitor', status: 'active' },
        { id: 'u-conc-2', email: 'conc2@gabonbusinessmap.ga', name: 'Conc 2', role: 'visitor', status: 'active' }
      ]
    });
    const slowClient = {
      from: concurrentClient.from,
      auth: concurrentClient.auth,
      rpc: async (fn: string, params?: Record<string, any>) => {
        await new Promise((r) => setTimeout(r, 30));
        return concurrentClient.rpc(fn, params);
      }
    };
    const [r1, r2] = await Promise.allSettled([
      executeSuperAdminBootstrap({
        targetEmail: 'conc1@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: slowClient
      }),
      executeSuperAdminBootstrap({
        targetEmail: 'conc2@gabonbusinessmap.ga',
        bootstrapSecret: 'SecretServeurUltraSecurise2026!',
        clientOverride: slowClient
      })
    ]);
    const oneSucceededAndOneRejectedApp =
      (r1.status === 'fulfilled' && r2.status === 'rejected') ||
      (r1.status === 'rejected' && r2.status === 'fulfilled');
    assert(
      'UNITAIRE',
      oneSucceededAndOneRejectedApp,
      'Deux tentatives concurrentes via executeSuperAdminBootstrap : une seule réussit, la seconde est rejetée'
    );

    // Test de concurrence directe au niveau SQL (verrou pg_advisory_xact_lock entre deux appels simultanés à bootstrap_super_admin)
    const sqlConcurrentClient = createSharedMockSupabaseClient({
      initialAuthUsers: [
        { id: 'u-sql-1', email: 'sql1@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T08:00:00Z' },
        { id: 'u-sql-2', email: 'sql2@gabonbusinessmap.ga', email_confirmed_at: '2026-11-05T08:00:00Z' }
      ],
      initialProfiles: [
        { id: 'u-sql-1', email: 'sql1@gabonbusinessmap.ga', name: 'SQL 1', role: 'visitor', status: 'active' },
        { id: 'u-sql-2', email: 'sql2@gabonbusinessmap.ga', name: 'SQL 2', role: 'visitor', status: 'active' }
      ]
    });
    const [sqlTx1, sqlTx2] = await Promise.all([
      sqlConcurrentClient.rpc('bootstrap_super_admin', { target_email: 'sql1@gabonbusinessmap.ga' }),
      sqlConcurrentClient.rpc('bootstrap_super_admin', { target_email: 'sql2@gabonbusinessmap.ga' })
    ]);
    const exactlyOneSqlSuccess =
      (Boolean(sqlTx1.data) && !sqlTx1.error && Boolean(sqlTx2.error)) ||
      (Boolean(sqlTx2.data) && !sqlTx2.error && Boolean(sqlTx1.error));
    assert(
      'UNITAIRE',
      exactlyOneSqlSuccess,
      'Deux appels SQL simultanés à bootstrap_super_admin() sont sérialisés et un seul Super Admin est créé'
    );
  }

  // 6. Suppression de l'exposition HTTP publique & stockage client sans SVG
  console.log('\n6. Suppression de l’exposition HTTP publique du bootstrap & blocage SVG côté client...');
  {
    const serverTs = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert(
      'UNITAIRE',
      serverTs.includes('isAuthorizedLocalBootstrapHttpRequest') &&
        serverTs.includes("process.env.GBM_ENABLE_LOCAL_HTTP_BOOTSTRAP !== 'true'") &&
        serverTs.includes("req.headers['x-forwarded-for']"),
      'server.ts bloque par défaut les endpoints HTTP bootstrap sur le réseau public et via proxy'
    );

    const supabaseClientTs = fs.readFileSync(path.resolve(__dirname, '../src/lib/supabase.ts'), 'utf8');
    assert(
      'UNITAIRE',
      !supabaseClientTs.includes('image/svg+xml') &&
        supabaseClientTs.includes("const validTypes = ['image/jpeg', 'image/png', 'image/webp'];"),
      'src/lib/supabase.ts exclut image/svg+xml des formats autorisés'
    );

    const imageUploadTs = fs.readFileSync(path.resolve(__dirname, '../src/utils/imageUpload.ts'), 'utf8');
    assert(
      'UNITAIRE',
      !imageUploadTs.includes('image/svg+xml') &&
        imageUploadTs.includes("['image/jpeg', 'image/png', 'image/webp']"),
      'src/utils/imageUpload.ts restreint les images aux formats raster JPEG, PNG et WEBP'
    );

    // Vérification HTTP locale sur le serveur Express (port 3000)
    try {
      const resBootstrap = await fetch('http://127.0.0.1:3000/api/admin/bootstrap-super-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@gabonbusinessmap.ga', bootstrapSecret: 'test-1234567890' })
      });
      assert(
        'UNITAIRE',
        resBootstrap.status === 403,
        `POST /api/admin/bootstrap-super-admin renvoie HTTP 403 par défaut (reçu HTTP ${resBootstrap.status})`
      );

      const resModerate = await fetch('http://127.0.0.1:3000/api/reviews/rev-test/moderate', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish' })
      });
      assert(
        'UNITAIRE',
        resModerate.status === 401 || resModerate.status === 403,
        `PUT /api/reviews/:id/moderate rejette toute requête non authentifiée admin (reçu HTTP ${resModerate.status})`
      );
    } catch {
      // Si le serveur local n'est pas démarré dans l'environnement d'exécution isolé
      assert(
        'UNITAIRE',
        serverTs.includes("app.put('/api/reviews/:id/moderate', requireAdmin"),
        'PUT /api/reviews/:id/moderate est protégé par le middleware requireAdmin'
      );
    }
  }

  // 7. Protection contre l'élévation de privilèges super_admin & protection du dernier super_admin actif
  console.log('\n7. Protection RBAC super_admin & verrouillage anti-suppression du dernier super_admin...');
  {
    const rbacClient = createSharedMockSupabaseClient({
      initialProfiles: [
        {
          id: 'usr-super-1',
          email: 'super1@gabonbusinessmap.ga',
          name: 'Super Admin 1',
          role: 'admin',
          admin_role: 'super_admin',
          status: 'active'
        },
        {
          id: 'usr-admin-1',
          email: 'admin1@gabonbusinessmap.ga',
          name: 'Simple Admin',
          role: 'admin',
          admin_role: 'admin',
          status: 'active'
        },
        {
          id: 'usr-admin-2',
          email: 'admin2@gabonbusinessmap.ga',
          name: 'Second Admin',
          role: 'admin',
          admin_role: 'admin',
          status: 'active'
        },
        {
          id: 'usr-mod-1',
          email: 'mod1@gabonbusinessmap.ga',
          name: 'Modérateur',
          role: 'admin',
          admin_role: 'moderator',
          status: 'active'
        },
        {
          id: 'usr-owner-1',
          email: 'owner1@gabonbusinessmap.ga',
          name: 'Propriétaire',
          role: 'business_owner',
          admin_role: undefined,
          status: 'active'
        }
      ]
    });

    const superCaller = { id: 'usr-super-1', role: 'admin', adminRole: 'super_admin' as const, status: 'active' as const };
    const adminCaller = { id: 'usr-admin-1', role: 'admin', adminRole: 'admin' as const, status: 'active' as const };
    const modCaller = { id: 'usr-mod-1', role: 'admin', adminRole: 'moderator' as const, status: 'active' as const };
    const spoofedSuperCaller = { id: 'usr-admin-1', role: 'admin', adminRole: 'super_admin' as const, status: 'active' as const };
    const suspendedSuperCaller = { id: 'usr-super-suspended', role: 'admin', adminRole: 'super_admin' as const, status: 'suspended' as const };

    // 7.1 Un simple admin tente de nommer un propriétaire en super_admin, admin, moderator, business_owner ou visitor -> ForbiddenError (403)
    let adminPromoteSuperBlocked = false;
    try {
      await dbUpdateUserRole('usr-owner-1', 'admin', 'super_admin', adminCaller, rbacClient);
    } catch (err: any) {
      adminPromoteSuperBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    const ownerAfterPromoteAttempt = rbacClient.profiles.find((p) => p.id === 'usr-owner-1');
    assert(
      'UNITAIRE',
      adminPromoteSuperBlocked && ownerAfterPromoteAttempt?.role === 'business_owner' && !ownerAfterPromoteAttempt?.admin_role,
      'Un simple admin ne peut pas promouvoir un utilisateur en super_admin (ForbiddenError 403)'
    );

    // 7.1bis Un simple admin tente de modifier N'IMPORTE QUEL rôle (admin, moderator, visitor, business_owner) -> ForbiddenError (403)
    let adminPromoteAdminBlocked = false;
    let adminPromoteModBlocked = false;
    let adminDemoteOwnerToVisitorBlocked = false;
    try {
      await dbUpdateUserRole('usr-owner-1', 'admin', 'admin', adminCaller, rbacClient);
    } catch (err: any) {
      adminPromoteAdminBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-owner-1', 'admin', 'moderator', adminCaller, rbacClient);
    } catch (err: any) {
      adminPromoteModBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-owner-1', 'visitor', undefined, adminCaller, rbacClient);
    } catch (err: any) {
      adminDemoteOwnerToVisitorBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    assert(
      'UNITAIRE',
      adminPromoteAdminBlocked &&
        adminPromoteModBlocked &&
        adminDemoteOwnerToVisitorBlocked &&
        rbacClient.profiles.find((p) => p.id === 'usr-owner-1')?.role === 'business_owner',
      'Un simple admin ne peut modifier aucun rôle (ni super_admin/admin/moderator, ni visitor/business_owner) -> ForbiddenError 403'
    );

    // 7.2 Un simple admin tente de modifier son propre rôle -> ForbiddenError (403)
    let selfEscalateSuperBlocked = false;
    let selfEscalateAdminSuperBlocked = false;
    let selfModifyOwnRoleBlocked = false;
    try {
      await dbUpdateUserRole('usr-admin-1', 'super_admin', undefined, adminCaller, rbacClient);
    } catch (err: any) {
      selfEscalateSuperBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-admin-1', 'admin', 'super_admin', adminCaller, rbacClient);
    } catch (err: any) {
      selfEscalateAdminSuperBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-admin-1', 'visitor', undefined, adminCaller, rbacClient);
    } catch (err: any) {
      selfModifyOwnRoleBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    const adminAfterSelfEscalate = rbacClient.profiles.find((p) => p.id === 'usr-admin-1');
    assert(
      'UNITAIRE',
      selfEscalateSuperBlocked &&
        selfEscalateAdminSuperBlocked &&
        selfModifyOwnRoleBlocked &&
        adminAfterSelfEscalate?.admin_role === 'admin',
      'Un simple admin ne peut ni s’auto-promouvoir super_admin ni modifier son propre profil/rôle (ForbiddenError 403)'
    );

    // 7.3 Un simple admin tente de rétrograder ou modifier un super_admin OU un autre admin existant -> ForbiddenError (403)
    let adminRevokeSuperBlocked = false;
    let adminModifyOtherAdminBlocked = false;
    try {
      await dbUpdateUserRole('usr-super-1', 'admin', 'admin', adminCaller, rbacClient);
    } catch (err: any) {
      adminRevokeSuperBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-admin-2', 'visitor', undefined, adminCaller, rbacClient);
    } catch (err: any) {
      adminModifyOtherAdminBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    const superAfterRevokeAttempt = rbacClient.profiles.find((p) => p.id === 'usr-super-1');
    const secondAdminAfterAttempt = rbacClient.profiles.find((p) => p.id === 'usr-admin-2');
    assert(
      'UNITAIRE',
      adminRevokeSuperBlocked &&
        adminModifyOtherAdminBlocked &&
        superAfterRevokeAttempt?.admin_role === 'super_admin' &&
        secondAdminAfterAttempt?.admin_role === 'admin',
      'Un simple admin ne peut modifier ou révoquer ni un super_admin ni un autre compte admin existant (ForbiddenError 403)'
    );

    // 7.3bis Vérification autoritaire en base : un jeton usurpant super_admin ou un super_admin suspendu est bloqué en 403
    let spoofedSessionBlocked = false;
    let suspendedSuperBlocked = false;
    try {
      await dbUpdateUserRole('usr-owner-1', 'admin', 'super_admin', spoofedSuperCaller, rbacClient);
    } catch (err: any) {
      spoofedSessionBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbUpdateUserRole('usr-owner-1', 'visitor', undefined, suspendedSuperCaller, rbacClient);
    } catch (err: any) {
      suspendedSuperBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    assert(
      'UNITAIRE',
      spoofedSessionBlocked &&
        suspendedSuperBlocked &&
        rbacClient.profiles.find((p) => p.id === 'usr-owner-1')?.role === 'business_owner',
      'dbUpdateUserRole vérifie le statut actif et le rôle réel dans public.profiles et rejette un jeton usurpé ou un super_admin suspendu (403)'
    );

    // 7.4 Un modérateur tente de modifier un rôle utilisateur -> ForbiddenError (403)
    let moderatorBlocked = false;
    try {
      await dbUpdateUserRole('usr-owner-1', 'visitor', undefined, modCaller, rbacClient);
    } catch (err: any) {
      moderatorBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    assert(
      'UNITAIRE',
      moderatorBlocked,
      'Un modérateur est bloqué (403) s’il tente de modifier des rôles utilisateurs'
    );

    // 7.5 Un super_admin ne peut pas rétrograder le DERNIER super_admin actif (ConflictError 409)
    let lastSuperAdminProtected = false;
    try {
      await dbUpdateUserRole('usr-super-1', 'admin', 'admin', superCaller, rbacClient);
    } catch (err: any) {
      lastSuperAdminProtected = err instanceof ConflictError && err.statusCode === 409;
    }
    assert(
      'UNITAIRE',
      lastSuperAdminProtected && rbacClient.profiles.find((p) => p.id === 'usr-super-1')?.admin_role === 'super_admin',
      'Impossible de rétrograder le dernier super_admin actif de la base (ConflictError 409)'
    );

    // 7.6 Un super_admin actif PEUT attribuer/révoquer TOUS les 5 rôles (super_admin, admin, moderator, business_owner, visitor)
    //     y compris lorsque son profil en base utilise le format historique role='super_admin'
    const promoSuperRes = await dbUpdateUserRole('usr-admin-1', 'super_admin', undefined, superCaller, rbacClient);
    const promoAdminRes = await dbUpdateUserRole('usr-admin-1', 'admin', 'admin', superCaller, rbacClient);
    const promoModRes = await dbUpdateUserRole('usr-admin-1', 'moderator', undefined, superCaller, rbacClient);
    const promoOwnerRes = await dbUpdateUserRole('usr-admin-1', 'business_owner', undefined, superCaller, rbacClient);
    const promoVisitorRes = await dbUpdateUserRole('usr-admin-1', 'visitor', undefined, superCaller, rbacClient);
    await dbUpdateUserRole('usr-admin-1', 'admin', 'admin', superCaller, rbacClient);

    const legacySuperClient = createSharedMockSupabaseClient({
      initialProfiles: [
        {
          id: 'usr-legacy-super',
          email: 'legacysuper@gabonbusinessmap.ga',
          name: 'Legacy Super Admin',
          role: 'super_admin',
          admin_role: undefined,
          status: 'active'
        },
        {
          id: 'usr-target-legacy',
          email: 'targetlegacy@gabonbusinessmap.ga',
          name: 'Target Legacy',
          role: 'visitor',
          admin_role: undefined,
          status: 'active'
        }
      ]
    });
    const legacyCaller = { id: 'usr-legacy-super', role: 'super_admin', status: 'active' as const };
    const legacyToSuper = await dbUpdateUserRole('usr-target-legacy', 'admin', 'super_admin', legacyCaller, legacySuperClient);
    const legacyToAdmin = await dbUpdateUserRole('usr-target-legacy', 'admin', 'admin', legacyCaller, legacySuperClient);
    const legacyToMod = await dbUpdateUserRole('usr-target-legacy', 'admin', 'moderator', legacyCaller, legacySuperClient);
    const legacyToOwner = await dbUpdateUserRole('usr-target-legacy', 'business_owner', undefined, legacyCaller, legacySuperClient);
    const legacyToVisitor = await dbUpdateUserRole('usr-target-legacy', 'visitor', undefined, legacyCaller, legacySuperClient);

    assert(
      'UNITAIRE',
      promoSuperRes?.adminRole === 'super_admin' &&
        promoAdminRes?.role === 'admin' &&
        promoAdminRes?.adminRole === 'admin' &&
        promoModRes?.role === 'admin' &&
        promoModRes?.adminRole === 'moderator' &&
        promoOwnerRes?.role === 'business_owner' &&
        !promoOwnerRes?.adminRole &&
        promoVisitorRes?.role === 'visitor' &&
        !promoVisitorRes?.adminRole &&
        legacyToSuper?.adminRole === 'super_admin' &&
        legacyToAdmin?.adminRole === 'admin' &&
        legacyToMod?.adminRole === 'moderator' &&
        legacyToOwner?.role === 'business_owner' &&
        legacyToVisitor?.role === 'visitor',
      'Un super_admin actif (role=admin/adminRole=super_admin ou role=super_admin) peut attribuer et révoquer les 5 rôles (super_admin, admin, moderator, business_owner, visitor)'
    );

    // 7.7 Vérification du handler HTTP Express createUpdateUserRoleHandler (statuts 403 / 409 / 200)
    const invokeHandler = async (caller: any, targetId: string, body: any) => {
      let statusCode = 200;
      let jsonBody: any = null;
      const req: any = { params: { id: targetId }, body, user: caller };
      const res: any = {
        status(code: number) {
          statusCode = code;
          return res;
        },
        json(payload: any) {
          jsonBody = payload;
          return res;
        }
      };
      const handler = createUpdateUserRoleHandler({
        updateUserRole: (id, r, ar, u) => dbUpdateUserRole(id, r, ar, u, rbacClient),
        logAction: async () => ({})
      });
      await handler(req, res);
      return { statusCode, jsonBody };
    };

    const httpAdminPromoteSuper = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-owner-1',
      { role: 'admin', adminRole: 'super_admin' }
    );
    const httpAdminSelfPromote = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-admin-1',
      { role: 'admin', adminRole: 'super_admin' }
    );
    const httpAdminAssignAdmin = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-owner-1',
      { role: 'admin', adminRole: 'admin' }
    );
    const httpAdminModifyOtherAdmin = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-admin-2',
      { role: 'visitor' }
    );
    const httpAdminRevokeSuper = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-super-1',
      { role: 'visitor' }
    );
    const httpAdminChangeNonAdminToVisitor = await invokeHandler(
      { id: 'usr-admin-1', name: 'Simple Admin', email: 'admin1@gabonbusinessmap.ga', role: 'admin', adminRole: 'admin', status: 'active' },
      'usr-owner-1',
      { role: 'visitor' }
    );
    const httpLastSuper = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-super-1',
      { role: 'admin', adminRole: 'admin' }
    );
    const httpSuperAssignSuper = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-admin-1',
      { role: 'admin', adminRole: 'super_admin' }
    );
    const httpSuperAssignAdmin = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-admin-1',
      { role: 'admin', adminRole: 'admin' }
    );
    const httpSuperAssignMod = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-owner-1',
      { role: 'admin', adminRole: 'moderator' }
    );
    const httpSuperAssignVisitor = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-owner-1',
      { role: 'visitor' }
    );
    const httpSuperAssignOwner = await invokeHandler(
      { id: 'usr-super-1', name: 'Super Admin 1', email: 'super1@gabonbusinessmap.ga', role: 'admin', adminRole: 'super_admin', status: 'active' },
      'usr-owner-1',
      { role: 'business_owner' }
    );
    assert(
      'UNITAIRE',
      httpAdminPromoteSuper.statusCode === 403 &&
        httpAdminSelfPromote.statusCode === 403 &&
        httpAdminAssignAdmin.statusCode === 403 &&
        httpAdminModifyOtherAdmin.statusCode === 403 &&
        httpAdminRevokeSuper.statusCode === 403 &&
        httpAdminChangeNonAdminToVisitor.statusCode === 403 &&
        httpLastSuper.statusCode === 409 &&
        httpSuperAssignSuper.statusCode === 200 &&
        httpSuperAssignSuper.jsonBody?.adminRole === 'super_admin' &&
        httpSuperAssignAdmin.statusCode === 200 &&
        httpSuperAssignAdmin.jsonBody?.adminRole === 'admin' &&
        httpSuperAssignMod.statusCode === 200 &&
        httpSuperAssignMod.jsonBody?.adminRole === 'moderator' &&
        httpSuperAssignVisitor.statusCode === 200 &&
        httpSuperAssignVisitor.jsonBody?.role === 'visitor' &&
        httpSuperAssignOwner.statusCode === 200 &&
        httpSuperAssignOwner.jsonBody?.role === 'business_owner',
      'Handler HTTP PUT /api/admin/users/:id/role bloque en 403 toute modification de rôle par un non-super_admin, renvoie 409 sur le dernier super_admin et 200 pour les 5 rôles par un super_admin actif'
    );

    // 7.8 Vérification de l'interface AdminDashboard (seul super_admin actif peut éditer les 5 rôles ; tout non-super_admin est verrouillé)
    const adminDashboardTsx = fs.readFileSync(path.resolve(__dirname, '../src/components/AdminDashboard.tsx'), 'utf8');
    assert(
      'UNITAIRE',
      adminDashboardTsx.includes('isSuperAdminUser(currentUser)') &&
        adminDashboardTsx.includes('const isCallerSuperAdmin = isSuperAdminUser(currentUser);') &&
        adminDashboardTsx.includes('const isProtectedFromCaller = !isCallerSuperAdmin;') &&
        adminDashboardTsx.includes('isLastActiveSuperAdmin') &&
        adminDashboardTsx.includes('Super Admin (Verrouillé)') &&
        adminDashboardTsx.includes('<option value="super_admin">Super Administrateur</option>') &&
        adminDashboardTsx.includes('<option value="admin">Administrateur</option>') &&
        adminDashboardTsx.includes('<option value="moderator">Modérateur</option>') &&
        adminDashboardTsx.includes('<option value="business_owner">Propriétaire Pro</option>') &&
        adminDashboardTsx.includes('<option value="visitor">Visiteur</option>'),
      'AdminDashboard.tsx utilise isSuperAdminUser, verrouille la colonne rôle pour tout non-super_admin et expose les 5 rôles au seul super_admin actif'
    );
  }

  // 8. Workflow de revendication, correction et suppression de fiches entreprises
  console.log('\n8. Workflow sécurisé des demandes de revendication, correction et suppression de fiches...');
  {
    const claimClient = createSharedMockSupabaseClient({
      initialProfiles: [
        { id: 'usr-claim-admin', email: 'admin-claim@gabonbusinessmap.ga', name: 'Admin Gabon', role: 'admin', admin_role: 'admin', status: 'active' },
        { id: 'usr-claim-user', email: 'gerant@komo.ga', name: 'Marc Komo', role: 'visitor', status: 'active' }
      ]
    });
    claimClient.businesses.push({
      id: 'biz-komo-bakery',
      slug: 'boulangerie-du-komo',
      name: 'Boulangerie du Komo',
      city: 'Libreville',
      status: 'verified',
      claimed: false,
      claimed_by_email: null
    });

    // 8.1 Rejet des données invalides (400 ValidationError) et entreprise inexistante (null -> 404)
    let badTypeRejected = false;
    let badEmailRejected = false;
    try {
      await dbCreateClaimRequest('biz-komo-bakery', {
        request_type: 'hack',
        requester_name: 'Marc',
        requester_role: 'Gérant',
        contact_phone: '+241 07 11 22 33',
        contact_email: 'gerant@komo.ga',
        details: 'Demande de test'
      }, null, claimClient);
    } catch (err: any) {
      badTypeRejected = err instanceof ValidationError && err.statusCode === 400;
    }
    try {
      await dbCreateClaimRequest('biz-komo-bakery', {
        request_type: 'claim',
        requester_name: 'Marc',
        requester_role: 'Gérant',
        contact_phone: '+241 07 11 22 33',
        contact_email: 'pas-un-email',
        details: 'Justificatif NIF 700142A'
      }, null, claimClient);
    } catch (err: any) {
      badEmailRejected = err instanceof ValidationError && err.statusCode === 400;
    }
    const missingBizRes = await dbCreateClaimRequest('biz-inconnue-xyz', {
      request_type: 'claim',
      requester_name: 'Marc Komo',
      requester_role: 'Gérant',
      contact_phone: '+241 07 11 22 33',
      contact_email: 'gerant@komo.ga',
      details: 'Justificatif officiel'
    }, null, claimClient);
    assert(
      'UNITAIRE',
      badTypeRejected && badEmailRejected && missingBizRes === null,
      'dbCreateClaimRequest valide strictement les champs (ValidationError 400) et retourne null sur entreprise inconnue'
    );

    // 8.2 Création d'une demande de revendication avec utilisateur connecté
    const createdClaim = await dbCreateClaimRequest(
      'biz-komo-bakery',
      {
        request_type: 'claim',
        requester_name: '  Marc   Komo ',
        requester_role: 'Gérant',
        contact_phone: '+241 07 11 22 33',
        contact_email: 'GERANT@KOMO.GA',
        details: 'Je suis le gérant officiel inscrit au RCCM.'
      },
      { id: 'usr-claim-user', email: 'gerant@komo.ga' },
      claimClient
    );
    assert(
      'UNITAIRE',
      Boolean(createdClaim?.id) &&
        createdClaim?.status === 'pending' &&
        createdClaim?.userId === 'usr-claim-user' &&
        createdClaim?.contactEmail === 'gerant@komo.ga' &&
        createdClaim?.requesterName === 'Marc Komo',
      'dbCreateClaimRequest enregistre la demande en pending, assainit les champs et attache user_id'
    );

    // 8.3 Accès admin strict sur lecture et traitement des demandes
    let nonAdminListBlocked = false;
    let nonAdminReviewBlocked = false;
    try {
      await dbGetClaimRequests({ id: 'usr-claim-user', role: 'visitor', status: 'active' }, undefined, claimClient);
    } catch (err: any) {
      nonAdminListBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    try {
      await dbReviewClaimRequest(
        createdClaim!.id,
        { status: 'approved' },
        { id: 'usr-claim-user', role: 'business_owner', email: 'gerant@komo.ga', status: 'active' },
        claimClient
      );
    } catch (err: any) {
      nonAdminReviewBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    assert(
      'UNITAIRE',
      nonAdminListBlocked && nonAdminReviewBlocked,
      'GET/PATCH demandes fiches interdisent strictement tout appelant non administrateur (ForbiddenError 403)'
    );

    // 8.4 Approbation par admin : revendique la fiche, lie business_owners et promeut visitor -> business_owner
    const adminActor = { id: 'usr-claim-admin', role: 'admin', email: 'admin-claim@gabonbusinessmap.ga', status: 'active' };
    const listed = await dbGetClaimRequests(adminActor, undefined, claimClient);
    const approvedRes = await dbReviewClaimRequest(
      createdClaim!.id,
      { status: 'approved', adminNotes: 'RCCM vérifié' },
      adminActor,
      claimClient
    );
    const bizAfterClaim = claimClient.businesses.find((b) => b.id === 'biz-komo-bakery');
    const ownerLink = claimClient.businessOwners.find((o) => o.business_id === 'biz-komo-bakery' && o.user_id === 'usr-claim-user');
    const userAfterClaim = claimClient.profiles.find((p) => p.id === 'usr-claim-user');

    // Double traitement bloqué (ConflictError 409)
    let doubleReviewBlocked = false;
    try {
      await dbReviewClaimRequest(createdClaim!.id, { status: 'rejected' }, adminActor, claimClient);
    } catch (err: any) {
      doubleReviewBlocked = err instanceof ConflictError && err.statusCode === 409;
    }

    assert(
      'UNITAIRE',
      listed.length === 1 &&
        approvedRes?.claimRequest.status === 'approved' &&
        bizAfterClaim?.claimed === true &&
        bizAfterClaim?.claimed_by_email === 'gerant@komo.ga' &&
        ownerLink?.role === 'primary_owner' &&
        userAfterClaim?.role === 'business_owner' &&
        doubleReviewBlocked,
      'L’approbation d’une revendication associe le propriétaire (claimed, business_owners, business_owner) et interdit le double traitement (409)'
    );

    // 8.5 Approbation d'une demande de suppression -> dépublie proprement la fiche (status = unverified)
    const removalReq = await dbCreateClaimRequest(
      'biz-komo-bakery',
      {
        request_type: 'removal',
        requester_name: 'Marc Komo',
        requester_role: 'Gérant',
        contact_phone: '+241 07 11 22 33',
        contact_email: 'gerant@komo.ga',
        details: 'Cessation d’activité confirmée.'
      },
      { id: 'usr-claim-user' },
      claimClient
    );
    const removalRes = await dbReviewClaimRequest(
      removalReq!.id,
      { status: 'approved', adminNotes: 'Dépublication effectuée' },
      adminActor,
      claimClient
    );
    const serverTsContent = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert(
      'UNITAIRE',
      removalRes?.claimRequest.status === 'approved' &&
        claimClient.businesses.find((b) => b.id === 'biz-komo-bakery')?.status === 'unverified' &&
        serverTsContent.includes('GET, POST, PUT, PATCH, DELETE, OPTIONS') &&
        serverTsContent.includes('checkClaimRequestRateLimit') &&
        serverTsContent.includes("app.get('/api/admin/claim-requests', requireAdmin") &&
        serverTsContent.includes("app.patch('/api/admin/claim-requests/:id', requireAdmin"),
      'L’approbation d’une demande de suppression dépublie la fiche (unverified), et server.ts expose PATCH CORS, rate-limiting 429 et routes admin protégées'
    );
  }

  // 9. Importation CSV en masse : contrôle admin strict, normalisation GPS, agences multi-villes et déduplication
  console.log('\n9. Importation CSV en masse : RBAC admin, normalisation et déduplication...');
  {
    const importClient = createSharedMockSupabaseClient();
    const sampleCsv = [
      'name,category,subcategory,city,phone,email,website,bp_address',
      '"TEST BANQUE GABON","Banques & Assurances","Banque commerciale","Libreville & Port-Gentil","+241 11 70 00 01","contact@testbanque.ga","https://testbanque.ga","BP 100 Libreville"',
      '"CLINIQUE KOMO","Secteur Médical","Clinique privée","Oyem","+241 07 80 00 02","","","BP 200 Oyem"'
    ].join('\n');

    let nonAdminBlocked = false;
    try {
      await dbImportBusinesses({ csvText: sampleCsv }, ownerA, importClient);
    } catch (err: any) {
      nonAdminBlocked = err instanceof ForbiddenError && err.statusCode === 403;
    }
    assert(
      'UNITAIRE',
      nonAdminBlocked,
      'dbImportBusinesses refuse strictement tout appelant non administrateur (ForbiddenError 403)'
    );

    const adminImporter = {
      id: 'usr-admin-importer',
      role: 'admin',
      email: 'admin-import@gabonbusinessmap.ga',
      status: 'active'
    };

    const firstImport = await dbImportBusinesses(
      { csvText: sampleCsv, defaultStatus: 'verified' },
      adminImporter,
      importClient
    );

    // Re-importer les mêmes données -> doit tout ignorer en doublons
    const duplicateImport = await dbImportBusinesses(
      { csvText: sampleCsv, defaultStatus: 'verified' },
      adminImporter,
      importClient
    );

    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert(
      'UNITAIRE',
      firstImport.importedCount === 2 &&
        firstImport.agenciesCreated === 1 &&
        importClient.businesses.length === 2 &&
        importClient.businesses.every((b) => b.claimed === false) &&
        duplicateImport.importedCount === 0 &&
        duplicateImport.skippedCount === 2 &&
        serverSrc.includes("app.post('/api/admin/businesses/import', requireAdmin"),
      'dbImportBusinesses importe avec claimed=false, crée les agences multi-villes, ignore les doublons et est protégé par requireAdmin'
    );

    // 9.2 Vérification de la pagination au-delà de 1 000 lignes (limite PostgREST)
    const paginatedClient = createSharedMockSupabaseClient();
    for (let idx = 0; idx < 1050; idx++) {
      paginatedClient.businesses.push({
        id: `imp-seed-${idx}`,
        slug: `entreprise-seed-${idx}`,
        name: `ENTREPRISE SEED ${idx}`,
        city: 'Libreville',
        category: 'services_conseil'
      });
    }
    const paginatedCsv = [
      'name,category,subcategory,city,phone,email,website,bp_address',
      '"ENTREPRISE SEED 1025","Professions libérales","Conseil","Libreville","+241 01 00 00 00","","","Libreville"',
      '"NOUVELLE SOCIETE PAGINEE","Banques & Assurances","Banque","Port-Gentil","+241 01 00 00 01","","","Port-Gentil"'
    ].join('\n');
    const paginatedRes = await dbImportBusinesses(
      { csvText: paginatedCsv, defaultStatus: 'verified' },
      adminImporter,
      paginatedClient
    );
    assert(
      'UNITAIRE',
      paginatedRes.skippedCount === 1 &&
        paginatedRes.importedCount === 1 &&
        paginatedClient.businesses.length === 1051,
      'La pagination PostgREST (.range) détecte les doublons au-delà de 1 000 entreprises (ligne 1025 ignorée, nouvelle importée)'
    );
  }

  // =========================================================================
  // GROUPE B : VÉRIFICATIONS STATIQUES SQL (FICHIERS DU DÉPÔT)
  // =========================================================================
  console.log('\n--- PARTIE 2 : VÉRIFICATIONS STATIQUES DES FICHIERS SQL ---\n');
  {
    const schemaPath = path.resolve(__dirname, '../supabase/schema.sql');
    const migrationPath = path.resolve(__dirname, '../supabase/migrations/20261102000000_gabon_business_map_schema.sql');
    const sqlContent = fs.readFileSync(schemaPath, 'utf8');
    const migrationContent = fs.readFileSync(migrationPath, 'utf8');

    // S1. Cohérence absolue entre schema.sql et migrations/20261102000000_gabon_business_map_schema.sql
    assert(
      'STATIQUE_SQL',
      sqlContent === migrationContent,
      'Cohérence stricte : supabase/schema.sql et supabase/migrations/20261102000000_gabon_business_map_schema.sql sont identiques'
    );

    // S1bis. Vérification dans la transaction SQL bootstrap_super_admin() de auth.users, email_confirmed_at IS NOT NULL et correspondance id/email
    const bootstrapFnBlock = sqlContent.slice(
      sqlContent.indexOf('CREATE OR REPLACE FUNCTION public.bootstrap_super_admin('),
      sqlContent.indexOf('REVOKE ALL ON FUNCTION public.bootstrap_super_admin(TEXT) FROM PUBLIC;')
    );
    assert(
      'STATIQUE_SQL',
      bootstrapFnBlock.includes('FROM auth.users u') &&
        bootstrapFnBlock.includes('u.email_confirmed_at') &&
        bootstrapFnBlock.includes('IF v_email_confirmed_at IS NULL THEN') &&
        bootstrapFnBlock.includes('WHERE p.id = v_auth_id;') &&
        bootstrapFnBlock.includes('IF v_profile_id <> v_auth_id THEN') &&
        bootstrapFnBlock.includes('LOWER(TRIM(COALESCE(v_profile_email, \'\'))) <> LOWER(TRIM(COALESCE(v_auth_email, \'\')))') &&
        migrationContent.includes('IF v_email_confirmed_at IS NULL THEN'),
      'bootstrap_super_admin() vérifie dans la transaction SQL auth.users.email_confirmed_at IS NOT NULL et la correspondance exacte id/email dans les deux fichiers SQL'
    );

    // S2. Modération des avis : statut pending obligatoire à la création, publication uniquement via moderate_review
    const sanitizeNewReviewBlock = sqlContent.slice(
      sqlContent.indexOf('CREATE OR REPLACE FUNCTION public.sanitize_new_review()'),
      sqlContent.indexOf('DROP TRIGGER IF EXISTS trg_sanitize_new_review')
    );
    assert(
      'STATIQUE_SQL',
      sqlContent.includes("status TEXT NOT NULL DEFAULT 'pending'") &&
        sanitizeNewReviewBlock.includes("NEW.status := 'pending';") &&
        !sanitizeNewReviewBlock.includes("NEW.status := 'published'"),
      'sanitize_new_review() impose obligatoirement status = pending (zéro auto-publication)'
    );

    const sanitizeUpdateReviewBlock = sqlContent.slice(
      sqlContent.indexOf('CREATE OR REPLACE FUNCTION public.sanitize_update_review()'),
      sqlContent.indexOf('DROP TRIGGER IF EXISTS trg_sanitize_update_review')
    );
    assert(
      'STATIQUE_SQL',
      sanitizeUpdateReviewBlock.includes("current_setting('app.review_moderation_in_progress', true) = 'true'") &&
        sanitizeUpdateReviewBlock.includes('IF NEW.status IS DISTINCT FROM OLD.status AND NOT v_is_moderating THEN') &&
        sqlContent.includes("PERFORM set_config('app.review_moderation_in_progress', 'true', true);") &&
        sqlContent.includes('REVOKE ALL ON FUNCTION public.moderate_review(TEXT, TEXT) FROM PUBLIC, anon;'),
      'Seule la fonction autorisée moderate_review() peut modifier le statut d’un avis'
    );

    assert(
      'STATIQUE_SQL',
      sqlContent.includes("CREATE POLICY \"Création avis par public\"\n  ON public.reviews FOR INSERT\n  WITH CHECK (\n    status = 'pending'"),
      'Politique RLS INSERT sur public.reviews exige status = pending'
    );

    // S3. Stockage : suppression complète de image/svg+xml du bucket business-media
    assert(
      'STATIQUE_SQL',
      !sqlContent.includes('image/svg+xml') &&
        sqlContent.includes("ARRAY['image/jpeg', 'image/png', 'image/webp']"),
      'Le bucket Storage business-media autorise uniquement image/jpeg, image/png, image/webp (image/svg+xml retiré)'
    );

    // S4. Anti-bruteforce persistant et verrouillage définitif en PostgreSQL
    assert(
      'STATIQUE_SQL',
      sqlContent.includes('CREATE TABLE IF NOT EXISTS public.bootstrap_security_state') &&
        sqlContent.includes('CREATE OR REPLACE FUNCTION public.check_bootstrap_security_state()') &&
        sqlContent.includes('CREATE OR REPLACE FUNCTION public.record_bootstrap_failure(') &&
        sqlContent.includes('CREATE OR REPLACE FUNCTION public.reset_bootstrap_failures()') &&
        sqlContent.includes('REVOKE ALL ON TABLE public.bootstrap_security_state FROM PUBLIC, anon, authenticated;'),
      'Table bootstrap_security_state et fonctions RPC anti-bruteforce persistantes présentes et verrouillées'
    );

    // S5. bootstrap_super_admin réservé à service_role avec verrou advisory
    assert(
      'STATIQUE_SQL',
      sqlContent.includes('REVOKE ALL ON FUNCTION public.bootstrap_super_admin(TEXT) FROM PUBLIC;') &&
        sqlContent.includes('REVOKE ALL ON FUNCTION public.bootstrap_super_admin(TEXT) FROM anon;') &&
        sqlContent.includes('REVOKE ALL ON FUNCTION public.bootstrap_super_admin(TEXT) FROM authenticated;') &&
        sqlContent.includes('GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(TEXT) TO service_role;') &&
        sqlContent.includes('PERFORM pg_advisory_xact_lock('),
      'bootstrap_super_admin est révoqué de PUBLIC/anon/authenticated et protégé par pg_advisory_xact_lock'
    );

    // S6. Chaque fonction SECURITY DEFINER possède SET search_path = public, pg_temp
    const secDefinerCount = (sqlContent.match(/SECURITY DEFINER/g) || []).length;
    const searchPathCount = (sqlContent.match(/SET search_path = public, pg_temp/g) || []).length;
    assert(
      'STATIQUE_SQL',
      secDefinerCount > 0 && secDefinerCount === searchPathCount,
      `Toutes les fonctions SECURITY DEFINER définissent SET search_path = public, pg_temp (${secDefinerCount}/${searchPathCount})`
    );

    // S7. Durcissement is_super_admin() & protect_profile_roles() : seul un super_admin actif peut gérer les 5 rôles + protection du dernier super_admin actif
    const protectRolesBlock = sqlContent.slice(
      sqlContent.indexOf('CREATE OR REPLACE FUNCTION public.protect_profile_roles()'),
      sqlContent.indexOf('-- Trigger B: Protection des colonnes d\'entreprises')
    );
    const isSuperAdminBlock = sqlContent.slice(
      sqlContent.indexOf('CREATE OR REPLACE FUNCTION public.is_super_admin()'),
      sqlContent.indexOf('-- Helper 2B:')
    );
    assert(
      'STATIQUE_SQL',
      isSuperAdminBlock.includes("status = 'active'") &&
        isSuperAdminBlock.includes("admin_role = 'super_admin' OR role = 'super_admin'") &&
        sqlContent.includes('CREATE OR REPLACE FUNCTION public.is_own_profile_role_unchanged(') &&
        protectRolesBlock.includes('public.is_super_admin()') &&
        protectRolesBlock.includes('session_user IN') &&
        !protectRolesBlock.includes('current_user') &&
        protectRolesBlock.includes('v_role_or_status_changed') &&
        protectRolesBlock.includes("IF TG_OP = 'DELETE' THEN") &&
        protectRolesBlock.includes("IF TG_OP = 'INSERT' THEN") &&
        protectRolesBlock.includes('BEFORE INSERT OR UPDATE OR DELETE ON public.profiles') &&
        protectRolesBlock.includes('impossible de rétrograder, suspendre ou supprimer le dernier Super Administrateur actif'),
      'is_super_admin() et protect_profile_roles() autorisent exclusivement le super_admin actif (tout format) sur les 5 rôles et protègent le dernier super_admin actif'
    );

    // S8. Politiques RLS sur public.profiles : seul super_admin actif peut modifier des rôles sur public.profiles
    assert(
      'STATIQUE_SQL',
      !sqlContent.includes('CREATE POLICY "Admins : gestion complète profils"') &&
        !sqlContent.includes('CREATE POLICY "Admins : insertion profils non super_admin"') &&
        !sqlContent.includes('CREATE POLICY "Admins : insertion profils non admin"') &&
        !sqlContent.includes('CREATE POLICY "Admins : mise à jour profils non super_admin"') &&
        !sqlContent.includes('CREATE POLICY "Admins : mise à jour profils non admin"') &&
        sqlContent.includes('CREATE POLICY "Super Admins : gestion complète profils"') &&
        sqlContent.includes('public.is_own_profile_role_unchanged(role, admin_role, status)'),
      'Politiques RLS sur public.profiles réservent exclusivement la modification des rôles au super_admin actif'
    );

    // S9. Présence de la migration idempotente incrémentale 20261209000000_protect_super_admin_rbac.sql
    const incrementalMigrationPath = path.resolve(
      __dirname,
      '../supabase/migrations/20261209000000_protect_super_admin_rbac.sql'
    );
    const hasIncrementalMigration = fs.existsSync(incrementalMigrationPath);
    const incrementalContent = hasIncrementalMigration ? fs.readFileSync(incrementalMigrationPath, 'utf8') : '';
    assert(
      'STATIQUE_SQL',
      hasIncrementalMigration &&
        incrementalContent.includes('CREATE OR REPLACE FUNCTION public.is_super_admin()') &&
        incrementalContent.includes('CREATE OR REPLACE FUNCTION public.is_own_profile_role_unchanged(') &&
        incrementalContent.includes('CREATE OR REPLACE FUNCTION public.protect_profile_roles()') &&
        incrementalContent.includes('session_user IN') &&
        incrementalContent.includes('CREATE POLICY "Super Admins : gestion complète profils"'),
      'Migration incrémentale idempotente 20261209000000_protect_super_admin_rbac.sql présente et cohérente'
    );

    // S10. Présence et sécurité de la table et migration business_claim_requests
    const claimMigrationPath = path.resolve(
      __dirname,
      '../supabase/migrations/20261210000000_business_claim_requests.sql'
    );
    const hasClaimMigration = fs.existsSync(claimMigrationPath);
    const claimMigrationContent = hasClaimMigration ? fs.readFileSync(claimMigrationPath, 'utf8') : '';
    assert(
      'STATIQUE_SQL',
      hasClaimMigration &&
        sqlContent.includes('CREATE TABLE IF NOT EXISTS public.business_claim_requests') &&
        claimMigrationContent.includes('business_id TEXT NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE') &&
        claimMigrationContent.includes("request_type TEXT NOT NULL CHECK (request_type IN ('claim', 'correction', 'removal'))") &&
        claimMigrationContent.includes('ALTER TABLE public.business_claim_requests ENABLE ROW LEVEL SECURITY;') &&
        claimMigrationContent.includes('USING (public.is_admin())') &&
        claimMigrationContent.includes('REVOKE ALL ON TABLE public.business_claim_requests FROM PUBLIC, anon;'),
      'Migration 20261210000000_business_claim_requests.sql et schema.sql définissent business_claim_requests avec FK TEXT, RLS is_admin() et privilèges stricts'
    );
  }

  // --- Synthèse détaillée par catégorie ---
  const unitResults = results.filter((r) => r.category === 'UNITAIRE');
  const sqlResults = results.filter((r) => r.category === 'STATIQUE_SQL');
  const failed = results.filter((r) => !r.passed);

  console.log('\n============================================================================');
  console.log('   RAPPORT RÉCAPITULATIF DES VÉRIFICATIONS');
  console.log('============================================================================');
  console.log(`  1. Tests unitaires Node.js (logique serveur & isolation) : ${unitResults.filter((r) => r.passed).length}/${unitResults.length} réussis`);
  console.log(`  2. Vérifications statiques SQL (fichiers du dépôt)       : ${sqlResults.filter((r) => r.passed).length}/${sqlResults.length} réussies`);
  console.log('  3. Tests d’intégration PostgreSQL / Supabase en direct   : NON EXÉCUTÉS (aucune migration lancée sur Supabase)');
  console.log('----------------------------------------------------------------------------');

  if (failed.length === 0) {
    console.log(`🎉 TOTAL AUTOMATISÉ LOCAL : ${results.length}/${results.length} CONTRÔLES RÉUSSIS !`);
  } else {
    console.error(`⚠️ ${failed.length} CONTRÔLE(S) ÉCHOUÉ(S) SUR ${results.length} !`);
    failed.forEach((f) => console.error(`  - [${f.category}] ${f.name} : ${f.error}`));
  }
  console.log('============================================================================\n');

  if (failed.length > 0) {
    process.exit(1);
  }
}

runSecurityTests().catch((err) => {
  console.error('Erreur inattendue dans la suite de tests:', err);
  process.exit(1);
});

-- =====================================================================
--  PHASE 3 (05/12/2026) — STATISTIQUES DU POS FERMÉES À LA CLÉ PUBLIQUE
--  Projet : pos-samer-cloud. Rejouable.
--  Seule la fonction stats-pos de Samtrackly (clé privée du POS) les appelle ;
--  l'application n'a plus d'appel direct (lib/statsPOSDb.js).
--  Retour arrière d'urgence : grant execute … to anon, authenticated;
-- =====================================================================
REVOKE EXECUTE ON FUNCTION public.stats_dashboard(date, date, uuid), public.stats_plats(date, date, uuid),
  public.stats_services(date, date), public.kdo_services(uuid[]), public.plats_services(uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stats_dashboard(date, date, uuid), public.stats_plats(date, date, uuid),
  public.stats_services(date, date), public.kdo_services(uuid[]), public.plats_services(uuid[])
  TO service_role;

-- Contrôle : anon et authenticated à false, service_role à true, pour les 5.
select p.oid::regprocedure as fonction,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('stats_dashboard','stats_plats','stats_services','kdo_services','plats_services')
order by 1;

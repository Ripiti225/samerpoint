// =====================================================================
//  Supabase Edge Function : stats-pos
//
//  Statistiques du cloud POS pour les personnes CONNECTÉES à Samtrackly.
//
//  Avant : l'application appelait les 5 fonctions de statistiques du POS
//  (stats_dashboard, stats_plats, stats_services, kdo_services,
//  plats_services) avec la clé PUBLIQUE du POS. Quiconque avait extrait
//  cette clé pouvait lire les ventes, les plats et le chiffre par caissier.
//
//  Maintenant : l'application envoie le jeton de la personne (session
//  serveur, lib/sessionServeur.js) ; on vérifie que c'est un vrai compte
//  Samtrackly, puis on appelle la statistique demandée avec la clé PRIVÉE du
//  POS, qui ne quitte jamais le serveur. Seules ces 5 fonctions et leurs
//  paramètres passent (lib/statsPOSRequete.js, testé).
//
//  Corps : { fonction, params } → { donnees } ou { erreur, code? }.
//  Secrets (projet Samtrackly) : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (fournis),
//  POS_URL, POS_CLE_SERVICE (déjà là pour publier-notes-pos et import-contacts-pos).
//  Déploiement : npx supabase functions deploy stats-pos --project-ref wlwotzxnzowbkbfcpnyi
//
//  Étape suivante (phase 3, quand cette version de l'application est partout) :
//  fermer les 5 fonctions à la clé publique dans pos-samer-cloud —
//    REVOKE EXECUTE ON FUNCTION public.stats_dashboard(date, date, uuid), public.stats_plats(date, date, uuid),
//      public.stats_services(date, date), public.kdo_services(uuid[]), public.plats_services(uuid[])
//      FROM PUBLIC, anon, authenticated;
//    GRANT EXECUTE ON FUNCTION … (les mêmes) TO service_role;
//  puis retirer l'ancien chemin direct de lib/statsPOSDb.js et la clé écrite en clair.
// =====================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { validerRequeteStats } from '../../../lib/statsPOSRequete.js'

const sansStockage = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sansStockage)
const pos = createClient(Deno.env.get('POS_URL')!, Deno.env.get('POS_CLE_SERVICE')!, sansStockage)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } })

/** Un vrai compte connecté : la clé publique est aussi un jeton valide pour la passerelle, pas pour nous. */
async function personneConnectee(req: Request): Promise<boolean> {
  const jeton = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (!jeton) return false
  const { data, error } = await admin.auth.getUser(jeton)
  return !error && Boolean(data?.user?.id)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ erreur: 'Méthode non permise.' }, 405)

  try {
    if (!(await personneConnectee(req))) {
      return json({ erreur: 'Session expirée : reconnectez-vous avec votre code.', code: 'session' }, 401)
    }
    const requete = validerRequeteStats(await req.json().catch(() => null))
    if (!requete.ok) return json({ erreur: requete.erreur }, 400)

    const { data, error } = await pos.rpc(requete.fonction, requete.params)
    if (error) {
      // Mêmes codes que l'appel direct (lib/statsPOSDb.js) : fonction absente, calcul trop long.
      return json({ erreur: error.message, code: error.code ?? null }, error.code === 'PGRST202' ? 404 : 502)
    }
    return json({ donnees: data })
  } catch (e) {
    return json({ erreur: e instanceof Error ? e.message : 'POS injoignable' }, 500)
  }
})

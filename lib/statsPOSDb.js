// ──────────────────────────────────────────────────────────────────────────────
// Lecture des statistiques du POS (projet Supabase « pos-samer-cloud », séparé
// de Samtrackly) : stats_dashboard, stats_plats, stats_services, kdo_services,
// plats_services (fichiers pos_cloud_*.sql).
//
// Sécurité (phase 3, 05/12/2026) : ces fonctions sont fermées à la clé publique
// du POS. Tout passe par la fonction `stats-pos` de Samtrackly, qui vérifie le
// compte connecté (session serveur, lib/sessionServeur.js) et appelle le POS
// avec sa clé privée (supabase/functions/stats-pos). Sans session : message
// « reconnectez-vous avec votre code » (lib/statsPOSReponse.js).
// Mise en forme : lib/statsPOS.js
// ──────────────────────────────────────────────────────────────────────────────

import { jetonCourant } from './sessionServeur'
import { SANS_SESSION, reponseStatsPOS } from './statsPOSReponse'
import { SUPABASE_CLE_PUBLIQUE, SUPABASE_URL } from './supabaseConfig'

export { POS_NON_INSTALLE } from './statsPOSReponse'

async function appelerPOS(fonction, params) {
  const jeton = await jetonCourant().catch(() => null)
  if (!jeton) return { erreur: SANS_SESSION }
  const res = await fetch(`${SUPABASE_URL}/functions/v1/stats-pos`, {
    method: 'POST',
    headers: { apikey: SUPABASE_CLE_PUBLIQUE, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fonction, params }),
  })
  const corps = await res.json().catch(() => null)
  return reponseStatsPOS(res.status, corps)
}

/**
 * Commandes payées et montant par service de caisse (shift d'un caissier) :
 * { [serviceId]: { nb, ca } }. Sert au ticket moyen de la note des caissiers.
 * Renvoie {} si la fonction n'est pas encore installée (le bonus reste neutre).
 */
export async function chargerVentesParService({ debut, fin }) {
  try {
    const r = await appelerPOS('stats_services', { p_debut: debut, p_fin: fin })
    if (r.erreur) return { parService: {}, erreur: r.erreur }
    return { parService: Object.fromEntries((r.donnees || []).map(x => [x.s, { nb: Number(x.nb) || 0, ca: Number(x.ca) || 0, caissierPos: x.u || null }])) }
  } catch (e) {
    return { parService: {}, erreur: e?.message || 'POS injoignable' }
  }
}

/**
 * Commandes offertes (KDO) de plusieurs services de caisse, avec produits et
 * motif (pos_cloud_kdo_services.sql). Mise en forme : lib/kdoPOS.js.
 * Renvoie { lignes } ou { lignes: [], erreur } (POS_NON_INSTALLE si absente).
 */
export async function chargerKdoServices(serviceIds) {
  const ids = [...new Set((serviceIds || []).filter(Boolean))]
  if (ids.length === 0) return { lignes: [] }
  try {
    const r = await appelerPOS('kdo_services', { p_services: ids })
    if (r.erreur) return { lignes: [], erreur: r.erreur }
    return { lignes: r.donnees || [] }
  } catch (e) {
    return { lignes: [], erreur: e?.message || 'POS injoignable' }
  }
}

/**
 * Plats vendus par service de caisse (pos_cloud_plats_services.sql) :
 * { parService: { [serviceId]: [{ nom, qte, supplement }] } } ou
 * { parService: {}, erreur } (POS_NON_INSTALLE si la fonction manque).
 */
export async function chargerPlatsServices(serviceIds) {
  const ids = [...new Set((serviceIds || []).filter(Boolean))]
  if (ids.length === 0) return { parService: {} }
  try {
    const r = await appelerPOS('plats_services', { p_services: ids })
    if (r.erreur) return { parService: {}, erreur: r.erreur }
    const parService = {}
    for (const x of r.donnees || []) {
      const liste = parService[x.s] || []
      parService[x.s] = [...liste, { nom: x.nom, qte: Number(x.qte) || 0, supplement: !!x.supplement }]
    }
    return { parService }
  } catch (e) {
    return { parService: {}, erreur: e?.message || 'POS injoignable' }
  }
}

/**
 * Tous les plats actifs de la carte avec leurs ventes de la période (0 si
 * rien), les moins vendus d'abord (pos_cloud_stats_plats.sql) :
 * { plats: [{ nom, categorie, prix, qte, ca }] } ou { plats: null, erreur }.
 */
export async function chargerPlatsPOS({ debut, fin, restaurantId = null }) {
  try {
    const r = await appelerPOS('stats_plats', { p_debut: debut, p_fin: fin, p_restaurant: restaurantId })
    if (r.erreur) return { plats: null, erreur: r.erreur }
    return { plats: (r.donnees || []).map(x => ({ nom: x.nom, categorie: x.categorie || '', prix: Number(x.prix) || 0, qte: Number(x.qte) || 0, ca: Number(x.ca) || 0 })) }
  } catch (e) {
    return { plats: null, erreur: e?.message || 'POS injoignable' }
  }
}

/**
 * Statistiques du POS sur une période (dates AAAA-MM-JJ, journées de 6 h à 6 h).
 * restaurantId : id Samtrackly, ou null pour tous les restaurants.
 * Renvoie { stats } ou { erreur } (POS_NON_INSTALLE si la fonction manque).
 */
export async function chargerStatsPOS({ debut, fin, restaurantId = null }) {
  try {
    const r = await appelerPOS('stats_dashboard', { p_debut: debut, p_fin: fin, p_restaurant: restaurantId })
    if (r.erreur) return { erreur: r.erreur }
    return { stats: r.donnees }
  } catch (e) {
    return { erreur: e?.message || 'POS injoignable' }
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Statistiques du POS : règles des requêtes acceptées par la fonction serveur
// `stats-pos` (supabase/functions/stats-pos). Fonctions pures, testées
// (lib/statsPOSRequete.test.mjs), partagées par l'application et le serveur.
//
// Seules ces 5 fonctions du cloud POS peuvent être appelées, avec ces
// paramètres-là et rien d'autre : le serveur les appelle avec la clé privée
// du POS, il ne doit donc rien laisser passer d'inattendu.
// ──────────────────────────────────────────────────────────────────────────────

const DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Assez pour un mois de services de caisse sur tous les sites. */
export const MAX_SERVICES = 2000

const date = (v) => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
const restaurant = (v) => v === null || (typeof v === 'string' && UUID.test(v))
const services = (v) => Array.isArray(v) && v.length > 0 && v.length <= MAX_SERVICES && v.every((x) => typeof x === 'string' && UUID.test(x))

/** Paramètres attendus par fonction (nom → validateur). */
export const FONCTIONS_STATS_POS = {
  stats_dashboard: { p_debut: date, p_fin: date, p_restaurant: restaurant },
  stats_plats: { p_debut: date, p_fin: date, p_restaurant: restaurant },
  stats_services: { p_debut: date, p_fin: date },
  kdo_services: { p_services: services },
  plats_services: { p_services: services },
}

/**
 * Vérifie une requête { fonction, params }.
 * → { ok: true, fonction, params } ou { ok: false, erreur }.
 */
export function validerRequeteStats(corps) {
  if (!corps || typeof corps !== 'object') return { ok: false, erreur: 'Requête illisible.' }
  const { fonction, params } = corps
  const regles = Object.prototype.hasOwnProperty.call(FONCTIONS_STATS_POS, fonction) ? FONCTIONS_STATS_POS[fonction] : null
  if (!regles) return { ok: false, erreur: 'Statistique inconnue.' }
  if (!params || typeof params !== 'object' || Array.isArray(params)) return { ok: false, erreur: 'Paramètres manquants.' }
  const attendus = Object.keys(regles)
  if (Object.keys(params).some((cle) => !attendus.includes(cle))) return { ok: false, erreur: 'Paramètre inattendu.' }
  for (const cle of attendus) {
    const valeur = cle === 'p_restaurant' ? (params[cle] ?? null) : params[cle]
    if (!regles[cle](valeur)) return { ok: false, erreur: `Paramètre invalide : ${cle}.` }
  }
  const propres = Object.fromEntries(attendus.map((cle) => [cle, cle === 'p_restaurant' ? (params[cle] ?? null) : params[cle]]))
  return { ok: true, fonction, params: propres }
}

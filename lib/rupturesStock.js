// ──────────────────────────────────────────────────────────────────────────────
// Ruptures de stock : produits à 0 depuis plus de 48 h dans l'inventaire.
// La détection se fait en base (fonction ruptures_stock, supabase_ruptures_stock.sql) ;
// ici, la mise en forme : durée lisible, regroupement par restaurant, textes.
// Logique pure. Tests : lib/rupturesStock.test.mjs
// Conception : docs/superpowers/specs/2026-11-29-ruptures-stock-design.md
// ──────────────────────────────────────────────────────────────────────────────

export const HEURES_RUPTURE = 48
export const JOURS_HISTORIQUE = 30

const HEURE_MS = 3600000

/** Heures écoulées depuis `depuis` (ISO), arrondies vers le bas. */
export function heuresDepuis(depuis, maintenant = new Date()) {
  const t = Date.parse(depuis)
  if (Number.isNaN(t)) return 0
  return Math.max(0, Math.floor((maintenant.getTime() - t) / HEURE_MS))
}

/** « depuis 56 h » sous 3 jours, puis « depuis 4 jours ». */
export function libelleDepuis(depuis, maintenant = new Date()) {
  const h = heuresDepuis(depuis, maintenant)
  if (h < 72) return `depuis ${h} h`
  return `depuis ${Math.floor(h / 24)} jours`
}

/**
 * Regroupe les ruptures par restaurant, restaurants dans l'ordre alphabétique,
 * produits du plus ancien au plus récent.
 * @param {{restaurant_id:string, produit_id:string, produit_nom:string, depuis:string}[]} ruptures
 * @param {{id:string, nom:string}[]} restaurants
 * @returns {{restaurant:{id:string, nom:string}, produits:object[]}[]}
 */
export function regrouperParRestaurant(ruptures = [], restaurants = []) {
  const noms = Object.fromEntries(restaurants.map(r => [r.id, r]))
  const groupes = {}
  for (const r of ruptures) {
    if (!r?.restaurant_id || !r.produit_id) continue
    const resto = noms[r.restaurant_id] || { id: r.restaurant_id, nom: 'Restaurant' }
    groupes[r.restaurant_id] = groupes[r.restaurant_id] || { restaurant: resto, produits: [] }
    groupes[r.restaurant_id].produits = [...groupes[r.restaurant_id].produits, r]
  }
  return Object.values(groupes)
    .map(g => ({ ...g, produits: [...g.produits].sort((a, b) => String(a.depuis).localeCompare(String(b.depuis))) }))
    .sort((a, b) => String(a.restaurant.nom).trim().localeCompare(String(b.restaurant.nom).trim(), 'fr'))
}

/** Ruptures d'un seul restaurant, ou toutes si `restaurantId` est vide. */
export function filtrerRestaurant(ruptures = [], restaurantId = null) {
  return restaurantId ? ruptures.filter(r => r.restaurant_id === restaurantId) : ruptures
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Titre du bandeau d'accueil, null s'il n'y a rien à signaler. */
export function titreBandeau(ruptures = []) {
  if (!ruptures.length) return null
  return `📦 ${pluriel(ruptures.length, 'produit')} à 0 depuis plus de ${HEURES_RUPTURE} h`
}

/** Sous-titre du bandeau : les restaurants les plus touchés d'abord (3 au plus). */
export function sousTitreBandeau(ruptures = [], restaurants = []) {
  const groupes = regrouperParRestaurant(ruptures, restaurants)
    .sort((a, b) => b.produits.length - a.produits.length)
  if (!groupes.length) return ''
  const tete = groupes.slice(0, 3).map(g => `${String(g.restaurant.nom).trim()} (${g.produits.length})`)
  const reste = groupes.length - tete.length
  return reste > 0 ? `${tete.join(', ')} et ${pluriel(reste, 'autre')}` : tete.join(', ')
}

/** Rôles qui voient le bandeau sur l'accueil. */
export const ROLES_BANDEAU = ['manager', 'directeur', 'rh']
export const voitBandeauRuptures = role => ROLES_BANDEAU.includes(role)

// Ruptures de stock : lectures / écritures Supabase. Voir lib/rupturesStock.js
// et supabase_ruptures_stock.sql (fonction ruptures_stock + table
// stock_produits_ignores).
import { journaliser } from './journal'
import { HEURES_RUPTURE, JOURS_HISTORIQUE } from './rupturesStock'
import { supabase } from './supabase'

const MESSAGE_MIGRATION = 'La migration supabase_ruptures_stock.sql n\'est pas encore passée.'

function migrationManquante(error) {
  return ['PGRST202', '42883', '42P01', 'PGRST205'].includes(error?.code)
    || /ruptures_stock|stock_produits_ignores|does not exist|Could not find/i.test(error?.message || '')
}

/**
 * Ruptures en cours, tous restaurants.
 * @returns {Promise<{ruptures: object[], migration: boolean}>} migration = la
 *   fonction n'existe pas encore en base (rien à afficher, sans erreur).
 */
export async function chargerRuptures() {
  const { data, error } = await supabase.rpc('ruptures_stock', { p_heures: HEURES_RUPTURE, p_jours: JOURS_HISTORIQUE })
  if (error) {
    if (migrationManquante(error)) return { ruptures: [], migration: true }
    throw new Error('Impossible de lire les ruptures de stock.')
  }
  return { ruptures: data || [], migration: false }
}

/** Produits marqués « Pas vendu ici », tous restaurants. */
export async function chargerProduitsIgnores() {
  const { data, error } = await supabase.from('stock_produits_ignores')
    .select('restaurant_id, produit_id, produit_nom, cree_par_nom, created_at')
    .order('created_at', { ascending: false })
  if (error) {
    if (migrationManquante(error)) return []
    throw new Error('Impossible de lire les produits non vendus.')
  }
  return data || []
}

/** « Pas vendu ici » : le produit ne sera plus signalé pour ce restaurant. */
export async function ignorerProduit({ restaurantId, produitId, produitNom }, ctx) {
  const { error } = await supabase.from('stock_produits_ignores').upsert({
    restaurant_id: restaurantId, produit_id: produitId, produit_nom: produitNom || null, cree_par_nom: ctx?.userNom || null,
  }, { onConflict: 'restaurant_id,produit_id' })
  if (error) throw new Error(migrationManquante(error) ? MESSAGE_MIGRATION : 'Le produit n\'a pas pu être retiré de la surveillance.')
  journaliser('stock_produit_ignore', { produit_id: produitId, produit_nom: produitNom || null },
    { userId: ctx?.userId || null, userNom: ctx?.userNom || null, restaurantId }).catch(() => {})
}

/** Remet un produit sous surveillance. */
export async function surveillerProduit({ restaurantId, produitId, produitNom }, ctx) {
  const { error } = await supabase.from('stock_produits_ignores').delete()
    .eq('restaurant_id', restaurantId).eq('produit_id', produitId)
  if (error) throw new Error(migrationManquante(error) ? MESSAGE_MIGRATION : 'Le produit n\'a pas pu être remis sous surveillance.')
  journaliser('stock_produit_surveille', { produit_id: produitId, produit_nom: produitNom || null },
    { userId: ctx?.userId || null, userNom: ctx?.userNom || null, restaurantId }).catch(() => {})
}

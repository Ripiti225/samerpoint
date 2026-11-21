// Lecture des codes promo à relancer (table promo_relances, remplie chaque
// heure par la fonction import-promo-relances). La table est fermée à la clé
// publique : il faut une session (fonction `session`) pour la lire.
import { supabase } from './supabase'

const PAGE = 1000

/** Codes à relancer, d'un restaurant ou de tout le groupe (restoId null). */
export async function chargerPromoRelances(restoId) {
  const lignes = []
  for (let de = 0; ; de += PAGE) {
    let q = supabase.from('promo_relances')
      .select('id, restaurant_id, numero, code_masque, pourcentage, active_le, valide_au')
      .order('valide_au').order('id')
      .range(de, de + PAGE - 1)
    if (restoId) q = q.eq('restaurant_id', restoId)
    const { data, error } = await q
    if (error) throw error
    lignes.push(...(data ?? []))
    if (!data || data.length < PAGE) return lignes
  }
}

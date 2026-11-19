import { createClient } from '@supabase/supabase-js'
import { jetonCourant } from './sessionServeur'
import { SUPABASE_CLE_PUBLIQUE, SUPABASE_URL } from './supabaseConfig'

// Chaque appel porte le jeton de la personne connectée (lib/sessionServeur.js),
// ou la clé publique quand il n'y en a pas (écran de connexion, hors ligne).
// Conséquence : `supabase.auth` n'est pas utilisable, la session est gérée là-bas.
export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  accessToken: () => jetonCourant(),
})

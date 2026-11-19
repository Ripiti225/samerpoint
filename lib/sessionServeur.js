// ──────────────────────────────────────────────────────────────────────────────
// Session serveur (sécurité, étape 1).
//
// À la connexion par code, la fonction `session` vérifie le code et renvoie un
// jeton au nom du compte. lib/supabase.js l'envoie ensuite avec chaque appel :
// la base sait qui appelle. Sans jeton, c'est la clé publique, comme avant.
//
// Un téléphone sert à plusieurs personnes : chacune garde son jeton ici, pour
// que Face ID et la connexion hors ligne retrouvent le sien (ces deux chemins
// ne passent pas par le serveur). Règles pures : lib/sessionJetons.js.
// ──────────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import { aRafraichir, avecJetons, extraireSession, lireStockage, refusDefinitif, sansJetons } from './sessionJetons'
import { SUPABASE_CLE_PUBLIQUE, SUPABASE_URL } from './supabaseConfig'

const CLE_STOCKAGE = 'samtrackly_session_serveur'

// Client à part, sans stockage ni rafraîchissement automatique : il ne sert
// qu'à renouveler un jeton. Le client principal (lib/supabase.js) n'a pas de
// session à lui ; il demande le jeton à jetonCourant() avant chaque appel.
const clientAuth = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

let etat = { courant: null, jetons: {} }
// undefined = personne n'a encore été choisi depuis le lancement : on reprend
// alors celui du stockage (rechargement de la page sur iPhone).
let courant
let chargement = null
const rafraichissements = new Map()

function charger() {
  if (!chargement) {
    chargement = AsyncStorage.getItem(CLE_STOCKAGE)
      .then(brut => {
        etat = lireStockage(brut)
        if (courant === undefined) courant = etat.courant
      })
      .catch(() => {})
  }
  return chargement
}

async function enregistrer(nouvelEtat) {
  etat = nouvelEtat
  try { await AsyncStorage.setItem(CLE_STOCKAGE, JSON.stringify({ ...etat, courant: courant ?? null })) } catch {}
}

/**
 * Vérifie le code et ouvre la session. Même réponse que connexionUtilisateur
 * (lib/codesDb.js) : { statut: 'ok' | 'faux' | 'bloque' | 'inconnu' | … }.
 * 'fonction_absente' : le serveur n'a pas encore la fonction, l'appelant
 * revient à l'ancienne vérification.
 */
export async function ouvrirSessionServeur(userId, code) {
  let reponse
  try {
    reponse = await fetch(`${SUPABASE_URL}/functions/v1/session`, {
      method: 'POST',
      // Toujours la clé publique : jamais le jeton de la personne d'avant.
      headers: { apikey: SUPABASE_CLE_PUBLIQUE, Authorization: `Bearer ${SUPABASE_CLE_PUBLIQUE}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, pin: code }),
    })
  } catch {
    return { statut: 'hors_ligne' }
  }
  if (reponse.status === 404) return { statut: 'fonction_absente' }
  const corps = await reponse.json().catch(() => null)
  if (!corps?.statut) return { statut: 'erreur', message: 'Le serveur ne répond pas. Réessayez.' }

  const { session, ...resultat } = corps
  if (resultat.statut === 'ok') {
    await charger()
    courant = userId
    const propre = extraireSession(session)
    await enregistrer(propre ? avecJetons(etat, userId, propre) : etat)
  }
  return resultat
}

/** Passe au jeton de ce compte (Face ID, hors ligne, déverrouillage). */
export function basculerSession(userId) {
  courant = userId ?? null
  charger().then(() => enregistrer(etat))
}

/** Plus personne : les appels repartent avec la clé publique. Les jetons restent gardés. */
export function quitterSession() {
  basculerSession(null)
}

/** Le jeton à envoyer maintenant, renouvelé au besoin ; null = clé publique. */
export async function jetonCourant() {
  await charger()
  const id = courant
  const session = id ? etat.jetons[id] : null
  if (!session) return null
  if (!aRafraichir(session, Date.now() / 1000)) return session.access_token
  const fraiche = await rafraichir(id, session)
  return fraiche?.access_token ?? null
}

// Un seul renouvellement à la fois par compte : un jeton de renouvellement ne
// sert qu'une fois, deux appels simultanés se le disputeraient.
function rafraichir(id, session) {
  if (!rafraichissements.has(id)) {
    const promesse = clientAuth.auth.refreshSession({ refresh_token: session.refresh_token })
      .then(async ({ data, error }) => {
        const propre = extraireSession(data?.session)
        if (propre) {
          await enregistrer(avecJetons(etat, id, propre))
          return propre
        }
        // Refusé par le serveur : la personne retapera son code. Coupure : on garde.
        if (refusDefinitif(error)) await enregistrer(sansJetons(etat, id))
        return null
      })
      .catch(() => null)
      .finally(() => rafraichissements.delete(id))
    rafraichissements.set(id, promesse)
  }
  return rafraichissements.get(id)
}

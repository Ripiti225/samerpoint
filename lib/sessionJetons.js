// Jetons de session serveur gardés sur l'appareil, un par compte (lib/sessionServeur.js).
//
// Un téléphone de restaurant sert à plusieurs personnes : chacune garde son
// jeton, pour que Face ID et la connexion hors ligne retrouvent le sien sans
// retaper le code. Logique pure : ni stockage, ni réseau.

/** On rafraîchit le jeton une minute avant son expiration. */
export const MARGE_RAFRAICHISSEMENT_S = 60

/** Ce qu'on garde d'une session Supabase, ou null si elle est incomplète. */
export function extraireSession(session) {
  if (!session) return null
  const { access_token, refresh_token, expires_at } = session
  if (typeof access_token !== 'string' || !access_token) return null
  if (typeof refresh_token !== 'string' || !refresh_token) return null
  if (!Number.isFinite(expires_at)) return null
  return { access_token, refresh_token, expires_at }
}

/** Lecture tolérante du stockage : une entrée abîmée est ignorée, pas fatale. */
export function lireStockage(brut) {
  let donnees = null
  try { donnees = typeof brut === 'string' ? JSON.parse(brut) : null } catch { donnees = null }
  const jetons = {}
  for (const [id, session] of Object.entries(donnees?.jetons ?? {})) {
    const propre = extraireSession(session)
    if (propre) jetons[id] = propre
  }
  const courant = typeof donnees?.courant === 'string' ? donnees.courant : null
  return { courant, jetons }
}

/** Le jeton expire-t-il dans moins d'une minute ? */
export function aRafraichir(session, maintenantS) {
  return session.expires_at - maintenantS <= MARGE_RAFRAICHISSEMENT_S
}

export function avecJetons(etat, id, session) {
  return { ...etat, jetons: { ...etat.jetons, [id]: session } }
}

export function sansJetons(etat, id) {
  const { [id]: _oublie, ...reste } = etat.jetons
  return { ...etat, jetons: reste }
}

/**
 * Le serveur a-t-il refusé le jeton pour de bon (révoqué, déjà utilisé) ?
 * Une coupure réseau ou une panne du serveur, elle, ne doit pas le faire oublier.
 */
export function refusDefinitif(erreur) {
  const statut = erreur?.status
  return Number.isInteger(statut) && statut >= 400 && statut < 500
}

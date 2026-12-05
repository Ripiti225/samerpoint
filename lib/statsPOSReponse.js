// ──────────────────────────────────────────────────────────────────────────────
// Réponse de la fonction serveur stats-pos → { donnees } ou { erreur } en
// français. Logique pure, testée (lib/statsPOSReponse.test.mjs).
// ──────────────────────────────────────────────────────────────────────────────

// La fonction n'est pas encore installée dans le cloud POS.
export const POS_NON_INSTALLE = 'non_installe'

export const CALCUL_TROP_LONG = 'Le POS met trop de temps à calculer. Repassez la dernière version de pos_cloud_stats_dashboard.sql dans le projet pos-samer-cloud.'

// Pas de session serveur (connexion par Face ID sans code tapé depuis) ou
// session expirée : seuls les comptes connectés par code lisent le POS.
export const SANS_SESSION = 'Pour voir les chiffres du POS, déconnectez-vous puis reconnectez-vous avec votre code.'

/** status HTTP + corps JSON de stats-pos → { donnees } ou { erreur }. */
export function reponseStatsPOS(status, corps) {
  if (status >= 200 && status < 300) return { donnees: corps?.donnees }
  if (status === 401) return { erreur: SANS_SESSION }
  if (corps?.code === 'PGRST202') return { erreur: POS_NON_INSTALLE }
  if (corps?.code === '57014') return { erreur: CALCUL_TROP_LONG }
  return { erreur: corps?.erreur || `Erreur ${status}` }
}

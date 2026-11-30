// ──────────────────────────────────────────────────────────────────────────────
// Litiges de stock initial (correction du stock par la caissière qui ouvre) :
// libellés, regroupement par point pour la pastille « À revoir », avertissement
// avant vérification. Logique pure. Tests : lib/litigesStockInitial.test.mjs
// ──────────────────────────────────────────────────────────────────────────────

const LIBELLES_APPLIQUEE = {
  SANS_LITIGE: 'Sans litige : la caissière du soir avait mal compté, rien ne manque',
  RECONNUE_SORTANT: 'Réglé sur place avec le code de la caissière du soir',
  VALIDEE_MANAGER: 'Réglé sur place avec le code d’un manager',
}

const LIBELLES = {
  validee: 'Validé : le sortant paie',
  annulee: 'Annulé : le caissier sur place paie',
  information: 'Pour information',
}

export function libelleLitigeStock(statut, statutPos) {
  if (statut === 'appliquee') return LIBELLES_APPLIQUEE[statutPos] || 'Réglé sur place'
  return LIBELLES[statut] || null
}

// Un litige compte pour le point du soir ET celui du matin (une seule fois si
// c'est le même point).
export function litigesEnAttenteParPoint(litiges) {
  const parPoint = {}
  for (const l of litiges || []) {
    const points = new Set([l.point_sortant_id, l.point_place_id].filter(Boolean))
    for (const id of points) parPoint[id] = (parPoint[id] || 0) + 1
  }
  return parPoint
}

export function texteLitigesNonDecides(n) {
  if (!n) return null
  return n > 1 ? `${n} litiges de stock initial non décidés` : '1 litige de stock initial non décidé'
}

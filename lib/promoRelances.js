// ──────────────────────────────────────────────────────────────────────────────
// Codes promo « cartes colis » (−20 %) → relance manuelle dans Contacts.
//
// Le client a scanné l'autocollant de son sac et gardé son code sur son
// numéro, en acceptant d'être recontacté. Le code vit dans le cloud POS
// (promo_codes) ; la fonction `import-promo-relances` en copie ici, chaque
// heure, ceux qui ne sont pas encore utilisés, pour l'onglet « Promo −20 % »
// de l'écran Contacts (brief PROMO § 7 bis).
//
// Jamais le code en clair : seulement sa forme masquée (PAM-•••QX).
//
// Module PUR, partagé par la fonction (Deno) et testé sous node :
// lib/promoRelances.test.mjs
// ──────────────────────────────────────────────────────────────────────────────


/** Fenêtre de la liste « Expire dans 3 j » (brief § 7 bis). */
export const JOURS_AVANT_FIN = 3

/** `PAM-7K3QX` → `PAM-•••QX`. */
export function masquerCode(code) {
  const c = String(code || '')
  return c.length >= 6 ? `${c.slice(0, 4)}•••${c.slice(-2)}` : '•••'
}

/** `+2250708123421` → `07 08 •• •• 21` : ce que l'écran montre (le numéro complet ne sert qu'à l'envoi). */
export function numeroMasque(numero) {
  const n = String(numero || '').replace(/^\+225/, '').replace(/\D/g, '')
  return n.length === 10 ? `${n.slice(0, 2)} ${n.slice(2, 4)} •• •• ${n.slice(8)}` : '•• •• •• ••'
}

/**
 * Code du cloud POS → ligne `promo_relances`, ou null s'il ne se relance pas :
 * pas gardé, sans consentement, déjà utilisé ou annulé, lot annulé ou fini,
 * restaurant non relié à Samtrackly.
 * lots : { `${restaurant_id}:${lot_id}` → { valide_au, pourcentage, annule_le } }
 * correspondance : { id restaurant POS → id restaurant Samtrackly }
 */
export function versRelance(code, lots, correspondance, maintenant = new Date()) {
  if (!code?.telephone || !code.consentement_relance || !code.active_le) return null
  if (code.statut !== 'DISPONIBLE' && code.statut !== 'RESERVE') return null
  const lot = lots[`${code.restaurant_id}:${code.lot_id}`]
  if (!lot || lot.annule_le || new Date(lot.valide_au) <= maintenant) return null
  const restaurant = correspondance[code.restaurant_id]
  if (!restaurant) return null
  return {
    pos_code_id: code.id,
    restaurant_id: restaurant,
    numero: code.telephone,
    code_masque: masquerCode(code.code),
    pourcentage: lot.pourcentage,
    active_le: code.active_le,
    valide_au: lot.valide_au,
  }
}

/** Les deux listes de l'onglet : « Expire dans 3 j » et « Jamais utilisé » (toute la durée du lot). */
export function listesRelance(relances, maintenant = new Date()) {
  // En jours de calendrier : le 14, « dans 3 jours » va jusqu'à la fin du 17 (Abidjan = UTC).
  const limite = Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate() + JOURS_AVANT_FIN + 1) - 1
  const tri = [...relances].sort((a, b) => a.valide_au.localeCompare(b.valide_au) || a.active_le.localeCompare(b.active_le))
  return {
    bientot: tri.filter(r => new Date(r.valide_au).getTime() <= limite),
    tous: tri,
  }
}

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']

/** `2026-12-18T23:59:59Z` → `ven. 18/12` (Abidjan = UTC). */
export function jourCourt(iso) {
  const d = new Date(iso)
  const jj = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${JOURS[d.getUTCDay()]} ${jj}/${mm}`
}

/**
 * Message pré-rempli (modifiable), en tutoiement comme l'autocollant. Le
 * restaurant et la date n'y sont que s'ils sont les mêmes pour tous les
 * destinataires : un SMS groupé part avec un seul texte.
 */
export function messageRelance(selection, nomResto) {
  const restos = new Set(selection.map(r => r.restaurant_id))
  const fins = new Set(selection.map(r => jourCourt(r.valide_au)))
  const pourcentages = new Set(selection.map(r => r.pourcentage))
  const remise = pourcentages.size === 1 ? `−${[...pourcentages][0]} %` : 'remise'
  const chez = restos.size === 1 && nomResto([...restos][0]) ? ` chez ${nomResto([...restos][0])}` : ''
  const quand = fins.size === 1 ? ` expire ${[...fins][0]}` : ' expire bientôt'
  return `Bonjour ! Ton ${remise}${chez}${quand}. Donne simplement ton numéro à ta prochaine commande.`
}

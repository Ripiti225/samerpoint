// Onglet « Dépenses » de Vérification.
//
// Le montant des dépenses d'un point (`points.depense_total`) contient les
// salaires payés dans la journée : ceux des shifts (dérivés de la vente, voir
// depensesShift.js) et ceux du gérant. L'onglet ne listait que fournisseurs et
// achats, donc la liste tombait plus bas que le total (Maroc 03/12 :
// 271 400 affichés pour 300 900). Les salaires viennent des présences.

const n = v => parseFloat(v) || 0

/**
 * Présences payées, du plus gros salaire au plus petit.
 * @param {Array<{ paye?: number|string|null }>|null|undefined} presences
 * @returns {{ lignes: Array<object>, total: number }}
 */
export function salairesPayes(presences) {
  const lignes = (presences || [])
    .filter(p => n(p?.paye) > 0)
    .map(p => ({ ...p, paye: n(p.paye) }))
    .sort((a, b) => b.paye - a.paye)
  const total = lignes.reduce((s, p) => s + p.paye, 0)
  return { lignes, total }
}

/**
 * Part du montant des dépenses qu'aucune ligne n'explique.
 * @param {number|string|null|undefined} depenseTotal  points.depense_total
 * @param {number} totalDetaille  somme de tout ce que l'onglet affiche
 * @returns {number}
 */
export function resteNonDetaille(depenseTotal, totalDetaille) {
  return n(depenseTotal) - n(totalDetaille)
}

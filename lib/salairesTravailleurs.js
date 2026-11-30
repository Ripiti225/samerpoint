// ──────────────────────────────────────────────────────────────────────────────
// Salaires à payer, travailleur par travailleur. Logique pure.
//
// Un dû « Salaires » (restaurant, mois) se détaille en lignes : ce que chaque
// travailleur doit recevoir. Chaque versement se répartit entre les
// travailleurs cochés (montant modifiable : paiement partiel) ; les autres
// restent dus « en attente ». Un versement fait avant le détail reste « non
// réparti » tant qu'on n'a pas dit à qui il est allé.
//
// La somme des lignes doit égaler ce qui est à verser : dû − retenue sur litiges.
// Conception : docs/superpowers/specs/2026-11-29-salaires-par-travailleur-design.md
// Tests : lib/salairesTravailleurs.test.mjs
// ──────────────────────────────────────────────────────────────────────────────

const n = v => Number(v) || 0
const somme = (liste, cle = 'montant') => (liste || []).reduce((s, x) => s + n(x?.[cle]), 0)

/** Ce que les travailleurs doivent recevoir au total : dû − retenue sur litiges. */
export function cibleDu(du) {
  return Math.max(0, n(du?.montant_du) - n(du?.retenue_litiges))
}

/** Lit un montant tapé (« 120 000 », « 120000 F ») ; null si vide ou illisible. */
export function lireMontantTape(texte) {
  const s = String(texte ?? '').replace(/[^\d]/g, '')
  if (!s) return null
  const v = parseInt(s, 10)
  return Number.isFinite(v) ? v : null
}

/**
 * Lignes avec ce qui a été payé à chacun, le reste et l'état, triées par nom.
 * statut : 'paye' (plus rien à recevoir), 'partiel', 'attente'.
 */
export function etatLignes(lignes = [], allocations = []) {
  const parLigne = {}
  for (const a of allocations || []) parLigne[a.ligne_id] = (parLigne[a.ligne_id] || 0) + n(a.montant)
  return (lignes || [])
    .map(l => {
      const paye = parLigne[l.id] || 0
      const reste = Math.max(0, n(l.montant) - paye)
      const statut = reste <= 0 ? 'paye' : paye > 0 ? 'partiel' : 'attente'
      return { ...l, paye, reste, statut }
    })
    .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'))
}

/**
 * Chiffres du détail d'un dû.
 * ecart > 0 : les lignes dépassent ce qui est à verser ; < 0 : il en manque.
 * nonReparti : argent déjà versé sur le dû mais attribué à personne.
 */
export function resumeDetail({ du, lignes = [], allocations = [], paiements = [] }) {
  const cible = cibleDu(du)
  const totalLignes = somme(lignes)
  const totalPaye = somme(paiements)
  const reparti = somme(allocations)
  const etat = etatLignes(lignes, allocations)
  return {
    cible,
    totalLignes,
    ecart: totalLignes - cible,
    totalPaye,
    reparti,
    nonReparti: totalPaye - reparti,
    enAttente: etat.filter(l => l.reste > 0).length,
    payes: etat.filter(l => l.statut === 'paye').length,
    resteTravailleurs: etat.reduce((s, l) => s + l.reste, 0),
  }
}

/**
 * Proposition de détail : chaque travailleur actif du restaurant, avec son
 * montant du mois précédent (sinon vide). Triée par nom.
 * @param {{travailleurs: object[], precedentes: object[]}} p
 * @returns {{travailleur_id:string, nom:string, poste:string|null, montant:string}[]}
 */
export function proposerLignes({ travailleurs = [], precedentes = [] }) {
  const avant = Object.fromEntries((precedentes || []).filter(l => l.travailleur_id).map(l => [l.travailleur_id, l]))
  return (travailleurs || [])
    .filter(t => t && t.id && t.statut !== 'archive')
    .map(t => ({
      travailleur_id: t.id,
      nom: t.nom,
      poste: t.poste || null,
      montant: avant[t.id] ? String(n(avant[t.id].montant)) : '',
    }))
    .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'))
}

/**
 * Contrôle d'un détail saisi. Les lignes à 0 ou vides sont écartées (le
 * travailleur ne touche rien ce mois-ci). Un travailleur déjà payé ne peut pas
 * descendre sous ce qu'il a reçu.
 * @param {{lignes: object[], cible: number, payesParLigne?: Object<string, number>}} p
 * @returns {{lignes: object[], total: number, ecart: number, erreurs: string[]}}
 */
export function validerSaisie({ lignes = [], cible = 0, payesParLigne = {} }) {
  const erreurs = []
  const vues = new Set()
  const gardees = []
  for (const l of lignes || []) {
    const montant = lireMontantTape(l.montant) || 0
    const paye = l.id ? n(payesParLigne[l.id]) : 0
    if (montant < paye) {
      erreurs.push(`${l.nom} a déjà reçu ${fmtF(paye)} : son montant ne peut pas être plus petit.`)
      continue
    }
    if (montant <= 0) continue
    if (!String(l.nom || '').trim()) { erreurs.push('Un travailleur n\'a pas de nom.'); continue }
    if (l.travailleur_id) {
      if (vues.has(l.travailleur_id)) { erreurs.push(`${l.nom} apparaît deux fois.`); continue }
      vues.add(l.travailleur_id)
    }
    gardees.push({ ...l, nom: String(l.nom).trim(), montant })
  }
  const total = somme(gardees)
  if (!gardees.length && !erreurs.length) erreurs.push('Indiquez le montant d\'au moins un travailleur.')
  return { lignes: gardees, total, ecart: total - n(cible), erreurs }
}

/**
 * Sélection à payer : { ligneId: montantTapé } → parts pour la base.
 * @returns {{parts: {ligne_id:string, montant:number}[], total:number, erreurs:string[]}}
 */
export function verifierSelection(selection = {}, lignesEtat = [], resteDu = 0) {
  const erreurs = []
  const parts = []
  for (const l of lignesEtat || []) {
    if (!(l.id in (selection || {}))) continue
    const montant = lireMontantTape(selection[l.id])
    if (!montant) { erreurs.push(`Montant manquant pour ${l.nom}.`); continue }
    if (montant > l.reste) { erreurs.push(`${l.nom} : il ne lui reste que ${fmtF(l.reste)}.`); continue }
    parts.push({ ligne_id: l.id, montant })
  }
  const total = somme(parts)
  if (!parts.length && !erreurs.length) erreurs.push('Cochez au moins un travailleur.')
  if (total > n(resteDu)) erreurs.push(`Il ne reste que ${fmtF(resteDu)} à payer sur ces salaires.`)
  return { parts, total, erreurs }
}

/** Coche tous les travailleurs qui ont un reste, chacun pour tout son reste. */
export function toutCocher(lignesEtat = []) {
  return Object.fromEntries((lignesEtat || []).filter(l => l.reste > 0).map(l => [l.id, String(l.reste)]))
}

/** Bascule un travailleur dans la sélection (coché = tout son reste). */
export function basculerSelection(selection = {}, ligne) {
  if (ligne.id in selection) {
    const { [ligne.id]: _retire, ...reste } = selection
    return reste
  }
  return { ...selection, [ligne.id]: String(ligne.reste) }
}

export const LIBELLES_STATUT = { paye: 'payé', partiel: 'payé en partie', attente: 'en attente' }

function fmtF(v) {
  return `${Math.round(n(v)).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} F`
}

// ──────────────────────────────────────────────────────────────────────────────
// Paie des salariés de l'administration — logique pure.
//
// Pas de pointage : le mois entier est payé, moins les absences non payées
// saisies (absences_retenues). Base mensuelle : salaire_mensuel.
//   jours payés = jours attendus (embauche → départ, sans le jour de repos)
//                 − absences non payées
//   dû          = salaire_mensuel × jours payés / jours ouvrés du mois complet
//   reste       = max(0, dû − avances)
// Même forme de ligne que lib/etatSalaire.js (ligneEtat), pour réutiliser les
// bulletins, le PDF et le dû Trésorerie.
// Tests : lib/paieAdministration.test.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { estContractuel, fusionnerSaisies, joursAttendus } from './etatSalaire.js'

/** Le faux restaurant « Administration » passé aux écrans de paie. */
export const RESTO_ADMINISTRATION = Object.freeze({ id: null, nom: 'Administration', administration: true })
export const LIBELLE_SALAIRES_ADMINISTRATION = 'Salaires administration'
export const CLE_ETAT_ADMINISTRATION = 'administration'

/** Clé d'un état dans { clé: état } : l'id du restaurant, ou « administration ». */
export const cleEtat = etatOuResto => (etatOuResto?.administration ? CLE_ETAT_ADMINISTRATION : etatOuResto?.restaurant_id ?? etatOuResto?.id)

/** Le dû Trésorerie des salaires de l'administration ? */
export const estDuSalairesAdministration = du => du?.categorie === 'salaire' && !du?.restaurant_id

const n = v => Number(v) || 0

/** Saisies RH conservées, plus les absences non payées. */
export function saisiesAdministration(ancienne) {
  return {
    ...fusionnerSaisies(ancienne),
    absences_retenues: Array.isArray(ancienne?.absences_retenues) ? ancienne.absences_retenues : [],
  }
}

/**
 * Une ligne d'état pour un salarié de l'administration.
 * @param {{trav: object, mois: string, finContrat?: string|null, saisies?: object, miseAPied?: Set}} e
 */
export function ligneAdministration({ trav, mois, finContrat = null, saisies = saisiesAdministration(), miseAPied = new Set() }) {
  const finActivite = [trav.archived_at, finContrat].filter(Boolean).map(d => String(d).slice(0, 10)).sort()[0] || null
  const attendus = joursAttendus({ dateEmbauche: trav.date_embauche, finActivite, jourRepos: trav.jour_repos }, mois)
  const complets = joursAttendus({ dateEmbauche: null, finActivite: null, jourRepos: trav.jour_repos }, mois).length
  const dansLeMois = new Set(attendus)
  // Mise à pied : retenue comme une absence non payée (sans doublon avec une saisie RH).
  const retenues = new Set([...(saisies.absences_retenues || []).map(a => a.date), ...miseAPied].filter(d => dansLeMois.has(d)))
  const payes = Math.max(0, attendus.length - retenues.size)
  const mensuel = n(trav.salaire_mensuel)
  const du = complets ? Math.round((mensuel * payes) / complets) : 0
  const avances = (saisies.avances || []).reduce((s, a) => s + n(a.montant), 0)

  return {
    travailleur_id: trav.id,
    nom: trav.nom,
    poste: trav.poste || '',
    type_contrat: trav.type_contrat || null,
    salaire_journalier: complets ? Math.round(mensuel / complets) : 0,
    jours_attendus: attendus.length,
    jours_pointes: payes,
    absences_non_justifiees: retenues.size,
    jours_mise_a_pied: attendus.filter(d => miseAPied.has(d)).length,
    absences_justifiees: saisies.absences_justifiees || [],
    elements_variables: saisies.elements_variables || [],
    avances: saisies.avances || [],
    absences_retenues: saisies.absences_retenues || [],
    du,
    deja_verse: avances,
    total_avances: avances,
    reste_a_payer: Math.max(0, du - avances),
    trop_verse: Math.max(0, avances - du),
  }
}

/**
 * Lignes de l'état « Administration » : tous les salariés (contractuels
 * toujours, les autres s'il leur reste quelque chose), contractuels d'abord.
 */
export function construireEtatAdministration({ travailleurs, mois, anciennes = [], finsContrat = {}, miseAPied = {} }) {
  const parTrav = Object.fromEntries((anciennes || []).map(l => [l.travailleur_id, l]))
  return (travailleurs || [])
    .map(trav => ligneAdministration({
      trav, mois, finContrat: finsContrat[trav.id] || null,
      saisies: saisiesAdministration(parTrav[trav.id]), miseAPied: miseAPied[trav.id] || new Set(),
    }))
    .filter(l => estContractuel(l.type_contrat) || l.reste_a_payer > 0)
    .sort((a, b) => Number(estContractuel(b.type_contrat)) - Number(estContractuel(a.type_contrat)) || a.nom.localeCompare(b.nom))
}

/** Salariés de l'administration sans salaire mensuel ou sans employeur (à compléter). */
export function salariesIncomplets(travailleurs = []) {
  return (travailleurs || []).filter(t => !(n(t.salaire_mensuel) > 0) || !t.employeur_marque)
}

/** Contrôle du formulaire d'un salarié de l'administration. */
export function validerSalarie(form) {
  const erreurs = []
  const nom = String(form?.nom || '').trim()
  if (!nom) erreurs.push('Indiquez le nom.')
  if (!form?.employeur_marque) erreurs.push('Choisissez la société employeur.')
  const salaire = parseInt(String(form?.salaire_mensuel ?? '').replace(/[^\d]/g, ''), 10)
  if (!(salaire > 0)) erreurs.push('Indiquez le salaire mensuel.')
  if (form?.date_embauche && !/^\d{4}-\d{2}-\d{2}$/.test(form.date_embauche)) erreurs.push('Date d\'embauche invalide.')
  if (erreurs.length) return { ligne: null, erreurs }
  return {
    erreurs,
    ligne: {
      nom,
      poste: String(form.poste || '').trim() || null,
      type_contrat: form.type_contrat || 'CDI',
      contact: String(form.contact || '').trim() || null,
      date_embauche: form.date_embauche || null,
      employeur_marque: form.employeur_marque,
      salaire_mensuel: salaire,
    },
  }
}

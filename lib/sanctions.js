// ──────────────────────────────────────────────────────────────────────────────
// Sanctions décidées à la réponse récupérée d'une demande d'explication.
// Logique pure (aucune base, aucune horloge) : liste, vérification de la
// saisie, libellés, jours de mise à pied (retenus sur la paie).
// Spéc : docs/superpowers/specs/2026-12-04-explication-sanction-design.md
// Tests : lib/sanctions.test.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { bornesMois } from './etatSalaire.js'

export const SANCTIONS = [
  { cle: 'aucune', label: 'Aucune sanction' },
  { cle: 'avertissement', label: 'Avertissement écrit' },
  { cle: 'blame', label: 'Blâme' },
  { cle: 'mise_a_pied', label: 'Mise à pied' },
  { cle: 'licenciement', label: 'Licenciement pour faute' },
  { cle: 'autre', label: 'Autre' },
]
export const MISE_A_PIED_MAX_JOURS = 8

const JOUR_MS = 86400000
const CLES = new Set(SANCTIONS.map(s => s.cle))
const temps = iso => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`)

/** '2026-12-05' → '05/12'. */
export function fmtJourMois(iso) {
  const s = String(iso || '').slice(0, 10)
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : ''
}

/** Nombre de jours d'une mise à pied, bornes comprises (0 si une date manque). */
export function nbJoursMiseAPied(debut, fin) {
  if (!debut || !fin) return 0
  return Math.round((temps(fin) - temps(debut)) / JOUR_MS) + 1
}

/** Saisie du formulaire → { ok, erreur } (erreur en français, prête à afficher). */
export function verifierSanction({ sanction, autre, debut, fin } = {}) {
  const non = erreur => ({ ok: false, erreur })
  if (!sanction) return non('Choisis la sanction.')
  if (!CLES.has(sanction)) return non('Cette sanction n’existe pas.')
  if (sanction === 'autre' && !String(autre || '').trim()) return non('Écris la sanction décidée.')
  if (sanction === 'mise_a_pied') {
    if (!debut || !fin) return non('Indique les dates de la mise à pied.')
    if (temps(fin) < temps(debut)) return non('Le dernier jour doit être après le premier.')
    if (nbJoursMiseAPied(debut, fin) > MISE_A_PIED_MAX_JOURS) return non(`Une mise à pied dure ${MISE_A_PIED_MAX_JOURS} jours au plus.`)
  }
  return { ok: true, erreur: null }
}

/** Champs à écrire sur la demande (saisie déjà vérifiée). */
export function champsSanction({ sanction, autre, debut, fin }, { userNom, maintenant }) {
  const map = sanction === 'mise_a_pied'
  return {
    sanction,
    sanction_autre: sanction === 'autre' ? String(autre || '').trim() : null,
    mise_a_pied_debut: map ? debut : null,
    mise_a_pied_fin: map ? fin : null,
    sanction_par_nom: userNom || null,
    sanction_at: maintenant,
  }
}

/** Libellé court d'une sanction enregistrée, ou null s'il n'y en a pas. */
export function libelleSanction(d) {
  if (!d?.sanction) return null
  if (d.sanction === 'autre') return d.sanction_autre || 'Autre'
  if (d.sanction === 'mise_a_pied') {
    const nb = nbJoursMiseAPied(d.mise_a_pied_debut, d.mise_a_pied_fin)
    const quand = nb === 1
      ? `le ${fmtJourMois(d.mise_a_pied_debut)}`
      : `du ${fmtJourMois(d.mise_a_pied_debut)} au ${fmtJourMois(d.mise_a_pied_fin)}`
    return `Mise à pied ${quand} (${nb} j)`
  }
  return SANCTIONS.find(s => s.cle === d.sanction)?.label || null
}

const estMiseAPied = (s, travailleurId) =>
  s?.travailleur_id === travailleurId && s.sanction === 'mise_a_pied' && s.mise_a_pied_debut && s.mise_a_pied_fin

/** Jours (AAAA-MM-JJ) de mise à pied d'un travailleur compris dans le mois. */
export function joursMiseAPied(sanctions, travailleurId, mois) {
  const { debut, fin } = bornesMois(mois)
  const jours = new Set()
  for (const s of sanctions || []) {
    if (!estMiseAPied(s, travailleurId)) continue
    for (let t = temps(s.mise_a_pied_debut); t <= temps(s.mise_a_pied_fin); t += JOUR_MS) {
      const d = new Date(t).toISOString().slice(0, 10)
      if (d >= debut && d <= fin) jours.add(d)
    }
  }
  return jours
}

/** La mise à pied en cours ce jour-là pour ce travailleur, ou null. */
export function miseAPiedDuJour(sanctions, travailleurId, date) {
  const jour = String(date || '').slice(0, 10)
  return (sanctions || []).find(s => estMiseAPied(s, travailleurId)
    && String(s.mise_a_pied_debut).slice(0, 10) <= jour && jour <= String(s.mise_a_pied_fin).slice(0, 10)) || null
}

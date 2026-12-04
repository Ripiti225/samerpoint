// ──────────────────────────────────────────────────────────────────────────────
// Texte de la lettre de notification de sanction (HTML, logique pure).
// L'en-tête, la signature et l'accusé de réception viennent de
// lib/pdfDocuments.js (communs avec la demande d'explication).
// La lettre de licenciement est un MODÈLE à faire relire par un juriste :
// ni préavis ni indemnités ne sont calculés.
// Tests : lib/lettreSanction.test.mjs
// ──────────────────────────────────────────────────────────────────────────────
import { libelleSanction, nbJoursMiseAPied } from './sanctions.js'

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const champ = s => `<span class="champ">${esc(s)}</span>`

function dateLongue(iso) {
  const s = String(iso || '').slice(0, 10)
  if (!s) return '…………'
  return new Date(`${s}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function lendemain(iso) {
  const t = Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`) + 86400000
  return new Date(t).toISOString().slice(0, 10)
}

const DOSSIER = '<p>Cette sanction est versée à votre dossier personnel. Nous vous rappelons qu’en cas de renouvellement de tels faits, une sanction plus lourde pourra être prise à votre encontre.</p>'

export function lettreSanctionPossible(d) {
  return !!d?.sanction && d.sanction !== 'aucune'
}

export function objetLettreSanction(d) {
  return `Notification de sanction disciplinaire — ${libelleSanction(d) || ''}`
}

function decision(d) {
  if (d.sanction === 'mise_a_pied') {
    const nb = nbJoursMiseAPied(d.mise_a_pied_debut, d.mise_a_pied_fin)
    return `<p>Vous êtes mis(e) à pied du ${champ(dateLongue(d.mise_a_pied_debut))} au ${champ(dateLongue(d.mise_a_pied_fin))} inclus,
      soit ${champ(`${nb} jour${nb > 1 ? 's' : ''}`)}. Pendant cette période, vous ne devez pas vous présenter à votre poste
      et votre salaire de ces jours ne vous sera pas versé. Vous reprendrez votre service le ${champ(dateLongue(lendemain(d.mise_a_pied_fin)))}.</p>${DOSSIER}`
  }
  if (d.sanction === 'licenciement') {
    return '<p>Les faits qui vous sont reprochés rendent impossible la poursuite de votre contrat de travail. Nous vous notifions en conséquence votre licenciement pour faute. Les modalités de votre départ (préavis éventuel, sommes dues, certificat de travail) vous seront précisées par la Direction des ressources humaines.</p>'
  }
  if (d.sanction === 'autre') return `<p>${esc(d.sanction_autre)}</p>${DOSSIER}`
  return DOSSIER
}

/** Corps de la lettre (entre l'objet et la signature). */
export function corpsLettreSanction(d) {
  const faits = [d.motif, d.description].filter(Boolean).map(esc).join(' — ')
  return `
  <p>Madame, Monsieur ${champ(d.travailleur_nom)},</p>
  <p>Par lettre du ${champ(dateLongue(d.envoyee_at || d.created_at))}, nous vous avons demandé de vous expliquer sur les faits suivants :</p>
  <div class="faits">${faits || '…………'}</div>
  <p>Vos explications ont été reçues le ${champ(dateLongue(d.reponse_recuperee_at))}. Après examen, nous avons décidé de prendre à votre encontre la sanction disciplinaire suivante :</p>
  <div class="decision">${esc(libelleSanction(d))}</div>
  ${decision(d)}
  <p>Cette décision est prise conformément aux dispositions du Code du travail et du règlement intérieur en vigueur.</p>
  <p>Veuillez agréer, Madame, Monsieur ${champ(d.travailleur_nom)}, l’expression de nos salutations distinguées.</p>`
}

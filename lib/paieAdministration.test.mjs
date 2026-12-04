// Tests de lib/paieAdministration.js — salariés de l'administration.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  RESTO_ADMINISTRATION, cleEtat, construireEtatAdministration, estDuSalairesAdministration, ligneAdministration, salariesIncomplets, validerSalarie,
} from './paieAdministration.js'

// Novembre 2026 : 30 jours ; dimanche = 7 → 5 dimanches (1, 8, 15, 22, 29) → 25 jours ouvrés.
const MOIS = '2026-11-01'
const rh = { id: 't1', nom: 'Awa RH', poste: 'RH', type_contrat: 'CDI', salaire_mensuel: 250000, jour_repos: 7, date_embauche: '2024-01-01' }

test('ligneAdministration : mois entier payé sans absence', () => {
  const l = ligneAdministration({ trav: rh, mois: MOIS })
  assert.equal(l.jours_attendus, 25)
  assert.equal(l.jours_pointes, 25)
  assert.equal(l.du, 250000)
  assert.equal(l.reste_a_payer, 250000)
  assert.equal(l.salaire_journalier, 10000)
})

test('ligneAdministration : absences non payées retirées (hors mois ou jour de repos ignorés), avances déduites', () => {
  const saisies = {
    absences_justifiees: [], elements_variables: [],
    avances: [{ montant: 50000, motif: 'avance' }],
    absences_retenues: [{ date: '2026-11-03', motif: 'Absent' }, { date: '2026-11-04', motif: 'Absent' }, { date: '2026-11-08', motif: 'dimanche' }, { date: '2026-12-01', motif: 'hors mois' }],
  }
  const l = ligneAdministration({ trav: rh, mois: MOIS, saisies })
  assert.equal(l.absences_non_justifiees, 2)
  assert.equal(l.jours_pointes, 23)
  assert.equal(l.du, 230000)
  assert.equal(l.deja_verse, 50000)
  assert.equal(l.reste_a_payer, 180000)
})

test('ligneAdministration : arrivée en cours de mois au prorata, départ archivé aussi', () => {
  const arrivee = ligneAdministration({ trav: { ...rh, date_embauche: '2026-11-16' }, mois: MOIS })
  assert.equal(arrivee.jours_attendus, 13)
  assert.equal(arrivee.du, 130000)
  const depart = ligneAdministration({ trav: { ...rh, archived_at: '2026-11-07T10:00:00Z' }, mois: MOIS })
  assert.equal(depart.jours_attendus, 6)
  assert.equal(depart.du, 60000)
})

test('construireEtatAdministration : saisies gardées, stagiaire sans reste écarté, CDI d\'abord', () => {
  const stagiaire = { id: 't2', nom: 'Bamba', type_contrat: 'Stage', salaire_mensuel: 0, jour_repos: 7 }
  const cdd = { id: 't3', nom: 'Zadi', type_contrat: 'CDD', salaire_mensuel: 100000, jour_repos: 7 }
  const lignes = construireEtatAdministration({
    travailleurs: [cdd, stagiaire, rh], mois: MOIS,
    anciennes: [{ travailleur_id: 't1', avances: [{ montant: 10000, motif: 'x' }], absences_retenues: [] }],
  })
  assert.deepEqual(lignes.map(l => l.nom), ['Awa RH', 'Zadi'])
  assert.equal(lignes[0].reste_a_payer, 240000)
})

test('cleEtat, estDuSalairesAdministration, RESTO_ADMINISTRATION', () => {
  assert.equal(cleEtat(RESTO_ADMINISTRATION), 'administration')
  assert.equal(cleEtat({ administration: true, restaurant_id: null }), 'administration')
  assert.equal(cleEtat({ restaurant_id: 'r1' }), 'r1')
  assert.equal(cleEtat({ id: 'r2', nom: 'Palmeraie' }), 'r2')
  assert.equal(estDuSalairesAdministration({ categorie: 'salaire', restaurant_id: null }), true)
  assert.equal(estDuSalairesAdministration({ categorie: 'salaire', restaurant_id: 'r1' }), false)
  assert.equal(estDuSalairesAdministration({ categorie: 'loyer', restaurant_id: null }), false)
})

test('salariesIncomplets et validerSalarie', () => {
  assert.deepEqual(salariesIncomplets([rh, { id: 'x', salaire_mensuel: 0, employeur_marque: 'samer' }, { ...rh, id: 'y', employeur_marque: 'samer' }]).map(t => t.id), ['t1', 'x'])
  assert.deepEqual(validerSalarie({ nom: '' }).erreurs, ['Indiquez le nom.', 'Choisissez la société employeur.', 'Indiquez le salaire mensuel.'])
  const ok = validerSalarie({ nom: ' Awa ', employeur_marque: 'alkayan', salaire_mensuel: '250 000', poste: 'RH' })
  assert.deepEqual(ok.erreurs, [])
  assert.equal(ok.ligne.salaire_mensuel, 250000)
  assert.equal(ok.ligne.type_contrat, 'CDI')
  assert.equal(ok.ligne.nom, 'Awa')
})

test('ligneAdministration : mise à pied ajoutée aux absences retenues, sans doublon', () => {
  const saisies = {
    absences_justifiees: [], elements_variables: [], avances: [],
    absences_retenues: [{ date: '2026-11-03', motif: 'Absent' }],
  }
  const l = ligneAdministration({ trav: rh, mois: MOIS, saisies, miseAPied: new Set(['2026-11-03', '2026-11-04']) })
  assert.equal(l.absences_non_justifiees, 2)
  assert.equal(l.jours_pointes, 23)
  assert.equal(l.du, 230000)
  assert.equal(l.jours_mise_a_pied, 2)
})

test('construireEtatAdministration transmet la mise à pied', () => {
  const lignes = construireEtatAdministration({ travailleurs: [rh], mois: MOIS, miseAPied: { t1: new Set(['2026-11-03']) } })
  assert.equal(lignes[0].jours_mise_a_pied, 1)
  assert.equal(lignes[0].jours_pointes, 24)
})

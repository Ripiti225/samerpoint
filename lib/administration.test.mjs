// Tests de lib/administration.js — expirations, déclarations, rappels, saisie.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  declarationsASuivre, datesSurveillees, etatDate, etatElement, libelleDelai, libellePeriode, messageRappels, occurrences,
  peutVoirAdministration, rappels, rappelsANotifier, validerElement,
} from './administration.js'

const AUJ = '2026-11-30'
const cnps = { id: 'cnps', titre: 'CNPS', periodicite: 'mensuel', jour: 15, marques: ['samer', 'alkayan'], a_confirmer: true, actif: true }
const disa = { id: 'disa', titre: 'DISA', periodicite: 'annuel', jour: 31, mois: 1, marques: ['samer'], actif: true }

test('peutVoirAdministration : manager (et directeur) seulement', () => {
  assert.equal(peutVoirAdministration('manager'), true)
  assert.equal(peutVoirAdministration('directeur'), true)
  assert.equal(peutVoirAdministration('rh'), false)
  assert.equal(peutVoirAdministration('gerant'), false)
})

test('etatDate : expiré, bientôt (≤ 30 j), ok, sans date', () => {
  assert.equal(etatDate('2026-11-29', AUJ), 'expire')
  assert.equal(etatDate('2026-11-30', AUJ), 'bientot')
  assert.equal(etatDate('2026-12-30', AUJ), 'bientot')
  assert.equal(etatDate('2026-12-31', AUJ), 'ok')
  assert.equal(etatDate(null, AUJ), null)
  assert.equal(etatDate('pas une date', AUJ), null)
})

test('datesSurveillees : véhicule = assurance, visite, vignette ; élément clos ignoré', () => {
  const moto = { id: 'm', type: 'vehicule', titre: 'Moto 1', statut: 'actif', details: { assurance: '2026-12-10', visite: '2027-05-01', vignette: '' } }
  assert.deepEqual(datesSurveillees(moto).map(d => d.libelle), ['assurance', 'visite technique'])
  assert.equal(etatElement(moto, AUJ), 'bientot')
  assert.deepEqual(datesSurveillees({ ...moto, statut: 'termine' }), [])
  assert.deepEqual(datesSurveillees({ id: 'c', type: 'controle', titre: 'x', statut: 'clos', date_expiration: '2026-12-01' }), [])
})

test('occurrences : mensuel = mois M avant le 15 de M+1, décembre passe à janvier', () => {
  const o = occurrences(cnps, '2026-11-01', '2027-01-31')
  assert.deepEqual(o, [
    { periode: '2026-10', date: '2026-11-15' },
    { periode: '2026-11', date: '2026-12-15' },
    { periode: '2026-12', date: '2027-01-15' },
  ])
})

test('occurrences : jour 31 ramené au dernier jour du mois ; trimestriel ; annuel', () => {
  const fin = occurrences({ ...cnps, jour: 31 }, '2027-02-01', '2027-03-01')
  assert.deepEqual(fin, [{ periode: '2027-01', date: '2027-02-28' }])
  const t = occurrences({ id: 't', periodicite: 'trimestriel', jour: 15 }, '2026-10-01', '2027-01-31')
  assert.deepEqual(t, [{ periode: '2026-T3', date: '2026-10-15' }, { periode: '2026-T4', date: '2027-01-15' }])
  assert.deepEqual(occurrences(disa, '2026-01-01', '2027-12-31'), [{ periode: '2025', date: '2026-01-31' }, { periode: '2026', date: '2027-01-31' }])
  assert.deepEqual(occurrences({ ...cnps, actif: false }, '2026-11-01', '2026-12-31'), [])
})

test('libellePeriode : mois, trimestre, année', () => {
  assert.equal(libellePeriode('2026-11'), 'novembre 2026')
  assert.equal(libellePeriode('2026-T1'), '1er trimestre 2026')
  assert.equal(libellePeriode('2026-T4'), '4e trimestre 2026')
  assert.equal(libellePeriode('2026'), 'année 2026')
})

test('declarationsASuivre : en retard non faite gardée, faite pour tous retirée, à venir gardée', () => {
  const faites = [
    { echeance_id: 'cnps', periode: '2026-09', marque: 'samer' }, { echeance_id: 'cnps', periode: '2026-09', marque: 'alkayan' },
    { echeance_id: 'cnps', periode: '2026-10', marque: 'samer' },
  ]
  const r = declarationsASuivre({ echeances: [cnps], faites, aujourdhui: AUJ, horizon: 20, retardMax: 60 })
  assert.deepEqual(r.map(x => [x.periode, x.delai, x.marquesAFaire]), [['2026-10', -15, ['alkayan']], ['2026-11', 15, ['samer', 'alkayan']]])
})

test('rappels : expirations et déclarations mêlées, du plus urgent au plus lointain', () => {
  const elements = [
    { id: 'rccm', type: 'document', titre: 'Attestation CNPS', statut: 'actif', date_expiration: '2026-12-05', marque: 'samer', organisme: 'CNPS' },
    { id: 'loin', type: 'document', titre: 'Très loin', statut: 'actif', date_expiration: '2028-01-01' },
  ]
  const r = rappels({ elements, echeances: [{ ...cnps, created_at: '2026-11-01T10:00:00Z' }], faites: [], aujourdhui: AUJ, horizonDeclaration: 20 })
  assert.deepEqual(r.map(x => x.sorte), ['declaration', 'expiration', 'declaration'])
  assert.equal(r[0].delai, -15)
  assert.equal(r[1].titre, 'Attestation CNPS : expire')
  assert.equal(r[1].detail, 'CNPS · Chez Samer')
  assert.match(r[0].detail, /date à confirmer/)
  const recente = rappels({ elements: [], echeances: [{ ...cnps, created_at: '2026-11-20' }], faites: [], aujourdhui: AUJ, horizonDeclaration: 20 })
  assert.deepEqual(recente.map(x => x.date), ['2026-12-15'])
})

test('rappelsANotifier : J-30, J-7, J0 pour les expirations ; J-7 et J0 pour les déclarations', () => {
  const elements = [
    { id: 'a', type: 'document', titre: 'A', statut: 'actif', date_expiration: '2026-12-30' },
    { id: 'b', type: 'document', titre: 'B', statut: 'actif', date_expiration: '2026-12-07' },
    { id: 'c', type: 'document', titre: 'C', statut: 'actif', date_expiration: '2026-12-08' },
  ]
  const r = rappelsANotifier({ elements, echeances: [{ ...cnps, jour: 7 }], faites: [], aujourdhui: AUJ })
  assert.deepEqual(r.map(x => x.cleEnvoi).sort(), ['decl-cnps-2026-11-J7', 'exp-a-date_expiration-2026-12-30-J30', 'exp-b-date_expiration-2026-12-07-J7'])
})

test('messageRappels : un seul ou plusieurs', () => {
  assert.equal(messageRappels([]), null)
  const un = messageRappels([{ titre: 'RCCM : expire', date: '2026-12-07', delai: 7, detail: 'Chez Samer' }])
  assert.equal(un.titre, '🏛️ RCCM : expire')
  assert.equal(un.corps, 'Le 07/12/2026 (dans 7 jours) · Chez Samer')
  const plusieurs = messageRappels([1, 2, 3, 4].map(i => ({ titre: `R${i}`, delai: 0 })))
  assert.equal(plusieurs.titre, '🏛️ Administration : 4 rappels')
  assert.match(plusieurs.corps, /et 1 autres\.$/)
})

test('libelleDelai', () => {
  assert.equal(libelleDelai(0), 'aujourd\'hui')
  assert.equal(libelleDelai(1), 'demain')
  assert.equal(libelleDelai(12), 'dans 12 jours')
  assert.equal(libelleDelai(-1), 'depuis hier')
  assert.equal(libelleDelai(-3), 'depuis 3 jours')
})

test('validerElement : nom obligatoire, vides à null, details, dates et montant contrôlés', () => {
  assert.deepEqual(validerElement({ titre: ' ' }, 'document').erreurs, ['Donnez un nom à ce dossier.'])
  const v = validerElement({ titre: ' Moto 1 ', marque: 'samer', details: { immatriculation: 'AB 123', assurance: '2026-12-10', genre: '' } }, 'vehicule')
  assert.deepEqual(v.erreurs, [])
  assert.equal(v.ligne.titre, 'Moto 1')
  assert.deepEqual(v.ligne.details, { immatriculation: 'AB 123', assurance: '2026-12-10' })
  assert.equal(v.ligne.statut, 'actif')
  const c = validerElement({ titre: 'CIE', montant: '45 000', date_expiration: '31/12/2026' }, 'contrat')
  assert.match(c.erreurs[0], /Date invalide/)
  const ok = validerElement({ titre: 'CIE', montant: '45 000 F' }, 'contrat')
  assert.equal(ok.ligne.montant, 45000)
  assert.equal(validerElement({ titre: 'Hygiène', statut: 'clos' }, 'controle').ligne.statut, 'clos')
  assert.equal(validerElement({ titre: 'Hygiène' }, 'controle').ligne.statut, 'ouvert')
  assert.deepEqual(validerElement({ titre: 'x' }, 'inconnu').erreurs, ['Type de dossier inconnu.'])
})

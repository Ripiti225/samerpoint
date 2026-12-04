// node lib/lettreSanction.test.mjs
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { corpsLettreSanction, lettreSanctionPossible, objetLettreSanction } from './lettreSanction.js'

const base = {
  travailleur_nom: 'Koffi <Yao>', motif: 'Retard répété', description: 'Trois retards',
  envoyee_at: '2026-11-20T09:00:00Z', created_at: '2026-11-19T09:00:00Z', reponse_recuperee_at: '2026-11-24T09:00:00Z',
}

describe('lettreSanctionPossible', () => {
  test('pas de lettre sans sanction ni pour « Aucune sanction »', () => {
    assert.equal(lettreSanctionPossible({ ...base, sanction: null }), false)
    assert.equal(lettreSanctionPossible({ ...base, sanction: 'aucune' }), false)
    assert.equal(lettreSanctionPossible({ ...base, sanction: 'blame' }), true)
  })
})

describe('objetLettreSanction', () => {
  test('objet avec le libellé', () => {
    assert.equal(objetLettreSanction({ ...base, sanction: 'avertissement' }), 'Notification de sanction disciplinaire — Avertissement écrit')
  })
})

describe('corpsLettreSanction', () => {
  test('rappel de la demande, de la réponse et échappement', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'avertissement' })
    assert.match(h, /20 novembre 2026/)
    assert.match(h, /24 novembre 2026/)
    assert.match(h, /Retard répété/)
    assert.match(h, /dossier personnel/)
    assert.doesNotMatch(h, /<Yao>/)
  })
  test('mise à pied : dates, nombre de jours, reprise le lendemain', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'mise_a_pied', mise_a_pied_debut: '2026-12-05', mise_a_pied_fin: '2026-12-07' })
    assert.match(h, /5 décembre 2026/)
    assert.match(h, /7 décembre 2026/)
    assert.match(h, /3 jours/)
    assert.match(h, /8 décembre 2026/)
    assert.match(h, /ne vous sera pas versé/)
  })
  test('licenciement : pas de calcul de préavis, renvoi à la RH', () => {
    const h = corpsLettreSanction({ ...base, sanction: 'licenciement' })
    assert.match(h, /licenciement pour faute/)
    assert.match(h, /ressources humaines/)
  })
  test('autre : le texte saisi', () => {
    assert.match(corpsLettreSanction({ ...base, sanction: 'autre', sanction_autre: 'Changement de poste' }), /Changement de poste/)
  })
})

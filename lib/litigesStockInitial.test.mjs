// ──────────────────────────────────────────────────────────────────────────────
// Litiges de stock initial : libellés, pastille « À revoir », avertissement.
// ──────────────────────────────────────────────────────────────────────────────
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { libelleLitigeStock, litigesEnAttenteParPoint, texteLitigesNonDecides } from './litigesStockInitial.js'

test('libellé selon le statut et le statut de la caisse', () => {
  assert.equal(libelleLitigeStock('appliquee', 'SANS_LITIGE'),
    'Sans litige : la caissière du soir avait mal compté, rien ne manque')
  assert.equal(libelleLitigeStock('appliquee', 'RECONNUE_SORTANT'),
    'Réglé sur place avec le code de la caissière du soir')
  assert.equal(libelleLitigeStock('appliquee', 'VALIDEE_MANAGER'),
    'Réglé sur place avec le code d’un manager')
  assert.equal(libelleLitigeStock('appliquee', null), 'Réglé sur place')
  assert.equal(libelleLitigeStock('information', 'SANS_LITIGE'), 'Pour information')
  assert.equal(libelleLitigeStock('validee', 'A_VALIDER'), 'Validé : le sortant paie')
  assert.equal(libelleLitigeStock('annulee', 'A_VALIDER'), 'Annulé : le caissier sur place paie')
  assert.equal(libelleLitigeStock('en_attente', 'A_VALIDER'), null)
})

test('compte les litiges en attente par point, sortant et sur place', () => {
  const res = litigesEnAttenteParPoint([
    { point_sortant_id: 'p28', point_place_id: 'p29' },
    { point_sortant_id: 'p28', point_place_id: 'p28' },
    { point_sortant_id: null, point_place_id: 'p30' },
  ])
  assert.deepEqual(res, { p28: 2, p29: 1, p30: 1 })
  assert.deepEqual(litigesEnAttenteParPoint(null), {})
})

test('texte de l’avertissement avant vérification', () => {
  assert.equal(texteLitigesNonDecides(0), null)
  assert.equal(texteLitigesNonDecides(1), '1 litige de stock initial non décidé')
  assert.equal(texteLitigesNonDecides(3), '3 litiges de stock initial non décidés')
})

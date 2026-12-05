// node lib/statsPOSReponse.test.mjs
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { CALCUL_TROP_LONG, POS_NON_INSTALLE, SANS_SESSION, reponseStatsPOS } from './statsPOSReponse.js'

describe('reponseStatsPOS', () => {
  test('200 : les données', () => {
    assert.deepEqual(reponseStatsPOS(200, { donnees: [{ s: 'a' }] }), { donnees: [{ s: 'a' }] })
  })
  test('401 (pas de session ou session expirée) : se reconnecter avec son code', () => {
    assert.deepEqual(reponseStatsPOS(401, { erreur: 'Session expirée', code: 'session' }), { erreur: SANS_SESSION })
    assert.match(SANS_SESSION, /reconnectez-vous avec votre code/)
  })
  test('fonction du POS absente : POS_NON_INSTALLE', () => {
    assert.deepEqual(reponseStatsPOS(404, { erreur: 'x', code: 'PGRST202' }), { erreur: POS_NON_INSTALLE })
  })
  test('calcul trop long', () => {
    assert.deepEqual(reponseStatsPOS(502, { erreur: 'timeout', code: '57014' }), { erreur: CALCUL_TROP_LONG })
  })
  test('autre erreur : message du serveur, sinon le code HTTP', () => {
    assert.deepEqual(reponseStatsPOS(400, { erreur: 'Paramètres invalides.' }), { erreur: 'Paramètres invalides.' })
    assert.deepEqual(reponseStatsPOS(500, null), { erreur: 'Erreur 500' })
  })
})

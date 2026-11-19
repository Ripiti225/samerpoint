// Tests de lib/sessionJetons.js — jetons de session serveur par compte.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { aRafraichir, avecJetons, extraireSession, lireStockage, refusDefinitif, sansJetons } from './sessionJetons.js'

const session = { access_token: 'a', refresh_token: 'r', expires_at: 1000, token_type: 'bearer', user: { id: 'x' } }

test('on ne garde que les trois champs utiles, et rien d’incomplet', () => {
  assert.deepEqual(extraireSession(session), { access_token: 'a', refresh_token: 'r', expires_at: 1000 })
  assert.equal(extraireSession(null), null)
  assert.equal(extraireSession({ ...session, refresh_token: '' }), null)
  assert.equal(extraireSession({ ...session, expires_at: '1000' }), null)
})

test('un stockage abîmé redonne un état vide, une entrée abîmée est écartée', () => {
  assert.deepEqual(lireStockage(null), { courant: null, jetons: {} })
  assert.deepEqual(lireStockage('{pas du json'), { courant: null, jetons: {} })
  const brut = JSON.stringify({ courant: 'u1', jetons: { u1: session, u2: { access_token: 'x' } } })
  assert.deepEqual(lireStockage(brut), { courant: 'u1', jetons: { u1: { access_token: 'a', refresh_token: 'r', expires_at: 1000 } } })
})

test('on rafraîchit une minute avant l’expiration', () => {
  assert.equal(aRafraichir({ expires_at: 1000 }, 900), false)
  assert.equal(aRafraichir({ expires_at: 1000 }, 940), true)
  assert.equal(aRafraichir({ expires_at: 1000 }, 1200), true)
})

test('chaque compte garde son jeton, sans toucher aux autres ni à l’état d’origine', () => {
  const vide = { courant: null, jetons: {} }
  const un = avecJetons(vide, 'u1', { access_token: 'a1', refresh_token: 'r1', expires_at: 1 })
  const deux = avecJetons(un, 'u2', { access_token: 'a2', refresh_token: 'r2', expires_at: 2 })
  assert.deepEqual(Object.keys(deux.jetons), ['u1', 'u2'])
  assert.deepEqual(vide.jetons, {}, 'état d’origine intact')
  assert.deepEqual(Object.keys(sansJetons(deux, 'u1').jetons), ['u2'])
  assert.deepEqual(Object.keys(deux.jetons), ['u1', 'u2'])
})

test('seul un refus du serveur fait oublier un jeton, pas une coupure', () => {
  assert.equal(refusDefinitif({ status: 400 }), true)
  assert.equal(refusDefinitif({ status: 401 }), true)
  assert.equal(refusDefinitif({ status: 0 }), false)
  assert.equal(refusDefinitif({ status: 503 }), false)
  assert.equal(refusDefinitif(new TypeError('Network request failed')), false)
  assert.equal(refusDefinitif(null), false)
})

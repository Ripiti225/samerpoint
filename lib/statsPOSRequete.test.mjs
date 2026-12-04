// Tests de lib/statsPOSRequete.js — requêtes acceptées par la fonction serveur stats-pos.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { MAX_SERVICES, validerRequeteStats } from './statsPOSRequete.js'

const R = '0a8f6b1e-4c2d-4e5f-9a7b-1c2d3e4f5a6b'

test('accepte les 5 statistiques avec leurs paramètres', () => {
  assert.deepEqual(validerRequeteStats({ fonction: 'stats_dashboard', params: { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: R } }),
    { ok: true, fonction: 'stats_dashboard', params: { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: R } })
  assert.equal(validerRequeteStats({ fonction: 'stats_plats', params: { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: null } }).ok, true)
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: { p_debut: '2026-12-01', p_fin: '2026-12-04' } }).ok, true)
  assert.equal(validerRequeteStats({ fonction: 'kdo_services', params: { p_services: [R] } }).ok, true)
  assert.equal(validerRequeteStats({ fonction: 'plats_services', params: { p_services: [R, R] } }).ok, true)
})

test('« tous les restaurants » : p_restaurant absent devient null', () => {
  assert.deepEqual(validerRequeteStats({ fonction: 'stats_plats', params: { p_debut: '2026-12-01', p_fin: '2026-12-04' } }).params,
    { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: null })
})

test('refuse toute autre fonction du POS', () => {
  for (const fonction of ['siege_ventes', 'connexion_utilisateur', '__proto__', 'constructor', undefined]) {
    assert.deepEqual(validerRequeteStats({ fonction, params: {} }), { ok: false, erreur: 'Statistique inconnue.' })
  }
})

test('refuse un paramètre en trop, manquant ou mal formé', () => {
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: null } }).erreur, 'Paramètre inattendu.')
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: { p_debut: '2026-12-01' } }).erreur, 'Paramètre invalide : p_fin.')
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: { p_debut: "2026-12-01'; drop table x;--", p_fin: '2026-12-04' } }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: { p_debut: '2026-13-45', p_fin: '2026-12-04' } }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'stats_dashboard', params: { p_debut: '2026-12-01', p_fin: '2026-12-04', p_restaurant: 'tous' } }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'kdo_services', params: { p_services: [] } }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'kdo_services', params: { p_services: ['pas-un-uuid'] } }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'kdo_services', params: { p_services: Array(MAX_SERVICES + 1).fill(R) } }).ok, false)
})

test('refuse une requête illisible', () => {
  assert.equal(validerRequeteStats(null).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'stats_services', params: [] }).ok, false)
  assert.equal(validerRequeteStats({ fonction: 'stats_services' }).ok, false)
})

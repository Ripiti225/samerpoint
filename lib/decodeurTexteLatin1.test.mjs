// node lib/decodeurTexteLatin1.test.mjs
//
// Reproduit l'application installée : le TextDecoder d'Expo (Hermes) ne
// connaît que l'UTF-8, et jsPDF (via fast-png) crée un décodeur « latin1 »
// dès son chargement → « Unknown encoding: latin1 », aucun PDF possible.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

const TextDecoderNavigateur = globalThis.TextDecoder

// Même comportement que node_modules/expo/src/winter/TextDecoder.ts.
class TextDecoderExpo {
  constructor(label = 'utf-8') {
    const l = String(label).trim().toLowerCase()
    if (!['utf-8', 'utf8', 'unicode-1-1-utf-8'].includes(l)) {
      throw new RangeError(`Unknown encoding: ${label} (normalized: ${l})`)
    }
    this.interne = new TextDecoderNavigateur('utf-8')
  }

  decode(o) { return this.interne.decode(o) }
}

globalThis.TextDecoder = TextDecoderExpo
const { installerDecodeurLatin1 } = await import('./decodeurTexteLatin1.js')

describe('installerDecodeurLatin1', () => {
  test('sans le correctif, le décodeur Expo refuse latin1', () => {
    assert.throws(() => new TextDecoderExpo('latin1'), /Unknown encoding/)
  })

  test('après installation, latin1 décode octet par octet', () => {
    installerDecodeurLatin1()
    const d = new globalThis.TextDecoder('latin1')
    assert.equal(d.decode(new Uint8Array([0x43, 0x61, 0x66, 0xe9])), 'Café')
    assert.equal(d.decode(), '')
    assert.equal(new globalThis.TextDecoder('ISO-8859-1').decode(new Uint8Array([0x41])), 'A')
  })

  test('UTF-8 reste confié au décodeur d’origine', () => {
    installerDecodeurLatin1()
    const d = new globalThis.TextDecoder('utf-8')
    assert.ok(d instanceof TextDecoderExpo)
    assert.equal(d.decode(new Uint8Array([0x43, 0x61, 0x66, 0xc3, 0xa9])), 'Café')
    assert.ok(new globalThis.TextDecoder() instanceof TextDecoderExpo)
  })

  test('installer deux fois ne change rien', () => {
    installerDecodeurLatin1()
    const premier = globalThis.TextDecoder
    installerDecodeurLatin1()
    assert.equal(globalThis.TextDecoder, premier)
  })

  test('jsPDF (version navigateur, celle de l’app) se charge et produit un PDF', async () => {
    installerDecodeurLatin1()
    const { jsPDF } = await import('../node_modules/jspdf/dist/jspdf.es.min.js')
    const doc = new jsPDF()
    doc.text('Contrat', 10, 10)
    assert.ok(doc.output().startsWith('%PDF'))
  })
})

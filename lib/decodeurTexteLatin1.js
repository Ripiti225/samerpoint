// ──────────────────────────────────────────────────────────────────────────────
// Décodeur « latin1 » pour l'application installée.
//
// Le TextDecoder qu'Expo installe sur téléphone (Hermes) ne connaît que l'UTF-8.
// jsPDF charge fast-png, qui fait `new TextDecoder('latin1')` dès son
// chargement : sans ce correctif, jsPDF plante (« Unknown encoding: latin1 »)
// et aucun contrat ne peut être signé ni téléchargé dans l'app. Le web n'est
// pas concerné : le navigateur connaît latin1, rien n'est alors remplacé.
//
// À importer AVANT jspdf (première ligne de lib/pdfContrat.js, et dans
// app/_layout.tsx pour les autres exports PDF qui le chargent à la demande).
// ──────────────────────────────────────────────────────────────────────────────

const LIBELLES_LATIN1 = new Set([
  'latin1', 'l1', 'iso-8859-1', 'iso8859-1', 'iso_8859-1', 'cp819', 'ascii', 'us-ascii',
  'windows-1252', 'cp1252', 'x-cp1252',
])
const TRANCHE = 8192

class DecodeurLatin1 {
  constructor() {
    this.encoding = 'windows-1252'
    this.fatal = false
    this.ignoreBOM = false
  }

  decode(entree) {
    if (!entree) return ''
    const octets = ArrayBuffer.isView(entree)
      ? new Uint8Array(entree.buffer, entree.byteOffset, entree.byteLength)
      : new Uint8Array(entree)
    let texte = ''
    for (let i = 0; i < octets.length; i += TRANCHE) {
      texte += String.fromCharCode.apply(null, octets.subarray(i, i + TRANCHE))
    }
    return texte
  }
}

function connaitLatin1(Decodeur) {
  try { new Decodeur('latin1'); return true } catch { return false }
}

export function installerDecodeurLatin1() {
  const Origine = globalThis.TextDecoder
  if (typeof Origine !== 'function' || connaitLatin1(Origine)) return

  function TextDecoder(label = 'utf-8', options) {
    if (LIBELLES_LATIN1.has(String(label).trim().toLowerCase())) return new DecodeurLatin1()
    return new Origine(label, options)
  }
  Object.defineProperty(globalThis, 'TextDecoder', { value: TextDecoder, writable: true, configurable: true })
}

installerDecodeurLatin1()

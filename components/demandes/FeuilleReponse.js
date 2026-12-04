// ──────────────────────────────────────────────────────────────────────────────
// « Réponse récupérée » : note et photo facultatives, sanction obligatoire.
// La vérification est celle de lib/sanctions.js (doublée par les CHECK SQL).
// ──────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'
import { Image, Text, TouchableOpacity, View } from 'react-native'

import ChampDate from '../ChampDate'
import { Bouton, Champ, Feuille, Libelle, Puces } from '../ui/EcranModerne'
import { miniature } from '../../lib/miniature'
import { estPhotoEnAttente } from '../../lib/photoQueue'
import { MISE_A_PIED_MAX_JOURS, SANCTIONS, nbJoursMiseAPied, verifierSanction } from '../../lib/sanctions'
import { usePhoto } from '../../lib/usePhoto'

const VIDE = { note: '', photo: null, sanction: null, autre: '', debut: '', fin: '' }

export default function FeuilleReponse({ visible, demande, saving, styles, colors, accent, onFermer, onConfirmer }) {
  const { prendrePhoto, choisirPhoto } = usePhoto()
  const [f, setF] = useState(VIDE)
  const [photoEnCours, setPhotoEnCours] = useState(false)
  const [erreurPhoto, setErreurPhoto] = useState(null)

  useEffect(() => { if (visible) { setF(VIDE); setErreurPhoto(null) } }, [visible, demande?.id])

  const maj = champs => setF(prev => ({ ...prev, ...champs }))
  const verif = verifierSanction(f)
  const nbJours = nbJoursMiseAPied(f.debut, f.fin)

  async function ajouterPhoto(source) {
    setPhotoEnCours(true)
    setErreurPhoto(null)
    try {
      const url = source === 'galerie' ? await choisirPhoto('reponses_explication') : await prendrePhoto('reponses_explication')
      if (!url) return
      if (estPhotoEnAttente(url)) {
        setErreurPhoto("Pas de connexion : la photo n'est pas partie. Reprends-la quand le réseau revient.")
        return
      }
      maj({ photo: url })
    } finally {
      setPhotoEnCours(false)
    }
  }

  return (
    <Feuille visible={visible} titre="Réponse récupérée" sous={demande?.travailleur_nom || null} styles={styles} onFermer={onFermer}>
      <Libelle styles={styles}>Note sur la réponse (facultatif)</Libelle>
      <Champ styles={styles} colors={colors} multiline placeholder="Ce que dit le travailleur…"
        value={f.note} onChangeText={note => maj({ note })} />

      <Libelle styles={styles}>Photo de la réponse (facultatif)</Libelle>
      {f.photo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <Image source={{ uri: miniature(f.photo, 72) }} style={{ width: 72, height: 72, borderRadius: 10 }} />
          <TouchableOpacity onPress={() => maj({ photo: null })} hitSlop={10}>
            <Text style={{ color: '#C2462B', fontWeight: '700' }}>Retirer la photo</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <Bouton label={photoEnCours ? 'Envoi…' : '📷 Appareil'} couleur={accent} variante="contour" flex styles={styles}
            onPress={() => ajouterPhoto('appareil')} disabled={photoEnCours} />
          <Bouton label="🖼️ Galerie" couleur={accent} variante="contour" flex styles={styles}
            onPress={() => ajouterPhoto('galerie')} disabled={photoEnCours} />
        </View>
      )}
      {erreurPhoto ? <Text style={[styles.hint, { color: '#C2462B', marginTop: -6 }]}>{erreurPhoto}</Text> : null}

      <Libelle styles={styles}>Sanction décidée (obligatoire)</Libelle>
      <View style={{ marginBottom: 12 }}>
        <Puces styles={styles} petit actif={f.sanction}
          elements={SANCTIONS.map(s => ({ cle: s.cle, label: s.label }))}
          onChoisir={sanction => maj({ sanction })} />
      </View>

      {f.sanction === 'mise_a_pied' && (
        <View>
          <ChampDate label="Premier jour" valeur={f.debut} couleur={accent}
            onChange={debut => maj({ debut, fin: f.fin && f.fin < debut ? '' : f.fin })} />
          <ChampDate label="Dernier jour" valeur={f.fin} couleur={accent} minDate={f.debut || undefined}
            onChange={fin => maj({ fin })} />
          <Text style={[styles.hint, { marginBottom: 12 }]}>
            {nbJours > 0 ? `${nbJours} jour${nbJours > 1 ? 's' : ''} sans salaire · ` : ''}{MISE_A_PIED_MAX_JOURS} jours au plus · retenus sur la paie
          </Text>
        </View>
      )}

      {f.sanction === 'autre' && (
        <Champ styles={styles} colors={colors} placeholder="Ex : changement de poste" value={f.autre} onChangeText={autre => maj({ autre })} />
      )}

      <Bouton label={saving ? '…' : '✅ Confirmer'} variante="plein" couleur="#3B8D2F" grand styles={styles}
        onPress={() => onConfirmer(f)} disabled={saving || photoEnCours || !verif.ok} />
      {!verif.ok ? <Text style={styles.hint}>{verif.erreur}</Text> : null}
    </Feuille>
  )
}

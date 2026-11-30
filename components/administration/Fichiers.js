// Administration : pièces jointes d'un dossier (photos dans le bucket photos,
// PDF dans documents-pdf). Toucher une pièce l'ouvre ; « Retirer » l'enlève du
// dossier (le fichier reste dans le stockage).
import { useState } from 'react'
import { ActivityIndicator, Alert, Image, Linking, Text, TouchableOpacity, View } from 'react-native'

import { envoyerPdf } from '../../lib/administrationDb'
import { miniature } from '../../lib/miniature'
import { usePhoto } from '../../lib/usePhoto'

const MAX_FICHIERS = 10

export default function Fichiers({ fichiers = [], onChange, styles, colors, accent, lectureSeule = false }) {
  const { choisirPhoto } = usePhoto()
  const [envoi, setEnvoi] = useState(null)   // 'photo' | 'pdf'

  async function ajouter(sorte) {
    if (fichiers.length >= MAX_FICHIERS) { Alert.alert('Pièces jointes', `${MAX_FICHIERS} pièces au plus par dossier.`); return }
    setEnvoi(sorte)
    try {
      const f = sorte === 'pdf'
        ? await envoyerPdf()
        : await choisirPhoto('administration').then(url => (url ? { url, type: 'photo', nom: 'Photo' } : null))
      if (f) onChange([...fichiers, f])
    } catch (e) {
      Alert.alert('Pièce jointe', e?.message || 'L\'envoi a échoué. Réessayez.')
    } finally {
      setEnvoi(null)
    }
  }

  function retirer(i) {
    Alert.alert('Retirer cette pièce ?', 'Elle ne sera plus jointe à ce dossier.', [
      { text: 'Garder', style: 'cancel' },
      { text: 'Retirer', style: 'destructive', onPress: () => onChange(fichiers.filter((_, j) => j !== i)) },
    ])
  }

  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={styles.label}>Pièces jointes</Text>
      {!fichiers.length && <Text style={[styles.carteSous, { marginBottom: 8 }]}>Aucune pièce jointe.</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
        {fichiers.map((f, i) => (
          <View key={`${f.url}-${i}`} style={{ width: 96, alignItems: 'center' }}>
            <TouchableOpacity onPress={() => Linking.openURL(f.url).catch(() => Alert.alert('Ouverture impossible', 'Le fichier n\'a pas pu être ouvert.'))}
              accessibilityRole="link" accessibilityLabel={`Ouvrir ${f.nom || (f.type === 'pdf' ? 'le PDF' : 'la photo')}`}
              style={{ width: 96, height: 96, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}>
              {f.type === 'pdf'
                ? <Text style={{ fontSize: 30 }}>📄</Text>
                : <Image source={{ uri: miniature(f.url, 96) }} style={{ width: 96, height: 96 }} resizeMode="cover" />}
            </TouchableOpacity>
            <Text numberOfLines={1} style={[styles.carteSous, { maxWidth: 96 }]}>{f.nom || (f.type === 'pdf' ? 'PDF' : 'Photo')}</Text>
            {!lectureSeule && (
              <TouchableOpacity onPress={() => retirer(i)} style={{ minHeight: 32, justifyContent: 'center' }}>
                <Text style={{ color: '#B91C1C', fontSize: 12, fontWeight: '700' }}>Retirer</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </View>
      {!lectureSeule && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity onPress={() => ajouter('photo')} disabled={!!envoi}
            style={[styles.bouton, { flex: 1, minHeight: 48, backgroundColor: `${accent}1C` }]}>
            {envoi === 'photo' ? <ActivityIndicator color={accent} /> : <Text style={[styles.boutonTxt, { color: accent }]}>📷 Photo</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => ajouter('pdf')} disabled={!!envoi}
            style={[styles.bouton, { flex: 1, minHeight: 48, backgroundColor: `${accent}1C` }]}>
            {envoi === 'pdf' ? <ActivityIndicator color={accent} /> : <Text style={[styles.boutonTxt, { color: accent }]}>📄 PDF</Text>}
          </TouchableOpacity>
        </View>
      )}
    </View>
  )
}

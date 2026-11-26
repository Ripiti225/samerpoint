// Photos d'une facture fournisseur (Déductions gérant) : jusqu'à
// MAX_PHOTOS_FACTURE vignettes, chacune retirable, et « Ajouter une photo »
// tant que le maximum n'est pas atteint. Une seule suffit pour « Photo OK ».
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { MAX_PHOTOS_FACTURE } from '../../lib/photosFacture'
import PhotoJustificatif from '../PhotoJustificatif'
import { Etiquette, useStyleChaleureux } from '../ui/StyleChaleureux'

export default function BlocPhotosFacture({ photos, valide, requis, label, onAjouter, onRetirer, uploading }) {
  const { p, styles } = useStyleChaleureux()
  const manque = requis && !valide
  const plein = photos.length >= MAX_PHOTOS_FACTURE
  return (
    <View style={[styles.photo, manque && styles.photoRequise]}>
      <View style={[styles.ligne, { marginBottom: 8 }]}>
        <Text style={styles.texteDoux}>
          📷 {label}{requis ? <Text style={{ color: p.erreur }}> *</Text> : null}
          {photos.length > 0 ? <Text style={styles.petitDoux}>{`  ${photos.length} / ${MAX_PHOTOS_FACTURE}`}</Text> : null}
        </Text>
        {valide ? <Etiquette ton="ok" texte="Photo OK" /> : requis ? <Etiquette ton="erreur" texte="Requise" /> : null}
      </View>

      {photos.length > 0 ? (
        <View style={locaux.grille}>
          {photos.map((uri, i) => (
            <View key={uri} style={locaux.case}>
              <PhotoJustificatif uri={uri} style={locaux.vignette} compact />
              <TouchableOpacity style={locaux.retirer} onPress={() => onRetirer(i)} hitSlop={8}
                accessibilityRole="button" accessibilityLabel={`Retirer la photo ${i + 1}`}>
                <Text style={locaux.retirerTxt}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}

      {plein ? (
        <Text style={[styles.petitDoux, { textAlign: 'center' }]}>
          {`Maximum ${MAX_PHOTOS_FACTURE} photos — retirez-en une pour en ajouter une autre`}
        </Text>
      ) : (
        <TouchableOpacity style={styles.photoBouton} onPress={onAjouter} disabled={uploading} accessibilityRole="button"
          accessibilityLabel={photos.length > 0 ? `Ajouter une autre photo : ${label}` : `Ajouter une photo : ${label}`}>
          {uploading
            ? <ActivityIndicator size="small" color={p.accent} />
            : <Text style={styles.photoBoutonTxt}>{photos.length > 0 ? '+ Ajouter une autre photo' : 'Ajouter une photo'}</Text>}
        </TouchableOpacity>
      )}
    </View>
  )
}

const TAILLE_VIGNETTE = 92

const locaux = StyleSheet.create({
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  case: { width: TAILLE_VIGNETTE, height: TAILLE_VIGNETTE },
  vignette: { width: TAILLE_VIGNETTE, height: TAILLE_VIGNETTE, borderRadius: 10 },
  retirer: {
    position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center',
  },
  retirerTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
})

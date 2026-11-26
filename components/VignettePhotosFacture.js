// Vignette d'une facture qui peut avoir plusieurs photos (Déductions gérant) :
// la première photo, avec un badge « ×N » quand il y en a plusieurs.
// Toucher ouvre la visionneuse sur la première ; les autres se parcourent.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import PhotoJustificatif from './PhotoJustificatif'

export default function VignettePhotosFacture({ photos, style, onVoir, compact = true }) {
  if (!photos || photos.length === 0) return null
  return (
    <TouchableOpacity onPress={() => onVoir(photos, 0)} activeOpacity={0.85} accessibilityRole="button"
      accessibilityLabel={photos.length > 1 ? `Voir les ${photos.length} photos de la facture` : 'Voir la photo de la facture'}>
      <View>
        <PhotoJustificatif uri={photos[0]} style={style} compact={compact} />
        {photos.length > 1 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeTxt}>{`×${photos.length}`}</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute', right: 2, bottom: 2, minWidth: 20, paddingHorizontal: 4, height: 18,
    borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center',
  },
  badgeTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
})

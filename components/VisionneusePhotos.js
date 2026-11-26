// Plein écran d'une ou plusieurs photos de facture, avec « ‹ › » et compteur
// quand il y en a plusieurs. `photos` null = fermée.
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import PhotoJustificatif from './PhotoJustificatif'

export default function VisionneusePhotos({ photos, index = 0, onIndex, onFermer, couleur = '#EF9F27' }) {
  const visible = Array.isArray(photos) && photos.length > 0
  const i = visible ? Math.min(Math.max(index, 0), photos.length - 1) : 0
  const plusieurs = visible && photos.length > 1
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onFermer}>
      <View style={styles.voile}>
        <TouchableOpacity style={styles.fermerX} onPress={onFermer} hitSlop={16}
          accessibilityRole="button" accessibilityLabel="Fermer">
          <Text style={styles.fermerXTxt}>✕</Text>
        </TouchableOpacity>
        {plusieurs ? <Text style={styles.compteur}>{`Photo ${i + 1} / ${photos.length}`}</Text> : null}
        {visible ? (
          <PhotoJustificatif key={photos[i]} uri={photos[i]} style={styles.image} resizeMode="contain" />
        ) : null}
        {plusieurs ? (
          <View style={styles.fleches}>
            <TouchableOpacity style={[styles.fleche, i === 0 && styles.flecheOff]} disabled={i === 0}
              onPress={() => onIndex(i - 1)} accessibilityRole="button" accessibilityLabel="Photo précédente">
              <Text style={styles.flecheTxt}>‹</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.fleche, i === photos.length - 1 && styles.flecheOff]}
              disabled={i === photos.length - 1} onPress={() => onIndex(i + 1)}
              accessibilityRole="button" accessibilityLabel="Photo suivante">
              <Text style={styles.flecheTxt}>›</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <TouchableOpacity style={[styles.fermer, { backgroundColor: couleur }]} onPress={onFermer} accessibilityRole="button">
          <Text style={styles.fermerTxt}>Fermer</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  voile: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  fermerX: { position: 'absolute', top: 50, right: 20, zIndex: 10 },
  fermerXTxt: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  compteur: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', marginBottom: 10 },
  image: { width: '92%', height: '65%' },
  fleches: { flexDirection: 'row', gap: 24, marginTop: 14 },
  fleche: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  flecheOff: { opacity: 0.3 },
  flecheTxt: { color: '#FFFFFF', fontSize: 34, fontWeight: '700', marginTop: -4 },
  fermer: { marginTop: 18, borderRadius: 14, paddingHorizontal: 32, paddingVertical: 13 },
  fermerTxt: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
})

import { useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { deciderLitigeStock } from '../lib/correctionStockInitial'
import CarteLitigeStock from './CarteLitigeStock'

// En haut de Vérification : tous les litiges de stock initial en attente du
// restaurant, tous jours confondus. La liste vient du parent, qui s'en sert
// aussi pour les pastilles « À revoir ».
export default function ListeLitigesStockADecider({ litiges, par, onDecide, onOuvrirPoint }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])
  const [enCours, setEnCours] = useState(null)

  async function decider(litige, decision) {
    setEnCours(litige.id)
    try {
      await deciderLitigeStock(litige.id, decision, par)
      await onDecide?.()
    } catch (e) {
      Alert.alert('Décision impossible', e?.message || 'Réessayez plus tard.')
    } finally {
      setEnCours(null)
    }
  }

  if (!litiges?.length) return null

  return (
    <View style={styles.bloc}>
      <Text style={styles.titre}>Litiges de stock initial à décider ({litiges.length})</Text>
      <Text style={styles.aide}>Le stock trouvé le matin ne correspond pas à celui noté la veille au soir.</Text>
      {litiges.map((l) => (
        <CarteLitigeStock
          key={l.id}
          litige={l}
          enCours={enCours === l.id}
          onDecider={decider}
          onOuvrirPoint={onOuvrirPoint}
        />
      ))}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  bloc: {
    marginBottom: 16, padding: 12, borderRadius: 12, borderWidth: 1,
    borderColor: colors.warningDark, backgroundColor: colors.surface,
  },
  titre: { fontSize: 15, fontWeight: '700', color: colors.warningDark },
  aide: { fontSize: 13, color: colors.textMuted, marginTop: 2, marginBottom: 8 },
})

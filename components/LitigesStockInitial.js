import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../context/ThemeContext'
import { chargerLitigesStock, deciderLitigeStock } from '../lib/correctionStockInitial'
import CarteLitigeStock from './CarteLitigeStock'

// Litiges de stock initial d'un point (onglet Stock de Vérification).
export default function LitigesStockInitial({ pointId, par, onDecide }) {
  const { colors } = useTheme()
  const styles = useMemo(() => creerStyles(colors), [colors])
  const [litiges, setLitiges] = useState([])
  const [enCours, setEnCours] = useState(null)

  const charger = useCallback(async () => {
    setLitiges(pointId ? await chargerLitigesStock(pointId) : [])
  }, [pointId])

  useEffect(() => {
    charger()
  }, [charger])

  async function decider(litige, decision) {
    setEnCours(litige.id)
    try {
      await deciderLitigeStock(litige.id, decision, par)
      await charger()
      await onDecide?.()
    } catch (e) {
      Alert.alert('Décision impossible', e?.message || 'Réessayez plus tard.')
    } finally {
      setEnCours(null)
    }
  }

  if (litiges.length === 0) return null

  return (
    <View style={styles.bloc}>
      <Text style={styles.titre}>Litiges de stock initial ({litiges.length})</Text>
      {litiges.map((l) => (
        <CarteLitigeStock key={l.id} litige={l} enCours={enCours === l.id} onDecider={decider} />
      ))}
    </View>
  )
}

const creerStyles = (colors) => StyleSheet.create({
  bloc: { marginBottom: 16 },
  titre: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 },
})

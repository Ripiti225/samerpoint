// Accueil manager / direction / RH : produits à 0 depuis plus de 48 h.
// Toucher le bandeau ouvre Gestion du stock, section Ruptures. Un échec (ou la
// migration pas encore passée) masque le bandeau sans bloquer l'accueil.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'

import { sousTitreBandeau, titreBandeau, voitBandeauRuptures } from '../../lib/rupturesStock'
import { chargerRuptures } from '../../lib/rupturesStockDb'
import { supabase } from '../../lib/supabase'
import Survol from '../ui/Survol'

export default function BandeauRuptures({ role, styles, colors }) {
  const [etat, setEtat] = useState(null)

  useFocusEffect(useCallback(() => {
    if (!voitBandeauRuptures(role)) { setEtat(null); return undefined }
    let vivant = true
    Promise.all([chargerRuptures(), supabase.from('restaurants').select('id, nom')])
      .then(([{ ruptures }, { data }]) => {
        if (vivant) setEtat({ ruptures, restaurants: data || [] })
      })
      .catch(() => { if (vivant) setEtat(null) })
    return () => { vivant = false }
  }, [role]))

  const titre = etat ? titreBandeau(etat.ruptures) : null
  if (!titre) return null
  const sous = sousTitreBandeau(etat.ruptures, etat.restaurants)

  return (
    <Survol onPress={() => router.push({ pathname: '/gestion-stock', params: { ruptures: '1' } })}
      accessibilityRole="button" accessibilityLabel={`${titre}. ${sous}. Ouvrir la gestion du stock.`}
      style={[styles.bandeau, { flexDirection: 'row', alignItems: 'center', gap: 8, borderColor: '#B91C1C55' }]}
      echelle={1.01} styleSurvol={{ borderColor: '#B91C1C99' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '800', color: '#B91C1C' }}>{titre}</Text>
        <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 2 }}>{sous}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
    </Survol>
  )
}

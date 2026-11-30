// Administration : ce qui demande l'attention (expirations à moins de 60 jours
// ou dépassées, déclarations en retard ou dans les 15 jours). Toucher une ligne
// ouvre l'onglet concerné.
import { Text, TouchableOpacity, View } from 'react-native'

import { Vide } from '../ui/EcranModerne'
import { TYPES, formatDate, libelleDelai, rappels } from '../../lib/administration'

export const HORIZON_EXPIRATION = 60
export const HORIZON_DECLARATION = 15

export function rappelsEcran(donnees, aujourdhui) {
  return rappels({ ...donnees, aujourdhui, horizonExpiration: HORIZON_EXPIRATION, horizonDeclaration: HORIZON_DECLARATION })
}

export default function OngletAVenir({ donnees, aujourdhui, onOuvrir, styles, colors }) {
  const liste = rappelsEcran(donnees, aujourdhui)
  return (
    <>
      <Text style={[styles.carteSous, { marginBottom: 12 }]}>
        Expirations dans les {HORIZON_EXPIRATION} jours et déclarations dans les {HORIZON_DECLARATION} jours. Le manager reçoit aussi une notification 30 jours, 7 jours et le jour même (7 jours et le jour même pour les déclarations).
      </Text>
      {!liste.length && <Vide icone="✅" texte="Rien d'urgent" sous="Aucune expiration ni déclaration proche." styles={styles} />}
      {liste.map(r => {
        const couleur = r.delai < 0 ? '#B91C1C' : r.delai <= 7 ? '#C2410C' : colors.textMuted
        const icone = r.sorte === 'declaration' ? '🗓️' : TYPES[r.type]?.onglet === 'Véhicules' ? '🛵' : '📄'
        return (
          <TouchableOpacity key={r.cle} style={[styles.carte, r.delai < 0 && { borderColor: '#B91C1C66', borderWidth: 1.5 }]} activeOpacity={0.8}
            onPress={() => onOuvrir(r.sorte === 'declaration' ? 'declarations' : r.type)} accessibilityRole="button" accessibilityLabel={`${r.titre}, ${libelleDelai(r.delai)}`}>
            <View style={styles.carteTop}>
              <Text style={{ fontSize: 22 }}>{icone}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.carteTitre}>{r.titre}</Text>
                {r.detail ? <Text style={styles.carteSous}>{r.detail}</Text> : null}
                <Text style={[styles.carteSous, { color: couleur, fontWeight: '700' }]}>{formatDate(r.date)} · {libelleDelai(r.delai)}</Text>
              </View>
            </View>
          </TouchableOpacity>
        )
      })}
    </>
  )
}

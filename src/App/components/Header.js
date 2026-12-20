import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './styles';

// Cabeçalho único do app. O paddingTop vem da área segura real do aparelho
// (barra de status / notch / câmera), então funciona igual em Android e iOS.
export default function Header({ titulo, onVoltar }) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <View style={styles.headerLado}>
        {onVoltar && (
          <TouchableOpacity
            onPress={onVoltar}
            style={styles.headerVoltar}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
          >
            <Text style={styles.backButton}>← Voltar</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.headerTitle} numberOfLines={1}>{titulo}</Text>
      {/* espelho do lado esquerdo: mantém o título centralizado */}
      <View style={styles.headerLado} />
    </View>
  );
}

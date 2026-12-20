import React, { useState } from 'react';
import { View, Text, ActivityIndicator, TouchableOpacity, Image, StyleSheet } from 'react-native';

// Indicador de carregamento centralizado
export function Carregando({ mensagem = 'Carregando...' }) {
  return (
    <View style={ui.centro}>
      <ActivityIndicator size="large" color="#2563EB" />
      {!!mensagem && <Text style={ui.centroTexto}>{mensagem}</Text>}
    </View>
  );
}

// Faixa de mensagem: tipo 'erro' | 'sucesso'. Com onTentarNovamente mostra o botão de retry.
export function MensagemStatus({ tipo = 'erro', texto, onTentarNovamente }) {
  if (!texto) return null;
  const erro = tipo === 'erro';
  return (
    <View style={[ui.faixa, erro ? ui.faixaErro : ui.faixaSucesso]} accessibilityLiveRegion="polite">
      <Text style={[ui.faixaTexto, erro ? ui.faixaTextoErro : ui.faixaTextoSucesso]}>{texto}</Text>
      {erro && onTentarNovamente && (
        <TouchableOpacity onPress={onTentarNovamente} style={ui.retry}>
          <Text style={ui.retryTexto}>Tentar novamente</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// O banco não guarda foto de produto/mercado: este bloco ocupa o lugar da imagem.
export function ImagemPlaceholder({ emoji = '🛒', style }) {
  const { resizeMode, ...resto } = StyleSheet.flatten(style) || {};
  const altura = typeof resto.height === 'number' ? resto.height : 80;
  return (
    <View style={[ui.placeholder, resto]}>
      <Text style={{ fontSize: Math.round(altura * 0.4) }}>{emoji}</Text>
    </View>
  );
}

// Imagem remota que cai para o placeholder se a URL falhar (ex.: link expirado)
export function ImagemComFallback({ uri, emoji = '📰', style }) {
  const [falhou, setFalhou] = useState(false);
  if (!uri || falhou) return <ImagemPlaceholder emoji={emoji} style={style} />;
  return <Image source={{ uri }} style={style} onError={() => setFalhou(true)} />;
}

const ui = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centroTexto: { marginTop: 12, fontSize: 14, color: '#6B7280' },
  faixa: { borderRadius: 8, padding: 12, marginBottom: 12, borderWidth: 1 },
  faixaErro: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  faixaSucesso: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  faixaTexto: { fontSize: 14 },
  faixaTextoErro: { color: '#B91C1C' },
  faixaTextoSucesso: { color: '#15803D' },
  retry: { marginTop: 8, alignSelf: 'flex-start' },
  retryTexto: { color: '#2563EB', fontWeight: '600', fontSize: 14 },
  placeholder: { backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' },
});
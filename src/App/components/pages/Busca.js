import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, mensagemErro } from '../utils';
import { Carregando, MensagemStatus, ImagemComFallback } from '../ui';
import { buscarOfertas } from '../services/ofertasService';

export default function Busca({ abrirProduto }) {
  const [termoBusca, setTermoBusca] = useState('');
  const [resultados, setResultados] = useState([]);
  const [primeiraCarga, setPrimeiraCarga] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  // Busca no Supabase a cada mudança do texto (com 400 ms de espera após a última tecla).
  // Termo vazio lista todas as ofertas ativas.
  useEffect(() => {
    let ativo = true; // descarta respostas de buscas que já ficaram para trás
    setBuscando(true);
    setErro('');

    const espera = setTimeout(async () => {
      try {
        const lista = await buscarOfertas(termoBusca, null);
        if (ativo) setResultados(lista);
      } catch (e) {
        if (ativo) setErro(mensagemErro(e, 'Não foi possível buscar agora.'));
      } finally {
        if (ativo) { setBuscando(false); setPrimeiraCarga(false); }
      }
    }, termoBusca.trim() ? 400 : 0);

    return () => { ativo = false; clearTimeout(espera); };
  }, [termoBusca, tentativa]);

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Busca" />

      <View style={styles.searchBarBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="🔍 óleo de soja, arroz, café..."
          placeholderTextColor="#6B7280"
          value={termoBusca}
          onChangeText={setTermoBusca}
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      {primeiraCarga && buscando ? (
        <Carregando mensagem="Buscando..." />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollList} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.sectionSubtitle}>
              Resultados{!erro && !buscando ? ` (${resultados.length})` : ''}
            </Text>
            {buscando && <ActivityIndicator size="small" color="#2563EB" style={{ marginBottom: 12 }} />}
          </View>

          <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={() => setTentativa((n) => n + 1)} />

          {!erro && !buscando && resultados.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Nenhuma promoção encontrada agora.</Text>
            </View>
          )}

          {resultados.map((item) => (
            <TouchableOpacity
              key={item.oferta_id}
              style={styles.cardOferta}
              onPress={() => abrirProduto(item)}
            >
              <View style={styles.cardLeft}>
                <ImagemComFallback uri={item.imagem_url} style={styles.cardImg} />
              </View>
              <View style={styles.cardRight}>
                <Text style={styles.cardSupermercado}>{item.supermercado}</Text>
                <Text style={styles.cardDescricao}>{item.descricao}</Text>
                <View style={styles.precoBox}>
                  <Text style={styles.precoVarejo}>{formatBRL(item.valor_varejo)}</Text>
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
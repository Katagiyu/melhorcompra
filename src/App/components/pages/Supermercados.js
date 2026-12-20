import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { instagramRotulo, mensagemErro } from '../utils';
import { Carregando, MensagemStatus, ImagemPlaceholder } from '../ui';
import { getSupermercados } from '../services/mercadosService';

export default function Supermercados({ abrirMercado }) {
  const [mercados, setMercados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async (puxouParaAtualizar = false) => {
    if (puxouParaAtualizar) setAtualizando(true);
    else setCarregando(true);
    setErro('');
    try {
      setMercados(await getSupermercados());
    } catch (e) {
      setErro(mensagemErro(e, 'Não foi possível carregar os supermercados.'));
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Mercados" />

      {carregando ? (
        <Carregando mensagem="Buscando mercados..." />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollList}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => carregar(true)} />}
        >
          <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={() => carregar()} />

          {!erro && mercados.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Nenhum supermercado ativo no momento.</Text>
            </View>
          )}

          {mercados.map((mercado) => (
            <TouchableOpacity
              key={mercado.supermercado_id}
              style={styles.cardSupermercadoItem}
              onPress={() => abrirMercado(mercado)}
            >
              <ImagemPlaceholder emoji="🏪" style={styles.mercadoImg} />
              <View style={styles.mercadoInfo}>
                <Text style={styles.mercadoNome}>{mercado.supermercado}</Text>
                {!!mercado.endereco && <Text style={styles.mercadoEndereco}>{mercado.endereco}</Text>}
                {!!mercado.instagram && (
                  <Text style={styles.mercadoDistancia}>{instagramRotulo(mercado.instagram)}</Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, melhorOferta, mensagemErro } from '../utils';
import { Carregando, MensagemStatus } from '../ui';
import { getListaInteresse, removerInteresse } from '../services/listaInteresseService';
import { getOfertasPorProdutos } from '../services/ofertasService';

export default function ProdutosFavoritos({ usuarioId, voltar, abrirProduto, irParaAba }) {
  const [favoritos, setFavoritos] = useState([]); // produtos da lista_interesse
  const [ofertas, setOfertas] = useState([]);     // ofertas vigentes desses produtos
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState(null);
  const [removendoId, setRemovendoId] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const itens = await getListaInteresse(usuarioId);
      const ofertasAtivas = await getOfertasPorProdutos(itens.map((i) => i.produto_id));
      setFavoritos(itens);
      setOfertas(ofertasAtivas);
    } catch (e) {
      setErro(mensagemErro(e, 'Não foi possível carregar seus produtos.'));
    } finally {
      setCarregando(false);
    }
  }, [usuarioId]);

  useEffect(() => { carregar(); }, [carregar]);

  const remover = async (produtoId) => {
    if (removendoId) return;
    setRemovendoId(produtoId);
    setMensagem(null);
    try {
      await removerInteresse(usuarioId, produtoId);
      setFavoritos((f) => f.filter((i) => i.produto_id !== produtoId));
      setMensagem({ tipo: 'sucesso', texto: 'Produto removido.' });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível remover o produto.') });
    } finally {
      setRemovendoId(null);
    }
  };

  const renderItem = ({ item }) => {
    const oferta = melhorOferta(ofertas, item.produto_id);

    return (
      <View style={styles.cardFavorito}>
        <TouchableOpacity disabled={!oferta} onPress={() => abrirProduto(oferta)}>
          <Text style={styles.cardDescricao}>{item.descricao}</Text>
          {!!item.marca && <Text style={styles.cardSupermercado}>{item.marca}</Text>}
          {oferta ? (
            <Text style={styles.favPreco}>
              {formatBRL(oferta.valor_varejo)} <Text style={styles.favMercado}>em {oferta.supermercado}</Text>
            </Text>
          ) : (
            <Text style={styles.itemSub}>Sem oferta vigente hoje</Text>
          )}
        </TouchableOpacity>

        <View style={styles.rowAcoes}>
          <TouchableOpacity
            style={styles.btnAcaoSecundario}
            onPress={() =>
              // Gancho de monetização (proposta): alertas de preço ilimitados no Premium
              Alert.alert('Alerta de preço', 'Em breve: avisamos quando este produto baixar de preço.')
            }
          >
            <Text style={styles.btnAcaoText}>🔔 Avisar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnAcaoSecundario, removendoId === item.produto_id && { opacity: 0.5 }]}
            onPress={() => remover(item.produto_id)}
            disabled={!!removendoId}
          >
            <Text style={styles.btnAcaoText}>♥ Remover</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Produtos Favoritos" onVoltar={voltar} />

      {carregando ? (
        <Carregando mensagem="Carregando seus produtos..." />
      ) : (
        <FlatList
          data={favoritos}
          keyExtractor={(i) => String(i.produto_id)}
          renderItem={renderItem}
          contentContainerStyle={styles.scrollList}
          ListHeaderComponent={
            <>
              <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={carregar} />
              <MensagemStatus tipo={mensagem?.tipo} texto={mensagem?.texto} />
            </>
          }
          ListEmptyComponent={
            erro ? null : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>Nenhum favorito ainda</Text>
                <Text style={styles.emptySub}>Adicione produtos à sua lista na tela de um produto para acompanhar o preço dele aqui.</Text>
                <TouchableOpacity style={[styles.btnPrimario, styles.btnVazio]} onPress={() => irParaAba('Busca')}>
                  <Text style={styles.btnPrimarioText}>Buscar produtos</Text>
                </TouchableOpacity>
              </View>
            )
          }
        />
      )}
    </View>
  );
}
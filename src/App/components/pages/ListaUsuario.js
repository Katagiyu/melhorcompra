import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, melhorOferta, mensagemErro } from '../utils';
import { Carregando, MensagemStatus } from '../ui';
import { getListaInteresse, removerInteresse } from '../services/listaInteresseService';
import { getOfertasPorProdutos } from '../services/ofertasService';

export default function ListaUsuario({ usuarioId, voltar, abrirProduto, irParaAba }) {
  const [lista, setLista] = useState([]);     // produtos da lista_interesse (banco)
  const [ofertas, setOfertas] = useState([]); // ofertas vigentes desses produtos
  // O banco só guarda usuario_id + produto_id: quantidade e "comprado" valem apenas nesta sessão.
  const [extras, setExtras] = useState({});   // { [produto_id]: { quantidade, comprado } }
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState(null);
  const [removendo, setRemovendo] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const itensLista = await getListaInteresse(usuarioId);
      const ofertasAtivas = await getOfertasPorProdutos(itensLista.map((i) => i.produto_id));
      setLista(itensLista);
      setOfertas(ofertasAtivas);
    } catch (e) {
      setErro(mensagemErro(e, 'Não foi possível carregar sua lista.'));
    } finally {
      setCarregando(false);
    }
  }, [usuarioId]);

  useEffect(() => { carregar(); }, [carregar]);

  // Junta cada item da lista com a melhor oferta de hoje e com os dados locais
  const itens = lista
    .map((item) => ({
      ...item,
      quantidade: extras[item.produto_id]?.quantidade ?? 1,
      comprado: extras[item.produto_id]?.comprado ?? false,
      oferta: melhorOferta(ofertas, item.produto_id),
    }))
    .sort((a, b) => Number(a.comprado) - Number(b.comprado)); // comprados vão para o fim

  const pendentes = itens.filter((i) => !i.comprado);
  const qtdComprados = itens.length - pendentes.length;
  const total = pendentes.reduce((soma, i) => soma + (i.oferta ? i.oferta.valor_varejo * i.quantidade : 0), 0);

  const atualizar = (id, mudancas) =>
    setExtras((e) => ({ ...e, [id]: { quantidade: 1, comprado: false, ...e[id], ...mudancas } }));

  const remover = async (id) => {
    if (removendo) return;
    setRemovendo(true);
    setMensagem(null);
    try {
      await removerInteresse(usuarioId, id);
      setLista((l) => l.filter((i) => i.produto_id !== id));
      setMensagem({ tipo: 'sucesso', texto: 'Produto removido da lista.' });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível remover o produto.') });
    } finally {
      setRemovendo(false);
    }
  };

  const limparComprados = async () => {
    if (removendo) return;
    const ids = itens.filter((i) => i.comprado).map((i) => i.produto_id);
    setRemovendo(true);
    setMensagem(null);
    try {
      await Promise.all(ids.map((id) => removerInteresse(usuarioId, id)));
      setLista((l) => l.filter((i) => !ids.includes(i.produto_id)));
      setMensagem({ tipo: 'sucesso', texto: 'Itens comprados removidos da lista.' });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível limpar os itens comprados.') });
      carregar(); // algum item pode ter sido removido: relê o estado real
    } finally {
      setRemovendo(false);
    }
  };

  const renderItem = ({ item }) => (
    <View style={styles.itemLista}>
      <TouchableOpacity
        style={[styles.checkbox, item.comprado && styles.checkboxOn]}
        onPress={() => atualizar(item.produto_id, { comprado: !item.comprado })}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.comprado }}
      >
        {item.comprado && <Text style={styles.checkboxTick}>✓</Text>}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.itemInfo}
        disabled={!item.oferta}
        onPress={() => abrirProduto(item.oferta)}
      >
        <Text style={[styles.itemTitulo, item.comprado && styles.itemTituloRiscado]}>
          {item.descricao}
        </Text>
        <Text style={styles.itemSub}>
          {item.oferta
            ? `${item.oferta.supermercado} · ${formatBRL(item.oferta.valor_varejo)} cada`
            : 'Sem oferta vigente hoje'}
        </Text>
      </TouchableOpacity>

      <View style={styles.itemDireita}>
        <View style={styles.qtdBox}>
          <TouchableOpacity
            style={styles.qtdBtn}
            onPress={() => atualizar(item.produto_id, { quantidade: Math.max(1, item.quantidade - 1) })}
          >
            <Text style={styles.qtdBtnText}>−</Text>
          </TouchableOpacity>
          <Text style={styles.qtdNum}>{item.quantidade}</Text>
          <TouchableOpacity
            style={styles.qtdBtn}
            onPress={() => atualizar(item.produto_id, { quantidade: item.quantidade + 1 })}
          >
            <Text style={styles.qtdBtnText}>+</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={() => remover(item.produto_id)}
          disabled={removendo}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.removerTexto}>Remover</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const rodape = itens.length === 0 ? null : (
    <View>
      <View style={styles.totalBox}>
        <Text style={styles.totalLabel}>Total estimado ({pendentes.length} {pendentes.length === 1 ? 'item' : 'itens'})</Text>
        <Text style={styles.totalValor}>{formatBRL(total)}</Text>
      </View>

      {qtdComprados > 0 && (
        <TouchableOpacity style={styles.btnSecundario} onPress={limparComprados} disabled={removendo}>
          <Text style={styles.btnSecundarioText}>Limpar {qtdComprados} comprado(s)</Text>
        </TouchableOpacity>
      )}

      {/* Gancho de monetização (proposta): funcionalidade Premium */}
      <TouchableOpacity
        style={styles.premiumCard}
        onPress={() =>
          Alert.alert(
            'Compra Inteligente (Premium)',
            'Em breve: o app divide sua lista entre até 3 mercados e mostra quanto você economiza, já descontando o combustível.'
          )
        }
      >
        <Text style={styles.premiumTitulo}>⚡ Compra Inteligente</Text>
        <Text style={styles.premiumTexto}>Descubra em quais mercados comprar para gastar menos, contando a distância.</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Minhas Listas" onVoltar={voltar} />

      {carregando ? (
        <Carregando mensagem="Carregando sua lista..." />
      ) : (
        <FlatList
          data={itens}
          keyExtractor={(i) => String(i.produto_id)}
          renderItem={renderItem}
          contentContainerStyle={styles.scrollList}
          ListHeaderComponent={
            <>
              <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={carregar} />
              <MensagemStatus tipo={mensagem?.tipo} texto={mensagem?.texto} />
            </>
          }
          ListFooterComponent={rodape}
          ListEmptyComponent={
            erro ? null : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>Sua lista está vazia</Text>
                <Text style={styles.emptySub}>Adicione produtos pela tela de detalhes para planejar a próxima compra.</Text>
                <TouchableOpacity style={[styles.btnPrimario, styles.btnVazio]} onPress={() => irParaAba('Ofertas')}>
                  <Text style={styles.btnPrimarioText}>Ver ofertas</Text>
                </TouchableOpacity>
              </View>
            )
          }
        />
      )}
    </View>
  );
}
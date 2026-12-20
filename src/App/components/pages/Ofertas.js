import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, mensagemErro } from '../utils';
import { Carregando, MensagemStatus, ImagemComFallback } from '../ui';
import { getOfertas } from '../services/ofertasService';

export default function Ofertas({ abrirProduto }) {
  const [ofertas, setOfertas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false); // pull-to-refresh
  const [erro, setErro] = useState('');
  const [categoriaSelecionada, setCategoriaSelecionada] = useState('Todas');

  const carregar = useCallback(async (puxouParaAtualizar = false) => {
    if (puxouParaAtualizar) setAtualizando(true);
    else setCarregando(true);
    setErro('');
    try {
      setOfertas(await getOfertas());
    } catch (e) {
      setErro(mensagemErro(e, 'Não foi possível carregar as ofertas.'));
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // As categorias vêm das próprias ofertas carregadas
  const categorias = useMemo(
    () => ['Todas', ...Array.from(new Set(ofertas.map((o) => o.categoria).filter(Boolean))).sort()],
    [ofertas]
  );
  const categoriaAtiva = categorias.includes(categoriaSelecionada) ? categoriaSelecionada : 'Todas';
  const ofertasFiltradas = categoriaAtiva === 'Todas'
    ? ofertas
    : ofertas.filter((o) => o.categoria === categoriaAtiva);

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Ofertas" />

      {carregando ? (
        <Carregando mensagem="Buscando ofertas..." />
      ) : (
        <>
          {/* Chips de Categorias */}
          {categorias.length > 1 && (
            <View style={styles.chipContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {categorias.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, categoriaAtiva === cat && styles.chipAtivo]}
                    onPress={() => setCategoriaSelecionada(cat)}
                  >
                    <Text style={[styles.chipText, categoriaAtiva === cat && styles.chipTextAtivo]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          <ScrollView
            contentContainerStyle={styles.scrollList}
            refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => carregar(true)} />}
          >
            <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={() => carregar()} />

            {!erro && ofertasFiltradas.length === 0 && (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>Nenhuma oferta ativa no momento.</Text>
              </View>
            )}

            {ofertasFiltradas.map((item) => (
              <TouchableOpacity
                key={item.oferta_id}
                style={styles.cardOferta}
                onPress={() => abrirProduto(item)}
              >
                <View style={styles.cardLeft}>
                  <ImagemComFallback uri={item.imagem_url} style={styles.cardImg} />
                  {!!item.desconto_perc && (
                    <View style={styles.badgeDesconto}>
                      <Text style={styles.badgeDescontoText}>{item.desconto_perc}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.cardRight}>
                  <Text style={styles.cardSupermercado}>{item.supermercado}</Text>
                  <Text style={styles.cardDescricao}>{item.descricao}</Text>

                  <View style={styles.precoBox}>
                    {item.valor_original ? (
                      <Text style={styles.precoOriginal}>{formatBRL(item.valor_original)}</Text>
                    ) : null}
                    <Text style={styles.precoVarejo}>{formatBRL(item.valor_varejo)}</Text>
                  </View>

                  <View style={styles.cardFooterInfo}>
                    <Text style={styles.dataFimText}>{item.data_fim}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}
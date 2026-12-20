import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, mensagemErro } from '../utils';
import { Carregando, MensagemStatus, ImagemComFallback } from '../ui';
import { getOfertaById, buscarOfertas } from '../services/ofertasService';
import { estaNaLista, adicionarInteresse, removerInteresse } from '../services/listaInteresseService';

export default function DetalhesProduto({ produtoSelecionado, setProdutoSelecionado, usuarioId, voltar }) {
  // Mostra de imediato o que a lista já trouxe; depois troca pelo detalhe vindo do banco
  const [oferta, setOferta] = useState(produtoSelecionado);
  const [relacionadas, setRelacionadas] = useState([]); // ofertas da mesma categoria
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  const [naLista, setNaLista] = useState(false);
  const [verificandoLista, setVerificandoLista] = useState(true);
  const [salvandoLista, setSalvandoLista] = useState(false);
  const [mensagem, setMensagem] = useState(null); // { tipo, texto } da ação de lista

  const ofertaId = produtoSelecionado?.oferta_id;
  const produtoId = produtoSelecionado?.produto_id;

  // Detalhe da oferta + outras ofertas da mesma categoria (para "outros mercados" e "parecidos")
  useEffect(() => {
    if (!ofertaId) return;
    let ativo = true;
    setOferta(produtoSelecionado);
    setRelacionadas([]);
    setErro('');
    setMensagem(null);
    setCarregando(true);

    (async () => {
      try {
        const detalhe = await getOfertaById(ofertaId);
        if (!ativo) return;
        setOferta(detalhe);
        const mesmaCategoria = await buscarOfertas('', detalhe.categoria);
        if (ativo) setRelacionadas(mesmaCategoria);
      } catch (e) {
        if (ativo) setErro(mensagemErro(e, 'Não foi possível carregar os detalhes do produto.'));
      } finally {
        if (ativo) setCarregando(false);
      }
    })();

    return () => { ativo = false; };
  }, [ofertaId, tentativa]);

  // O produto já está na lista de interesse do usuário?
  useEffect(() => {
    if (!usuarioId || !produtoId) return;
    let ativo = true;
    setVerificandoLista(true);
    estaNaLista(usuarioId, produtoId)
      .then((r) => { if (ativo) setNaLista(r); })
      .catch((e) => { if (ativo) setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível verificar sua lista.') }); })
      .finally(() => { if (ativo) setVerificandoLista(false); });
    return () => { ativo = false; };
  }, [usuarioId, produtoId]);

  if (!produtoSelecionado || !oferta) return null;
  const p = oferta;

  const alternarLista = async () => {
    if (salvandoLista || verificandoLista) return;
    setSalvandoLista(true);
    setMensagem(null);
    try {
      if (naLista) {
        await removerInteresse(usuarioId, p.produto_id);
        setNaLista(false);
        setMensagem({ tipo: 'sucesso', texto: 'Produto removido da sua lista.' });
      } else {
        await adicionarInteresse(usuarioId, p.produto_id);
        setNaLista(true);
        setMensagem({ tipo: 'sucesso', texto: 'Produto adicionado à sua lista.' });
      }
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível atualizar sua lista.') });
    } finally {
      setSalvandoLista(false);
    }
  };

  const abrirPanfleto = async () => {
    try {
      await Linking.openURL(p.panfleto_url_publicacao || p.panfleto_url_imagem);
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: 'Não foi possível abrir o panfleto.' });
    }
  };

  // Mesmo produto em outros mercados (mais barato primeiro) e produtos da mesma categoria
  const outrosMercados = relacionadas
    .filter((o) => o.produto_id === p.produto_id && o.oferta_id !== p.oferta_id)
    .sort((a, b) => a.valor_varejo - b.valor_varejo);
  const parecidos = relacionadas.filter((o) => o.produto_id !== p.produto_id);

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Detalhes do Produto" onVoltar={voltar} />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <ImagemComFallback uri={p.imagem_url} style={styles.produtoImgGrande} />

        <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={() => setTentativa((n) => n + 1)} />

        <View style={styles.detalheCardInfo}>
          <Text style={styles.detalheTitulo}>{p.descricao}</Text>
          <Text style={styles.detalheMercado}>{p.marca ? `${p.marca} · ` : ''}{p.supermercado}</Text>

          <View style={styles.precoBoxGrande}>
            {p.valor_original ? <Text style={styles.precoOriginalGrande}>{formatBRL(p.valor_original)}</Text> : null}
            <Text style={styles.precoVarejoGrande}>{formatBRL(p.valor_varejo)}</Text>
          </View>

          {!!p.valor_atacado && <Text style={styles.detalheMercado}>Atacado: {formatBRL(p.valor_atacado)}</Text>}
          {!!p.data_fim && <Text style={styles.detalheMercado}>{p.data_fim}</Text>}
          {!!p.observacao && <Text style={styles.detalheMercado}>{p.observacao}</Text>}

          <View style={{ marginTop: 12 }}>
            <MensagemStatus tipo={mensagem?.tipo} texto={mensagem?.texto} />
          </View>

          <View style={styles.rowAcoes}>
            <TouchableOpacity
              style={[styles.btnAddLista, styles.btnFlex, naLista && styles.btnAddListaOn, (salvandoLista || verificandoLista) && { opacity: 0.7 }]}
              onPress={alternarLista}
              disabled={salvandoLista || verificandoLista}
            >
              {salvandoLista || verificandoLista ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.btnAddListaText}>{naLista ? '✓ Na sua lista (remover)' : '🛒 Adicionar à lista'}</Text>
              )}
            </TouchableOpacity>
          </View>

          {!!(p.panfleto_url_publicacao || p.panfleto_url_imagem) && (
            <View style={styles.rowAcoes}>
              <TouchableOpacity style={[styles.btnAcaoSecundario, { marginHorizontal: 0 }]} onPress={abrirPanfleto}>
                <Text style={styles.btnAcaoText}>📰 Ver panfleto de origem</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {carregando ? (
          <View style={{ height: 120 }}>
            <Carregando mensagem="" />
          </View>
        ) : (
          <>
            <Text style={styles.sectionSubtitlePad}>Este produto em outros mercados</Text>
            {outrosMercados.length > 0 ? (
              outrosMercados.map((o) => (
                <TouchableOpacity key={o.oferta_id} style={styles.cardSimiliar} onPress={() => setProdutoSelecionado(o)}>
                  <Text style={styles.similiarSuper}>{o.supermercado}</Text>
                  <Text style={styles.similiarPreco}>{formatBRL(o.valor_varejo)}</Text>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={styles.emptyText}>Só encontramos este produto neste mercado hoje.</Text>
            )}

            {parecidos.length > 0 && (
              <>
                <Text style={styles.sectionSubtitlePad}>Produtos parecidos</Text>
                {parecidos.map((o) => (
                  <TouchableOpacity key={o.oferta_id} style={styles.cardSimiliar} onPress={() => setProdutoSelecionado(o)}>
                    <Text style={styles.similiarSuper}>{o.descricao} · {o.supermercado}</Text>
                    <Text style={styles.similiarPreco}>{formatBRL(o.valor_varejo)}</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
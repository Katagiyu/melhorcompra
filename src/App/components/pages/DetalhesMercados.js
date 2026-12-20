import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { formatBRL, instagramRotulo, instagramUrl, mensagemErro } from '../utils';
import { Carregando, MensagemStatus, ImagemPlaceholder, ImagemComFallback } from '../ui';
import { getMercadoById } from '../services/mercadosService';
import { getOfertasPorSupermercado } from '../services/ofertasService';

function formatarDiaMes(dataStr) {
  if (!dataStr) return '';
  const data = new Date(dataStr);
  if (!Number.isNaN(data.getTime())) {
    const dia = String(data.getDate()).padStart(2, '0');
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    return `${dia}/${mes}`;
  }
  return dataStr.length >= 10 ? `${dataStr.slice(8, 10)}/${dataStr.slice(5, 7)}` : '';
}

export default function DetalhesMercados({ mercadoSelecionado, voltar, abrirProduto }) {
  // Começa com os dados que a lista já trouxe e atualiza com o que vem do banco
  const [mercado, setMercado] = useState(mercadoSelecionado);
  const [ofertas, setOfertas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  const mercadoId = mercadoSelecionado?.supermercado_id;

  useEffect(() => {
    if (!mercadoId) return;
    let ativo = true;
    setCarregando(true);
    setErro('');

    Promise.all([getMercadoById(mercadoId), getOfertasPorSupermercado(mercadoId)])
      .then(([dadosMercado, listaOfertas]) => {
        if (!ativo) return;
        setMercado(dadosMercado);
        setOfertas(listaOfertas);
      })
      .catch((e) => { if (ativo) setErro(mensagemErro(e, 'Não foi possível carregar este mercado.')); })
      .finally(() => { if (ativo) setCarregando(false); });

    return () => { ativo = false; };
  }, [mercadoId, tentativa]);

  if (!mercadoSelecionado || !mercado) return null;
  const m = mercado;

  const abrirLink = async (url) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      setErro('Não foi possível abrir o link.');
    }
  };

  const abrirMapa = () =>
    abrirLink(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${m.supermercado} ${m.endereco}`.trim())}`);

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Supermercado" onVoltar={voltar} />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <ImagemPlaceholder emoji="🏪" style={styles.mercadoImgGrande} />

        <MensagemStatus tipo="erro" texto={erro} onTentarNovamente={() => setTentativa((n) => n + 1)} />

        <View style={styles.detalheCardInfo}>
          <Text style={styles.detalheTitulo}>{m.supermercado}</Text>
          {!!m.endereco && <Text style={styles.detalheMercado}>📍 {m.endereco}</Text>}

          <View style={styles.mercadoBotoesAcao}>
            <TouchableOpacity style={styles.btnAcaoSecundario} onPress={abrirMapa}>
              <Text style={styles.btnAcaoText}>🗺️ Ver no mapa</Text>
            </TouchableOpacity>
            {!!m.instagram && (
              <TouchableOpacity style={styles.btnAcaoSecundario} onPress={() => abrirLink(instagramUrl(m.instagram))}>
                <Text style={styles.btnAcaoText}>📷 {instagramRotulo(m.instagram)}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {m.panfletos.length > 0 && (
          <>
            <Text style={styles.sectionSubtitlePad}>Panfletos recentes</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {m.panfletos.slice(0, 3).map((p) => {
                const rotuloData = formatarDiaMes(p.data_publicacao || p.data_coleta);
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => abrirLink(p.url_publicacao || p.imagem_url)}
                    style={local.panfletoItem}
                  >
                    <ImagemComFallback uri={p.imagem_url} style={local.panfletoImg} />
                    {!!rotuloData && (
                      <Text style={local.panfletoData}>{rotuloData}</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}

        <Text style={styles.sectionSubtitlePad}>Ofertas ativas neste mercado</Text>
        {carregando ? (
          <View style={{ height: 120 }}>
            <Carregando mensagem="" />
          </View>
        ) : (
          <>
            {ofertas.length === 0 && !erro && (
              <Text style={styles.emptyText}>Nenhuma oferta ativa neste mercado hoje.</Text>
            )}
            {ofertas.map((prod) => (
              <TouchableOpacity key={prod.oferta_id} style={styles.cardOferta} onPress={() => abrirProduto(prod)}>
                <ImagemComFallback uri={prod.imagem_url} style={[styles.cardImg, { marginRight: 12 }]} />
                <View style={styles.cardRight}>
                  <Text style={styles.cardDescricao}>{prod.descricao}</Text>
                  <Text style={styles.precoVarejo}>{formatBRL(prod.valor_varejo)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const local = StyleSheet.create({
  panfletoItem: { marginRight: 12, alignItems: 'center' },
  panfletoImg: { width: 150, height: 210, borderRadius: 8, resizeMode: 'cover', backgroundColor: '#E5E7EB' },
  panfletoData: { marginTop: 4, fontSize: 12, color: '#6B7280' },
});
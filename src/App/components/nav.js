import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './styles';

import Login from './pages/Login';
import Ofertas from './pages/Ofertas';
import Busca from './pages/Busca';
import Supermercados from './pages/Supermercados';
import Perfil from './pages/Perfil';

const ABAS = [
  { id: 'Ofertas', rotulo: '🏷️ Ofertas' },
  { id: 'Busca', rotulo: '🔍 Busca' },
  { id: 'Supermercados', rotulo: '🏪 Mercados' },
  { id: 'Perfil', rotulo: '👤 Eu' },
];

export default function BarraNavegacao({
  isLogado,
  usuario,
  onUsuarioAtualizado,
  onSair,
  telaAtual,
  abaAtiva,
  setAbaAtiva,
  abrirProduto,
  abrirMercado,
  irPara,
  renderTelaSecundaria,
}) {
  const insets = useSafeAreaInsets();

  // Login vem primeiro: depois de "Sair da conta" nenhuma tela interna fica acessível.
  if (!isLogado) return <Login />;
  if (telaAtual !== 'Principal') return renderTelaSecundaria();

  return (
    <View style={styles.containerFlex}>
      <View style={styles.containerFlex}>
        {abaAtiva === 'Ofertas' && <Ofertas abrirProduto={abrirProduto} />}
        {abaAtiva === 'Busca' && <Busca abrirProduto={abrirProduto} />}
        {abaAtiva === 'Supermercados' && <Supermercados abrirMercado={abrirMercado} />}
        {abaAtiva === 'Perfil' && (
          <Perfil
            usuario={usuario}
            onUsuarioAtualizado={onUsuarioAtualizado}
            onSair={onSair}
            abrirLista={() => irPara('ListaUsuario')}
            abrirFavoritos={() => irPara('ProdutosFavoritos')}
          />
        )}
      </View>

      {/* O espaço inferior vem da área segura real (barra de gestos / botões do Android) */}
      <View style={[styles.bottomTab, { paddingBottom: insets.bottom }]}>
        {ABAS.map((aba) => (
          <TouchableOpacity key={aba.id} style={styles.tabItem} onPress={() => setAbaAtiva(aba.id)}>
            <Text style={[styles.tabText, abaAtiva === aba.id && styles.tabTextAtivo]}>{aba.rotulo}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
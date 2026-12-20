import React, { useState, useEffect } from 'react';
import { BackHandler, View, TouchableOpacity, Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { supabase } from './components/supabaseClient';
import { garantirUsuario } from './components/services/usuarioService';
import { Carregando, MensagemStatus } from './components/ui';
import { styles } from './components/styles';
import { mensagemErro } from './components/utils';

import DetalhesProduto from './components/pages/DetalhesProduto';
import DetalhesMercados from './components/pages/DetalhesMercados';
import ListaUsuario from './components/pages/ListaUsuario';
import ProdutosFavoritos from './components/pages/ProdutosFavoritos';
import BarraNavegacao from './components/nav';

export default function App() {
  // ---------- Autenticação ----------
  // session: undefined = ainda verificando | null = deslogado | objeto = logado
  const [session, setSession] = useState(undefined);
  // usuario: linha da tabela "usuario" (id, auth_id, nome, email)
  const [usuario, setUsuario] = useState(null);
  const [carregandoUsuario, setCarregandoUsuario] = useState(false);
  const [erroUsuario, setErroUsuario] = useState('');
  const [tentativa, setTentativa] = useState(0);

  // ---------- Navegação ----------
  const [abaAtiva, setAbaAtiva] = useState('Ofertas');
  // Pilha de telas: "Voltar" sempre retorna para a tela de onde o usuário veio.
  const [pilha, setPilha] = useState(['Principal']);
  const telaAtual = pilha[pilha.length - 1];
  const irPara = (tela) => setPilha((p) => [...p, tela]);
  const voltar = () => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p));
  const irParaAba = (aba) => { setAbaAtiva(aba); setPilha(['Principal']); };

  const [produtoSelecionado, setProdutoSelecionado] = useState(null);
  const [mercadoSelecionado, setMercadoSelecionado] = useState(null);

  // Escuta login/logout. Só guarda a sessão: nenhuma chamada ao Supabase dentro do callback.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      setSession(novaSessao ?? null);
    });
    // Reforço para versões que não disparam INITIAL_SESSION
    supabase.auth.getSession().then(({ data: d }) => {
      setSession((atual) => (atual === undefined ? d.session ?? null : atual));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const authUserId = session?.user?.id;

  // Quando a sessão muda, carrega (ou cria) a linha do usuário na tabela "usuario"
  useEffect(() => {
    if (session === undefined) return;

    if (!session) {
      setUsuario(null);
      setErroUsuario('');
      setCarregandoUsuario(false);
      // volta o app ao estado inicial para o próximo login
      setPilha(['Principal']);
      setAbaAtiva('Ofertas');
      setProdutoSelecionado(null);
      setMercadoSelecionado(null);
      return;
    }

    let cancelado = false;
    setCarregandoUsuario(true);
    setErroUsuario('');
    garantirUsuario(session.user)
      .then((u) => { if (!cancelado) setUsuario(u); })
      .catch((e) => { if (!cancelado) setErroUsuario(mensagemErro(e, 'Não foi possível carregar seu perfil.')); })
      .finally(() => { if (!cancelado) setCarregandoUsuario(false); });
    return () => { cancelado = true; };
  }, [authUserId, tentativa]);

  const sair = async () => {
    try { await supabase.auth.signOut(); } catch (e) { /* o listener cuida do estado */ }
  };

  // Botão físico "voltar" do Android
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pilha.length > 1) { voltar(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [pilha]);

  const abrirProduto = (produto) => { setProdutoSelecionado(produto); irPara('ProdutoDetalhe'); };
  const abrirMercado = (mercado) => { setMercadoSelecionado(mercado); irPara('MercadoDetalhe'); };

  const renderTelaSecundaria = () => {
    switch (telaAtual) {
      case 'ProdutoDetalhe':
        return (
          <DetalhesProduto
            produtoSelecionado={produtoSelecionado}
            setProdutoSelecionado={setProdutoSelecionado}
            usuarioId={usuario?.id}
            voltar={voltar}
          />
        );
      case 'MercadoDetalhe':
        return (
          <DetalhesMercados
            mercadoSelecionado={mercadoSelecionado}
            voltar={voltar}
            abrirProduto={abrirProduto}
          />
        );
      case 'ListaUsuario':
        return (
          <ListaUsuario
            usuarioId={usuario?.id}
            voltar={voltar}
            abrirProduto={abrirProduto}
            irParaAba={irParaAba}
          />
        );
      case 'ProdutosFavoritos':
        return (
          <ProdutosFavoritos
            usuarioId={usuario?.id}
            voltar={voltar}
            abrirProduto={abrirProduto}
            irParaAba={irParaAba}
          />
        );
      default:
        return null;
    }
  };

  // ---------- Renderização ----------
  const verificandoSessao = session === undefined || (!!session && !usuario && !erroUsuario);

  if (verificandoSessao) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={styles.container}>
          <Carregando mensagem={carregandoUsuario ? 'Carregando seu perfil...' : 'Iniciando...'} />
        </View>
      </SafeAreaProvider>
    );
  }

  if (session && !usuario) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={[styles.container, { justifyContent: 'center', padding: 24 }]}>
          <MensagemStatus tipo="erro" texto={erroUsuario} onTentarNovamente={() => setTentativa((n) => n + 1)} />
          <TouchableOpacity style={[styles.btnPrimario, styles.btnSair]} onPress={sair}>
            <Text style={styles.btnPrimarioText}>Sair da conta</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <BarraNavegacao
        isLogado={!!usuario}
        usuario={usuario}
        onUsuarioAtualizado={setUsuario}
        onSair={sair}
        telaAtual={telaAtual}
        abaAtiva={abaAtiva}
        setAbaAtiva={setAbaAtiva}
        abrirProduto={abrirProduto}
        abrirMercado={abrirMercado}
        irPara={irPara}
        renderTelaSecundaria={renderTelaSecundaria}
      />
    </SafeAreaProvider>
  );
}
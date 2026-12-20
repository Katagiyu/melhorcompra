import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { mensagemErro } from '../utils';
import { Carregando, MensagemStatus } from '../ui';
import { getPerfil, updatePerfil } from '../services/usuarioService';
import { getListaInteresse } from '../services/listaInteresseService';

const FORM_VAZIO = { nome: '', rua: '', numero: '', bairro: '', cidade: '', estado: '', cep: '' };

// Converte perfil + endereço do banco nos textos do formulário
const paraFormulario = (usuario, endereco) => ({
  nome: usuario?.nome ?? '',
  rua: endereco?.rua ?? '',
  numero: endereco?.numero != null ? String(endereco.numero) : '',
  bairro: endereco?.bairro ?? '',
  cidade: endereco?.cidade ?? '',
  estado: endereco?.estado ?? '',
  cep: endereco?.cep ?? '',
});

export default function Perfil({ usuario, onUsuarioAtualizado, onSair, abrirLista, abrirFavoritos }) {
  const [form, setForm] = useState(FORM_VAZIO);
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [qtdLista, setQtdLista] = useState(null); // null = não carregou
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState(null); // { tipo: 'erro' | 'sucesso', texto }
  const [tentativa, setTentativa] = useState(0);

  const nomeExibido = form.nome.trim() || usuario?.nome || '?';
  const mudar = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));

  // Carrega perfil + endereço e a contagem da lista (a contagem é opcional: se falhar, não trava o perfil)
  useEffect(() => {
    if (!usuario?.id) return;
    let ativo = true;
    setCarregando(true);
    setMensagem(null);

    Promise.allSettled([getPerfil(usuario.id), getListaInteresse(usuario.id)]).then(([perfil, lista]) => {
      if (!ativo) return;
      if (perfil.status === 'fulfilled') {
        setForm(paraFormulario(perfil.value.usuario, perfil.value.endereco));
        setEmail(perfil.value.usuario.email);
      } else {
        setMensagem({ tipo: 'erro', recarregar: true, texto: mensagemErro(perfil.reason, 'Não foi possível carregar seu perfil.') });
      }
      setQtdLista(lista.status === 'fulfilled' ? lista.value.length : null);
      setCarregando(false);
    });

    return () => { ativo = false; };
  }, [usuario?.id, tentativa]);

  const salvar = async () => {
    if (salvando) return;
    setSalvando(true);
    setMensagem(null);
    try {
      const { nome, ...endereco } = form;
      const resultado = await updatePerfil(usuario.id, { nome }, endereco);
      setForm(paraFormulario(resultado.usuario, resultado.endereco ?? endereco));
      onUsuarioAtualizado?.({ ...usuario, nome: resultado.usuario.nome });
      setMensagem({ tipo: 'sucesso', texto: 'Perfil atualizado com sucesso!' });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: mensagemErro(e, 'Não foi possível salvar. Tente novamente.') });
    } finally {
      setSalvando(false);
    }
  };

  const textoQtd = qtdLista === null ? '' : ` (${qtdLista})`;

  return (
    <View style={styles.containerFlex}>
      <Header titulo="Meu Perfil" />

      {carregando ? (
        <Carregando mensagem="Carregando perfil..." />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scrollList} keyboardShouldPersistTaps="handled">
            <View style={styles.perfilHeaderContainer}>
              <View style={[styles.perfilAvatar, styles.avatarVazio]}>
                <Text style={styles.avatarVazioTexto}>{nomeExibido.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.perfilDados}>
                <Text style={styles.perfilNome}>{usuario?.nome}</Text>
                <Text style={styles.perfilEmail}>{email}</Text>
              </View>
            </View>

            <MensagemStatus
              tipo={mensagem?.tipo}
              texto={mensagem?.texto}
              onTentarNovamente={mensagem?.recarregar ? () => setTentativa((n) => n + 1) : undefined}
            />

            <View style={local.secao}>
              <Text style={styles.labelForm}>Dados pessoais</Text>
              <Text style={local.rotulo}>Nome</Text>
              <TextInput
                style={styles.input}
                value={form.nome}
                onChangeText={mudar('nome')}
                placeholder="Seu nome"
                placeholderTextColor="#6B7280"
                autoCapitalize="words"
              />
              <Text style={local.rotulo}>E-mail</Text>
              <TextInput style={[styles.input, local.inputDesativado]} value={email} editable={false} />
            </View>

            <View style={local.secao}>
              <Text style={styles.labelForm}>📍 Meu endereço</Text>
              <Text style={local.rotulo}>Rua</Text>
              <TextInput style={styles.input} value={form.rua} onChangeText={mudar('rua')} placeholder="Rua / Avenida" placeholderTextColor="#6B7280" />
              <View style={local.linha}>
                <View style={local.colNumero}>
                  <Text style={local.rotulo}>Número</Text>
                  <TextInput style={styles.input} value={form.numero} onChangeText={mudar('numero')} placeholder="Nº" placeholderTextColor="#6B7280" keyboardType="number-pad" />
                </View>
                <View style={local.colBairro}>
                  <Text style={local.rotulo}>Bairro</Text>
                  <TextInput style={styles.input} value={form.bairro} onChangeText={mudar('bairro')} placeholder="Bairro" placeholderTextColor="#6B7280" />
                </View>
              </View>
              <View style={local.linha}>
                <View style={local.colBairro}>
                  <Text style={local.rotulo}>Cidade</Text>
                  <TextInput style={styles.input} value={form.cidade} onChangeText={mudar('cidade')} placeholder="Cidade" placeholderTextColor="#6B7280" />
                </View>
                <View style={local.colNumero}>
                  <Text style={local.rotulo}>UF</Text>
                  <TextInput style={styles.input} value={form.estado} onChangeText={mudar('estado')} placeholder="MG" placeholderTextColor="#6B7280" autoCapitalize="characters" maxLength={2} />
                </View>
              </View>
              <Text style={local.rotulo}>CEP</Text>
              <TextInput style={styles.input} value={form.cep} onChangeText={mudar('cep')} placeholder="00000-000" placeholderTextColor="#6B7280" keyboardType="number-pad" maxLength={9} />
            </View>

            <TouchableOpacity style={[styles.btnPrimario, salvando && { opacity: 0.7 }]} onPress={salvar} disabled={salvando}>
              {salvando ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnPrimarioText}>Salvar alterações</Text>}
            </TouchableOpacity>

            <TouchableOpacity style={[styles.menuItem, { marginTop: 16 }]} onPress={abrirLista}>
              <Text style={styles.menuItemText}>🛒 Minhas Listas{textoQtd}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={abrirFavoritos}>
              <Text style={styles.menuItemText}>⭐ Produtos Favoritos{textoQtd}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[styles.btnPrimario, styles.btnSair]} onPress={onSair}>
              <Text style={styles.btnPrimarioText}>Sair da Conta</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  secao: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, marginBottom: 16 },
  rotulo: { fontSize: 12, fontWeight: '600', color: '#6B7280', marginBottom: 4 },
  inputDesativado: { color: '#6B7280', backgroundColor: '#F3F4F6' },
  linha: { flexDirection: 'row' },
  colNumero: { flex: 1, marginRight: 8 },
  colBairro: { flex: 2 },
});
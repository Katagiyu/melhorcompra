import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { styles } from '../styles';
import Header from '../Header';
import { MensagemStatus } from '../ui';
import { supabase } from '../supabaseClient';
import { mensagemErro } from '../utils';

// Traduz as mensagens de erro mais comuns do Supabase Auth
function traduzirErroAuth(e) {
  const msg = String(e?.message || '');
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha inválidos.';
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail (veja sua caixa de entrada) antes de entrar.';
  if (/already registered|already been registered/i.test(msg)) return 'Este e-mail já está cadastrado. Faça login.';
  if (/password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/rate limit|too many requests/i.test(msg)) return 'Muitas tentativas. Aguarde um instante e tente de novo.';
  return mensagemErro(e, 'Não foi possível concluir. Tente novamente.');
}

// Não recebe props: ao autenticar, o App percebe a sessão (onAuthStateChange) e troca de tela sozinho.
export default function Login() {
  const [modoCadastro, setModoCadastro] = useState(false); // alterna entre Login e Cadastro
  const [nomeInput, setNomeInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [senhaInput, setSenhaInput] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState(null); // { tipo: 'erro' | 'sucesso', texto }

  const alternarModo = () => { setModoCadastro((m) => !m); setMensagem(null); };

  const handleAcao = async () => {
    if (enviando) return;
    const email = emailInput.trim().toLowerCase();
    const nome = nomeInput.trim();

    if (!email || !senhaInput || (modoCadastro && !nome)) {
      setMensagem({ tipo: 'erro', texto: modoCadastro ? 'Preencha nome, e-mail e senha.' : 'Preencha e-mail e senha.' });
      return;
    }
    if (modoCadastro && senhaInput.length < 6) {
      setMensagem({ tipo: 'erro', texto: 'A senha precisa ter pelo menos 6 caracteres.' });
      return;
    }

    setEnviando(true);
    setMensagem(null);
    try {
      if (modoCadastro) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password: senhaInput,
          options: { data: { nome } }, // o App usa este nome ao criar a linha em "usuario"
        });
        if (error) throw error;

        // O Supabase devolve um usuário "falso" sem identities quando o e-mail já existe
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          throw new Error('already registered');
        }
        if (!data.session) {
          // Confirmação de e-mail ativada no projeto: ainda não há sessão
          setModoCadastro(false);
          setSenhaInput('');
          setMensagem({
            tipo: 'sucesso',
            texto: 'Conta criada! Enviamos um e-mail de confirmação. Confirme e depois faça login.',
          });
        }
        // com sessão: o App assume daqui
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senhaInput });
        if (error) throw error;
      }
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: traduzirErroAuth(e) });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={styles.container}>
      <Header titulo={modoCadastro ? 'Criar conta' : 'Entrar'} />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.perfilHeaderBox}>
          <Text style={{ fontSize: 56 }}>🛒</Text>
          <Text style={styles.olaTexto}>Olá!</Text>
          <Text style={styles.subOlaTexto}>
            {modoCadastro
              ? 'Preencha os dados abaixo para criar sua nova conta.'
              : 'Faça seu login para salvar seus dados e acompanhar promoções.'}
          </Text>
        </View>

        {!modoCadastro && (
          <TouchableOpacity
            style={styles.btnGoogle}
            onPress={() => Alert.alert('Em breve', 'O login com Google ainda não está disponível. Use e-mail e senha.')}
          >
            <Text style={styles.btnGoogleText}>G Entrar com o Google</Text>
          </TouchableOpacity>
        )}

        <View style={styles.formBox}>
          <Text style={styles.labelForm}>
            {modoCadastro ? 'Criar Nova Conta' : 'Entrar com E-mail'}
          </Text>

          <MensagemStatus tipo={mensagem?.tipo} texto={mensagem?.texto} />

          {modoCadastro && (
            <TextInput
              style={styles.input}
              placeholder="Nome"
              placeholderTextColor="#6B7280"
              value={nomeInput}
              onChangeText={setNomeInput}
              autoCapitalize="words"
            />
          )}

          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#6B7280"
            value={emailInput}
            onChangeText={setEmailInput}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />

          <TextInput
            style={styles.input}
            placeholder="Senha"
            secureTextEntry
            placeholderTextColor="#6B7280"
            value={senhaInput}
            onChangeText={setSenhaInput}
            onSubmitEditing={handleAcao}
          />

          <TouchableOpacity style={[styles.btnPrimario, enviando && { opacity: 0.7 }]} onPress={handleAcao} disabled={enviando}>
            {enviando ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.btnPrimarioText}>{modoCadastro ? 'Concluir Cadastro' : 'Entrar'}</Text>
            )}
          </TouchableOpacity>

          {/* Alterna entre Login e Cadastro */}
          <TouchableOpacity style={{ marginTop: 16, alignItems: 'center' }} onPress={alternarModo} disabled={enviando}>
            <Text style={{ color: '#2563EB', fontWeight: '600', fontSize: 14 }}>
              {modoCadastro ? 'Já tem uma conta? Faça login' : 'Não tem conta? Cadastre-se'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
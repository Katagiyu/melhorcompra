import { supabase } from '../supabaseClient';

const CAMPOS_USUARIO = 'id, auth_id, nome, email';
const CAMPOS_ENDERECO = 'id, usuario_id, rua, numero, bairro, cidade, estado, cep';

// Liga o usuário do Supabase Auth à tabela "usuario" (auth_id = id do Auth).
// Se a linha ainda não existir (primeiro login, cadastro com confirmação de e-mail...), cria.
export async function garantirUsuario(authUser) {
  const buscar = () =>
    supabase.from('usuario').select(CAMPOS_USUARIO).eq('auth_id', authUser.id).maybeSingle();

  const { data: existente, error } = await buscar();
  if (error) throw error;
  if (existente) return existente;

  const nome =
    String(authUser.user_metadata?.nome || '').trim() ||
    String(authUser.email || '').split('@')[0] ||
    'Usuário';

  const { data: criado, error: erroInsert } = await supabase
    .from('usuario')
    .insert({ auth_id: authUser.id, nome, email: authUser.email })
    .select(CAMPOS_USUARIO)
    .single();

  if (erroInsert) {
    // 23505 = violação de unicidade: outra chamada criou a linha primeiro; só relê.
    if (erroInsert.code === '23505') {
      const { data: criadoAgora, error: erroRelei } = await buscar();
      if (erroRelei) throw erroRelei;
      if (criadoAgora) return criadoAgora;
    }
    throw erroInsert;
  }
  return criado;
}

// Dados do usuário + primeiro endereço cadastrado (ou null)
export async function getPerfil(usuarioId) {
  const { data, error } = await supabase
    .from('usuario')
    .select(`${CAMPOS_USUARIO}, endereco_usuario!endereco_usuario_usuario_id_fkey ( id, rua, numero, bairro, cidade, estado, cep )`)
    .eq('id', usuarioId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Perfil não encontrado.');

  const { endereco_usuario, ...usuario } = data;
  return { usuario, endereco: endereco_usuario?.[0] ?? null };
}

const texto = (v) => String(v ?? '').trim();

// Valida e normaliza o endereço. Retorna null se o formulário de endereço está todo vazio.
function prepararEndereco(d) {
  if (!d) return null;
  const rua = texto(d.rua);
  const numeroTxt = texto(d.numero);
  const bairro = texto(d.bairro);
  const cidade = texto(d.cidade);
  const estado = texto(d.estado).toUpperCase();
  const cep = texto(d.cep);

  if (![rua, numeroTxt, bairro, cidade, estado, cep].some(Boolean)) return null;

  const faltando = [
    !rua && 'rua',
    !bairro && 'bairro',
    !cidade && 'cidade',
    !estado && 'estado',
  ].filter(Boolean);
  if (faltando.length) throw new Error(`Preencha no endereço: ${faltando.join(', ')}.`);
  if (numeroTxt && !/^\d+$/.test(numeroTxt)) {
    throw new Error('O número do endereço deve ter apenas dígitos.');
  }

  return { rua, numero: numeroTxt ? parseInt(numeroTxt, 10) : null, bairro, cidade, estado, cep: cep || null };
}

// Atualiza nome do usuário e cria/atualiza o endereço.
// Valida tudo antes de gravar, para não salvar só uma das metades.
export async function updatePerfil(usuarioId, dadosPerfil = {}, dadosEndereco = null) {
  const nome = texto(dadosPerfil.nome);
  if (!nome) throw new Error('Informe seu nome.');
  const endereco = prepararEndereco(dadosEndereco);

  const { data: usuario, error } = await supabase
    .from('usuario')
    .update({ nome })
    .eq('id', usuarioId)
    .select(CAMPOS_USUARIO)
    .maybeSingle();
  if (error) throw error;
  if (!usuario) {
    throw new Error('Não foi possível salvar o perfil. Confira as políticas (RLS) da tabela usuario.');
  }

  let enderecoSalvo = null;
  if (endereco) {
    const { data: atuais, error: erroBusca } = await supabase
      .from('endereco_usuario')
      .select('id')
      .eq('usuario_id', usuarioId)
      .limit(1);
    if (erroBusca) throw erroBusca;

    const consulta = atuais && atuais.length
      ? supabase.from('endereco_usuario').update(endereco).eq('id', atuais[0].id)
      : supabase.from('endereco_usuario').insert({ usuario_id: usuarioId, ...endereco });

    const { data: salvo, error: erroEndereco } = await consulta.select(CAMPOS_ENDERECO).maybeSingle();
    if (erroEndereco) throw erroEndereco;
    if (!salvo) {
      throw new Error('Não foi possível salvar o endereço. Confira as políticas (RLS) da tabela endereco_usuario.');
    }
    enderecoSalvo = salvo;
  }

  return { usuario, endereco: enderecoSalvo };
}
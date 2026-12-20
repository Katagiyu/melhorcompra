import { supabase } from '../supabaseClient';
import { formatarEndereco } from '../utils';

// Ajuste para o nome exato do bucket no Supabase Storage onde ficam as imagens (ex: 'panfletos')
const BUCKET_PANFLETOS = 'panfletos';
const DIAS_VALIDADE_PANFLETO = 30;
const MAX_PANFLETOS_EXIBICAO = 3;

const CAMPOS_MERCADO = `
  id, nome, cnpj, instagram, ativo,
  endereco_supermercado!endereco_supermercado_supermercado_id_fkey ( id, rua, numero, bairro, cidade, estado, cep ),
  panfleto!panfleto_supermercado_id_fkey ( id, url_publicacao, url_imagem, data_publicacao, data_coleta, status )
`;

function resolverUrlImagemPanfleto(valor) {
  if (!valor) return null;
  if (/^https?:\/\//i.test(valor)) return valor;

  const caminhoLimpo = valor.replace(/^\/+/, '');
  const { data } = supabase.storage.from(BUCKET_PANFLETOS).getPublicUrl(caminhoLimpo);
  return data?.publicUrl ?? null;
}

function panfletoValido(panfleto, agora = new Date()) {
  if (!panfleto?.url_imagem) return false;

  const dataRefStr = panfleto.data_publicacao || panfleto.data_coleta;
  if (!dataRefStr) return false;

  const dataRef = new Date(dataRefStr);
  if (Number.isNaN(dataRef.getTime())) return false;

  // Ex.: registro em 18/11 -> válido até +30 dias (18/12)
  const limiteValidade = new Date(dataRef.getTime() + DIAS_VALIDADE_PANFLETO * 24 * 60 * 60 * 1000);
  return agora >= dataRef && agora <= limiteValidade;
}

function normalizarPanfletos(lista = []) {
  const agora = new Date();
  return [...lista]
    .sort((a, b) => {
      const da = new Date(a.data_publicacao || a.data_coleta || 0).getTime();
      const db = new Date(b.data_publicacao || b.data_coleta || 0).getTime();
      return db - da;
    })
    .filter((p) => panfletoValido(p, agora))
    .slice(0, MAX_PANFLETOS_EXIBICAO)
    .map((p) => ({
      ...p,
      imagem_url: resolverUrlImagemPanfleto(p.url_imagem),
    }))
    .filter((p) => Boolean(p.imagem_url));
}

// Converte a linha do banco no formato que as telas usam
function normalizarMercado(row) {
  const enderecos = row.endereco_supermercado ?? [];
  return {
    supermercado_id: row.id,
    supermercado: row.nome,
    cnpj: row.cnpj ?? null,
    instagram: row.instagram ?? null,
    ativo: row.ativo,
    enderecos,
    endereco: formatarEndereco(enderecos[0]),
    panfletos: normalizarPanfletos(row.panfleto ?? []),
  };
}

// Mercados ativos com endereços e até 3 panfletos válidos (máx. 30 dias)
export async function getSupermercados() {
  const { data, error } = await supabase
    .from('supermercado')
    .select(CAMPOS_MERCADO)
    .eq('ativo', true)
    .order('nome', { ascending: true })
    .order('data_coleta', { referencedTable: 'panfleto', ascending: false })
    .limit(10, { referencedTable: 'panfleto' });
  if (error) throw error;
  return (data ?? []).map(normalizarMercado);
}

// Detalhes de um mercado, com até 3 panfletos válidos (máx. 30 dias)
export async function getMercadoById(id) {
  const { data, error } = await supabase
    .from('supermercado')
    .select(CAMPOS_MERCADO)
    .eq('id', id)
    .order('data_coleta', { referencedTable: 'panfleto', ascending: false })
    .limit(10, { referencedTable: 'panfleto' })
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Supermercado não encontrado.');
  return normalizarMercado(data);
}
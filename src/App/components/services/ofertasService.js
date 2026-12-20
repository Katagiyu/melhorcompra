import { supabase } from '../supabaseClient';
import { calcularDesconto, dataHoje, formatarDataFim } from '../utils';

const BUCKET_PRODUTOS = 'produtos';

function resolverUrlImagemProduto(valor) {
  if (!valor) return null;
  if (/^https?:\/\//i.test(valor)) return valor;

  const caminhoLimpo = valor.replace(/^\/+/, '');
  const { data } = supabase.storage.from(BUCKET_PRODUTOS).getPublicUrl(caminhoLimpo);
  return data?.publicUrl ?? null;
}

// JOIN com produto e supermercado (e o panfleto de origem, quando existir).
// "!inner" faz os filtros em produto/supermercado também filtrarem as ofertas.
const CAMPOS_OFERTA = `
  id, produto_id, supermercado_id, panfleto_id,
  valor_original, valor_varejo, valor_atacado, data_inicio, data_fim, observacao,
  produto!oferta_produto_id_fkey!inner ( descricao, categoria, marca, imagem_path ),
  supermercado!oferta_supermercado_id_fkey!inner ( cnpj, nome, instagram, ativo ),
  panfleto!oferta_panfleto_id_fkey ( url_publicacao, url_imagem )
`;

const numero = (v) => (v === null || v === undefined ? null : Number(v));

// Converte a linha do banco no formato que as telas usam
export function normalizarOferta(row) {
  const original = numero(row.valor_original);
  const varejo = numero(row.valor_varejo);
  const desconto = calcularDesconto(original, varejo);
  const imagemPath = row.produto?.imagem_path ?? null;
  return {
    oferta_id: row.id,
    produto_id: row.produto_id,
    supermercado_id: row.supermercado_id,
    panfleto_id: row.panfleto_id,
    descricao: row.produto?.descricao ?? '',
    marca: row.produto?.marca ?? null,
    categoria: row.produto?.categoria ?? '',
    imagem_path: imagemPath,
    imagem_url: resolverUrlImagemProduto(imagemPath),
    supermercado: row.supermercado?.nome ?? '',
    instagram: row.supermercado?.instagram ?? null,
    valor_original: original,
    valor_varejo: varejo,
    valor_atacado: numero(row.valor_atacado),
    desconto_num: desconto,
    desconto_perc: desconto ? `-${desconto}%` : null,
    data_inicio: row.data_inicio,
    data_fim_iso: row.data_fim,
    data_fim: formatarDataFim(row.data_fim), // 'Até 16/10'
    observacao: row.observacao ?? null,
    panfleto_url_publicacao: row.panfleto?.url_publicacao ?? null,
    panfleto_url_imagem: row.panfleto?.url_imagem ?? null,
  };
}


//UTILIZAR SOMENTE SE A API TIVER PRODUTOS COM DATA ATUAL (7 DIAS)
// Ofertas vigentes hoje (data_inicio <= hoje <= data_fim) de mercados ativos
// function ofertasAtivas() {
//   const hoje = dataHoje();
//   return supabase
//     .from('oferta')
//     .select(CAMPOS_OFERTA)
//     .lte('data_inicio', hoje)
//     .gte('data_fim', hoje)
//     .eq('supermercado.ativo', true);
// }


//UTILIZAR SE A API NÃO TIVER PRODUTOS COM DATA ATUAL (7 DIAS)
function ofertasAtivas() {
  return supabase
    .from('oferta')
    .select(CAMPOS_OFERTA);
}

// Maior desconto primeiro; sem desconto vai para o fim
const porDesconto = (a, b) =>
  (b.desconto_num ?? -1) - (a.desconto_num ?? -1) || a.valor_varejo - b.valor_varejo;

// Remove caracteres que quebram a sintaxe do filtro .or() do PostgREST
const limparTermo = (t) => String(t || '').replace(/[,()%*"\\]/g, ' ').replace(/\s+/g, ' ').trim();

export async function getOfertas() {
  const { data, error } = await ofertasAtivas();
  if (error) throw error;
  return (data ?? []).map(normalizarOferta).sort(porDesconto);
}

export async function getOfertaById(id) {
  const { data, error } = await supabase
    .from('oferta')
    .select(CAMPOS_OFERTA)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Oferta não encontrada.');
  return normalizarOferta(data);
}

// Busca por descrição, marca ou categoria do produto; categoria opcional ('Todas' = sem filtro)
export async function buscarOfertas(termo = '', categoria = null) {
  let consulta = ofertasAtivas();

  const t = limparTermo(termo);
  if (t) {
    consulta = consulta.or(
      `descricao.ilike.%${t}%,marca.ilike.%${t}%,categoria.ilike.%${t}%`,
      { referencedTable: 'produto' }
    );
  }
  if (categoria && categoria !== 'Todas') {
    consulta = consulta.eq('produto.categoria', categoria);
  }

  const { data, error } = await consulta;
  if (error) throw error;
  return (data ?? []).map(normalizarOferta).sort(porDesconto);
}

// Ofertas vigentes de vários produtos (usado para achar o melhor preço de cada item da lista)
export async function getOfertasPorProdutos(produtoIds) {
  if (!produtoIds || produtoIds.length === 0) return [];
  const { data, error } = await ofertasAtivas().in('produto_id', produtoIds);
  if (error) throw error;
  return (data ?? []).map(normalizarOferta);
}

// Ofertas vigentes de um supermercado
export async function getOfertasPorSupermercado(supermercadoId) {
  const { data, error } = await ofertasAtivas().eq('supermercado_id', supermercadoId);
  if (error) throw error;
  return (data ?? []).map(normalizarOferta).sort(porDesconto);
}
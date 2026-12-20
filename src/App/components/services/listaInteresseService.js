import { supabase } from '../supabaseClient';

// Produtos da lista do usuário, em ordem alfabética
export async function getListaInteresse(usuarioId) {
  const { data, error } = await supabase
    .from('lista_interesse')
    .select('usuario_id, produto_id, produto!lista_interesse_produto_id_fkey!inner ( id, descricao, categoria, marca )')
    .eq('usuario_id', usuarioId);
  if (error) throw error;

  return (data ?? [])
    .map((r) => ({
      produto_id: r.produto_id,
      descricao: r.produto?.descricao ?? '',
      marca: r.produto?.marca ?? null,
      categoria: r.produto?.categoria ?? '',
    }))
    .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'));
}

// Insere na lista. Se o produto já estiver lá, não faz nada (a chave é usuario_id + produto_id).
export async function adicionarInteresse(usuarioId, produtoId) {
  const { error } = await supabase
    .from('lista_interesse')
    .upsert(
      { usuario_id: usuarioId, produto_id: produtoId },
      { onConflict: 'usuario_id,produto_id', ignoreDuplicates: true }
    );
  if (error) throw error;
  return { usuario_id: usuarioId, produto_id: produtoId };
}

export async function removerInteresse(usuarioId, produtoId) {
  const { error } = await supabase
    .from('lista_interesse')
    .delete()
    .eq('usuario_id', usuarioId)
    .eq('produto_id', produtoId);
  if (error) throw error;
}

// true se o produto já está na lista do usuário
export async function estaNaLista(usuarioId, produtoId) {
  const { data, error } = await supabase
    .from('lista_interesse')
    .select('produto_id')
    .eq('usuario_id', usuarioId)
    .eq('produto_id', produtoId)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}
const pad = (n) => String(n).padStart(2, '0');

// Formata número como moeda brasileira. Aceita null/undefined (valor_original pode ser nulo no banco).
export const formatBRL = (valor) =>
  valor === null || valor === undefined || isNaN(Number(valor))
    ? '—'
    : `R$ ${Number(valor).toFixed(2).replace('.', ',')}`;

// Oferta mais barata de um produto dentro de uma lista de ofertas.
export const melhorOferta = (ofertas, produtoId) =>
  ofertas
    .filter((o) => o.produto_id === produtoId)
    .sort((a, b) => a.valor_varejo - b.valor_varejo)[0] || null;

// Data de hoje no fuso do aparelho, no formato do Postgres: 'YYYY-MM-DD'
export const dataHoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// '2026-10-16' -> 'Até 16/10' (sem usar Date, para não sofrer com fuso horário)
export const formatarDataFim = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `Até ${m[3]}/${m[2]}` : '';
};

// Percentual inteiro de desconto, ou null quando não há valor_original válido
export const calcularDesconto = (original, atual) => {
  const o = Number(original);
  const a = Number(atual);
  if (!o || !isFinite(o) || !isFinite(a) || o <= a) return null;
  return Math.round((1 - a / o) * 100);
};

// { rua, numero, bairro, cidade, estado } -> 'Rua X, 10 - Bairro - Cidade/UF'
export const formatarEndereco = (e) => {
  if (!e) return '';
  const rua = [e.rua, e.numero].filter((v) => v !== null && v !== undefined && v !== '').join(', ');
  const cidadeUf = e.cidade && e.estado ? `${e.cidade}/${e.estado}` : e.cidade || e.estado;
  return [rua, [e.bairro, cidadeUf].filter(Boolean).join(' - ')].filter(Boolean).join(' - ');
};

// Aceita '@perfil', 'perfil' ou uma URL completa
export const instagramUrl = (valor) => {
  const v = String(valor || '').trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return `https://instagram.com/${v.replace(/^@/, '').replace(/\/+$/, '')}`;
};

export const instagramRotulo = (valor) => {
  const v = String(valor || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return `@${v.replace(/\/+$/, '').split('/').pop()}`;
  return v.startsWith('@') ? v : `@${v}`;
};

// Texto amigável para qualquer erro (Supabase, rede ou Error comum)
export const mensagemErro = (e, padrao = 'Algo deu errado. Tente novamente.') => {
  const msg = e && typeof e.message === 'string' ? e.message : '';
  if (!msg) return padrao;
  if (/network request failed|failed to fetch|network error/i.test(msg)) {
    return 'Sem conexão com o servidor. Verifique sua internet e tente de novo.';
  }
  return msg;
};
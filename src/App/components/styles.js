import { StyleSheet } from 'react-native';

// ==========================================
// ESTILIZAÇÃO DO APP (Paleta de Cores Padrão)
// ==========================================
export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },

  containerFlex: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },

  header: {
    backgroundColor: '#2563EB',
    paddingBottom: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },

  headerLado: {
    width: 96,
  },

  headerVoltar: {
    minHeight: 44,
    justifyContent: 'center',
  },

  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },

  backButton: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },

  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },

  scrollList: {
    padding: 16,
    paddingBottom: 24,
  },

  perfilHeaderBox: {
    alignItems: 'center',
    marginBottom: 24,
  },

  avatarGrande: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginBottom: 12,
  },

  avatarMedio: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },

  olaTexto: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#111827',
  },

  subOlaTexto: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 20,
  },

  btnGoogle: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },

  btnGoogleText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
  },

  formBox: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  labelForm: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 12,
  },

  input: {
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    marginBottom: 12,
  },

  btnPrimario: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 4,
  },

  btnPrimarioText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },

  chipContainer: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },

  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#F5F7FA',
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },

  chipAtivo: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },

  chipText: {
    color: '#6B7280',
    fontSize: 14,
    fontWeight: '600',
  },

  chipTextAtivo: {
    color: '#FFFFFF',
  },

  cardOferta: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  cardLeft: {
    position: 'relative',
    marginRight: 12,
  },

  cardImg: {
    width: 80,
    height: 80,
    borderRadius: 8,
    resizeMode: 'cover',
  },

  badgeDesconto: {
    position: 'absolute',
    bottom: -4,
    left: 4,
    backgroundColor: '#EF4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },

  badgeDescontoText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold',
  },

  cardRight: {
    flex: 1,
    justifyContent: 'center',
  },

  cardSupermercado: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: 2,
  },

  cardDescricao: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 4,
  },

  precoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },

  precoOriginal: {
    fontSize: 12,
    color: '#6B7280',
    textDecorationLine: 'line-through',
    marginRight: 8,
  },

  precoVarejo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#16A34A',
  },

  cardFooterInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  dataFimText: {
    fontSize: 11,
    color: '#6B7280',
  },

  combustivelText: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '600',
  },

  searchBarBox: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },

  searchInput: {
    backgroundColor: '#F5F7FA',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
  },

  sectionSubtitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 12,
  },

  sectionSubtitlePad: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
    marginTop: 20,
    marginBottom: 12,
  },

  emptyBox: {
    alignItems: 'center',
    marginTop: 40,
  },

  emptyText: {
    color: '#6B7280',
    fontSize: 14,
  },

  cardSupermercadoItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  mercadoImg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginRight: 16,
  },

  mercadoInfo: {
    flex: 1,
  },

  mercadoNome: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
  },

  mercadoEndereco: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },

  mercadoDistancia: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '600',
    marginTop: 4,
  },

  perfilLogadoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },

  perfilNome: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#111827',
  },

  perfilEmail: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },

  menuItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 16,
    marginBottom: 10,
  },

  menuItemText: {
    fontSize: 15,
    color: '#111827',
    fontWeight: '500',
  },

  produtoImgGrande: {
    width: '100%',
    height: 250,
    resizeMode: 'contain',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    marginBottom: 16,
  },

  mercadoImgGrande: {
    width: '100%',
    height: 180,
    resizeMode: 'cover',
    borderRadius: 12,
    marginBottom: 16,
  },

  detalheCardInfo: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },

  detalheTitulo: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 4,
  },

  detalheMercado: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 16,
  },

  precoBoxGrande: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },

  precoOriginalGrande: {
    fontSize: 16,
    color: '#6B7280',
    textDecorationLine: 'line-through',
    marginRight: 12,
  },

  precoVarejoGrande: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#16A34A',
  },

  btnAddLista: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },

  btnAddListaText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },

  cardSimiliar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },

  similiarSuper: {
    fontSize: 14,
    color: '#111827',
  },

  similiarPreco: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#16A34A',
  },

  mercadoBotoesAcao: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },

  btnAcaoSecundario: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    marginHorizontal: 4,
  },

  btnAcaoText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },

  bottomTab: {
    minHeight: 56,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 8,
  },

  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },

  tabText: {
    fontSize: 12,
    color: '#6B7280',
  },

  tabTextAtivo: {
    color: '#2563EB',
    fontWeight: 'bold',
  },

  // ---------- Perfil ----------
  perfilHeaderContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  perfilAvatar: { width: 64, height: 64, borderRadius: 32 },
  perfilDados: { marginLeft: 16, flex: 1 },
  avatarVazio: { backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center' },
  avatarVazioTexto: { fontSize: 26, fontWeight: 'bold', color: '#2563EB' },
  btnSair: { marginTop: 32, backgroundColor: '#EF4444' },

  // ---------- Botões / estados vazios ----------
  btnFlex: { flex: 1 },
  btnAddListaOn: { backgroundColor: '#16A34A' },
  rowAcoes: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  btnAcaoAtivo: { backgroundColor: '#DCFCE7', borderColor: '#16A34A' },
  btnFav: {
    width: 52,
    height: 48,
    marginLeft: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F5F7FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFavOn: { backgroundColor: '#FEE2E2', borderColor: '#EF4444' },
  btnFavText: { fontSize: 24, color: '#EF4444' },
  btnSecundario: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 12,
  },
  btnSecundarioText: { color: '#111827', fontWeight: '600', fontSize: 14 },
  btnVazio: { paddingHorizontal: 28, marginTop: 20 },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', color: '#111827', marginBottom: 6 },
  emptySub: { fontSize: 14, color: '#6B7280', textAlign: 'center', paddingHorizontal: 24 },

  // ---------- Lista de compras ----------
  itemLista: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  checkboxOn: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  checkboxTick: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  itemInfo: { flex: 1, paddingRight: 8 },
  itemTitulo: { fontSize: 15, fontWeight: 'bold', color: '#111827' },
  itemTituloRiscado: { textDecorationLine: 'line-through', color: '#9CA3AF' },
  itemSub: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  itemDireita: { alignItems: 'center' },
  qtdBox: { flexDirection: 'row', alignItems: 'center' },
  qtdBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtdBtnText: { fontSize: 18, color: '#2563EB', fontWeight: 'bold' },
  qtdNum: { minWidth: 26, textAlign: 'center', fontSize: 15, fontWeight: 'bold', color: '#111827' },
  removerTexto: { fontSize: 12, color: '#EF4444', marginTop: 6 },
  totalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  totalLabel: { fontSize: 14, color: '#6B7280' },
  totalValor: { fontSize: 22, fontWeight: 'bold', color: '#16A34A' },
  premiumCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  premiumTitulo: { fontSize: 15, fontWeight: 'bold', color: '#1D4ED8' },
  premiumTexto: { fontSize: 13, color: '#374151', marginTop: 4 },

  // ---------- Favoritos ----------
  cardFavorito: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  favPreco: { fontSize: 18, fontWeight: 'bold', color: '#16A34A', marginTop: 4 },
  favMercado: { fontSize: 13, fontWeight: 'normal', color: '#6B7280' },
});

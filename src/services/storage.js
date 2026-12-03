const STORAGE_KEYS = {
  FILAMENTS: 'filamentflow_filaments',
  UNIFIED_ORDERS: 'filamentflow_unified_orders',
  PRINTS: 'filamentflow_prints',
  CATEGORIES: 'filamentflow_categories',
  BRANDS: 'filamentflow_brands',
  ACC_CATEGORIES: 'filamentflow_acc_categories',
  PROXIMAS: 'filamentflow_proximas',
  STOCK_ADJUSTMENTS: 'filamentflow_stock_adjustments',
  SALES: 'filamentflow_sales',
  POPZU_SYNC: 'filamentflow_popzu_sync',
  POPZU_CUSTOS: 'filamentflow_popzu_custos',
  PRICE_SETTINGS: 'filamentflow_calc_settings',
  EXTRAS_VENDA: 'filamentflow_extras_venda'
};

// --- GENERIC HELPERS ---
// Chaves que estavam corrompidas nesta sessão (o Dashboard mostra um aviso)
const chavesCorrompidas = [];
export const getChavesCorrompidas = () => [...chavesCorrompidas];

// Lê uma chave em JSON sem travar o app. Se o conteúdo estiver corrompido (ou com formato errado),
// guarda uma cópia em "<chave>_corrompido_<data>" — para a próxima gravação não apagar o que havia —
// e devolve o valor padrão.
const lerJSON = (key, padrao, valido = () => true) => {
  const data = localStorage.getItem(key);
  if (data === null || data === '') return padrao;
  try {
    const valor = JSON.parse(data);
    if (valido(valor)) return valor;
  } catch { /* trata abaixo */ }
  const copia = `${key}_corrompido_${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    localStorage.setItem(copia, data);
    localStorage.removeItem(key);
  } catch { /* sem espaço para a cópia: mantém a chave original intacta */ }
  console.error(`FilamentFlow: dados corrompidos em "${key}". Cópia guardada em "${copia}".`);
  if (!chavesCorrompidas.includes(key)) chavesCorrompidas.push(key);
  return padrao;
};

const getFromStorage = (key) => lerJSON(key, [], Array.isArray);

// Lê todas as listas na abertura do app, para os dados corrompidos serem detectados
// (e avisados no Dashboard) antes de qualquer tela gravar por cima.
const CHAVES_LISTA = ['FILAMENTS', 'UNIFIED_ORDERS', 'PRINTS', 'CATEGORIES', 'BRANDS', 'ACC_CATEGORIES', 'PROXIMAS', 'STOCK_ADJUSTMENTS', 'SALES', 'EXTRAS_VENDA'];
export const verificarDados = () => {
  CHAVES_LISTA.forEach(k => lerJSON(STORAGE_KEYS[k], null, Array.isArray));
  ['POPZU_SYNC', 'POPZU_CUSTOS', 'PRICE_SETTINGS']
    .forEach(k => lerJSON(STORAGE_KEYS[k], null, v => v === null || (typeof v === 'object' && !Array.isArray(v))));
};

const saveToStorage = (key, data) => {
  localStorage.setItem(key, JSON.stringify(data));
};

const generateId = () => crypto.randomUUID();

// --- FILAMENTS ---
// Lista guardada, só com o SKU normalizado para texto (inclui cadastros com SKU repetido)
const lerFilamentos = () => getFromStorage(STORAGE_KEYS.FILAMENTS).map(f => ({ ...f, sku: String(f.sku) }));

// Só lê: se houver SKU repetido, o app usa o primeiro cadastro (os outros continuam guardados
// e aparecem no aviso do Dashboard, onde dá para removê-los).
export const getFilaments = () => {
  const seen = new Set();
  return lerFilamentos().filter(f => { if (seen.has(f.sku)) return false; seen.add(f.sku); return true; });
};

// SKUs com mais de um cadastro: [{ sku, quantidade }]
export const getSkusRepetidos = () => {
  const cont = new Map();
  lerFilamentos().forEach(f => cont.set(f.sku, (cont.get(f.sku) || 0) + 1));
  return [...cont].filter(([, n]) => n > 1).map(([sku, quantidade]) => ({ sku, quantidade }));
};

// Remove os cadastros repetidos, mantendo o primeiro de cada SKU (o que o app já usa)
export const removerSkusRepetidos = () => {
  const antes = lerFilamentos().length;
  const unicos = getFilaments();
  saveToStorage(STORAGE_KEYS.FILAMENTS, unicos);
  return antes - unicos.length;
};

export const saveFilament = (filament) => {
  const filaments = lerFilamentos();

  if (filament.id) {
    const existingIndex = filaments.findIndex(f => f.id === filament.id);
    if (existingIndex >= 0) {
      filaments[existingIndex] = { ...filaments[existingIndex], ...filament };
      saveToStorage(STORAGE_KEYS.FILAMENTS, filaments);
      return;
    }
  }

  const existingIndex = filaments.findIndex(f => f.sku === filament.sku);
  if (existingIndex >= 0) {
    filaments[existingIndex] = { ...filaments[existingIndex], ...filament };
  } else {
    filaments.push({ ...filament, id: generateId(), createdAt: new Date().toISOString() });
  }

  saveToStorage(STORAGE_KEYS.FILAMENTS, filaments);
};

export const deleteFilament = (id) => {
  saveToStorage(STORAGE_KEYS.FILAMENTS, lerFilamentos().filter(f => f.id !== id));
};

// --- UNIFIED ORDERS ---
// Each order: { id, date, store, shipping, otherCosts, createdAt, pending, receivedAt, items: [...] }
// pending = true: comprado mas ainda não recebido (não conta no estoque nem no preço por grama).
// Pedidos sem o campo são antigos e contam como recebidos.
// Each item: { type: 'filament', sku, weightGrams, price }
//         OR { type: 'accessory', name, category, quantity, price }

// Só lê (as correções de dados antigos ficam em migrarDadosLegados, que roda ao abrir o app)
export const getUnifiedOrders = () =>
  getFromStorage(STORAGE_KEYS.UNIFIED_ORDERS).map(o => ({
    ...o,
    items: (o.items || []).map(i => (i.type === 'filament' ? { ...i, sku: String(i.sku) } : i)),
  }));

export const saveUnifiedOrder = (order) => {
  const orders = getUnifiedOrders();
  const newOrder = { ...order, id: generateId(), createdAt: new Date().toISOString() };
  orders.push(newOrder);
  saveToStorage(STORAGE_KEYS.UNIFIED_ORDERS, orders);
  return newOrder;
};

export const updateUnifiedOrder = (order) => {
  const orders = getUnifiedOrders();
  const idx = orders.findIndex(o => o.id === order.id);
  if (idx >= 0) {
    orders[idx] = { ...orders[idx], ...order };
    saveToStorage(STORAGE_KEYS.UNIFIED_ORDERS, orders);
  }
};

export const isOrderPending = (order) => order.pending === true;

export const markOrderReceived = (id) => {
  updateUnifiedOrder({ id, pending: false, receivedAt: new Date().toISOString() });
};

export const markOrderPending = (id) => {
  updateUnifiedOrder({ id, pending: true, receivedAt: null });
};

export const deleteUnifiedOrder = (id) => {
  saveToStorage(STORAGE_KEYS.UNIFIED_ORDERS, getUnifiedOrders().filter(o => o.id !== id));
};

// --- PRINTS ---
// Só lê (as correções de dados antigos ficam em migrarDadosLegados, que roda ao abrir o app)
export const getPrints = () =>
  getFromStorage(STORAGE_KEYS.PRINTS).map(p => ({
    ...p,
    filamentsUsed: (p.filamentsUsed || []).map(f => ({ ...f, sku: String(f.sku) })),
  }));

// Grava o preço por grama de cada filamento no momento do registro, para o custo
// da impressão não mudar quando houver compras novas com outro preço.
// Na edição, mantém o preço já gravado dos filamentos que continuam na impressão.
const comPrecoGravado = (filamentsUsed = [], anteriores = []) =>
  filamentsUsed.map(f => {
    const antigo = anteriores.find(a => a.sku === String(f.sku) && Number(a.pricePerGram) > 0);
    const ppg = antigo ? Number(antigo.pricePerGram) : getFilamentPricePerGram(String(f.sku));
    return ppg > 0 ? { ...f, pricePerGram: ppg } : { ...f };
  });

export const savePrint = (print) => {
  const prints = getPrints();
  if (print.id) {
    const index = prints.findIndex(p => p.id === print.id);
    if (index >= 0) {
      const filamentsUsed = comPrecoGravado(print.filamentsUsed || prints[index].filamentsUsed, prints[index].filamentsUsed);
      prints[index] = { ...prints[index], ...print, filamentsUsed };
      saveToStorage(STORAGE_KEYS.PRINTS, prints);
      return prints[index];
    }
  }
  const newPrint = { ...print, filamentsUsed: comPrecoGravado(print.filamentsUsed), id: generateId(), date: print.date || new Date().toISOString() };
  prints.push(newPrint);
  saveToStorage(STORAGE_KEYS.PRINTS, prints);
  return newPrint;
};

export const deletePrint = (id) => {
  saveToStorage(STORAGE_KEYS.PRINTS, getPrints().filter(p => p.id !== id));
};

// --- STOCK CALCULATION ---
// Calcula o estoque de TODOS os SKUs numa passada só (pedidos, impressões e ajustes lidos uma vez).
// Devolve { [sku]: { in, out, adjust, incoming } } em gramas.
const calcularEstoque = () => {
  const porSku = new Map();
  const de = (sku) => {
    const k = String(sku);
    if (!porSku.has(k)) porSku.set(k, { in: 0, out: 0, adjust: 0, incoming: 0 });
    return porSku.get(k);
  };

  getUnifiedOrders().forEach(order => {
    const campo = isOrderPending(order) ? 'incoming' : 'in';
    order.items.filter(i => i.type === 'filament')
      .forEach(i => { de(i.sku)[campo] += Number(i.weightGrams) || 0; });
  });

  getPrints().forEach(print => {
    // Como antes: só a primeira linha de cada SKU numa impressão entra na saída
    const vistos = new Set();
    (print.filamentsUsed || []).forEach(f => {
      if (vistos.has(f.sku)) return;
      vistos.add(f.sku);
      de(f.sku).out += Number(f.weightGrams) || 0;
    });
  });

  getStockAdjustments().forEach(a => { de(a.sku).adjust += Number(a.deltaGrams) || 0; });
  return porSku;
};

const VAZIO = { in: 0, out: 0, adjust: 0, incoming: 0 };
const saldo = (t) => t.in - t.out + t.adjust;

export const getFilamentStock = (sku) => saldo(calcularEstoque().get(String(sku)) || VAZIO);

// Gramas compradas e ainda não recebidas
export const getFilamentIncoming = (sku) => (calcularEstoque().get(String(sku)) || VAZIO).incoming;

// --- STOCK ADJUSTMENTS ---
// Correções manuais do estoque (ex.: pesar o carretel). Guardam só a diferença em gramas,
// por isso não mexem em pedidos, impressões nem no preço por grama.
// Each adjustment: { id, sku, date, deltaGrams, previousGrams, realGrams }
export const getStockAdjustments = () => getFromStorage(STORAGE_KEYS.STOCK_ADJUSTMENTS);

export const adjustFilamentStock = (sku, realGrams) => {
  const previousGrams = getFilamentStock(sku);
  const deltaGrams = Number(realGrams) - previousGrams;
  if (deltaGrams === 0) return null;
  const adjustment = { id: generateId(), sku, date: new Date().toISOString(), deltaGrams, previousGrams, realGrams: Number(realGrams) };
  saveToStorage(STORAGE_KEYS.STOCK_ADJUSTMENTS, [...getStockAdjustments(), adjustment]);
  return adjustment;
};

export const getAllFilamentsWithStock = () => {
  const estoque = calcularEstoque();
  return getFilaments().map(f => {
    const t = estoque.get(f.sku) || VAZIO;
    return { ...f, currentStock: saldo(t), incomingGrams: t.incoming };
  });
};

// --- CATEGORIES ---
const DEFAULT_CATEGORIES = ['PLA Basic', 'PLA Matte', 'PLA Silk', 'PETG Basic', 'PETG CF', 'ABS', 'TPU', 'PVA'];

export const getCategories = () => {
  const cats = lerJSON(STORAGE_KEYS.CATEGORIES, null, Array.isArray);
  if (!cats) { saveToStorage(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES); return [...DEFAULT_CATEGORIES]; }
  return cats;
};

export const saveCategory = (category) => {
  const cats = getCategories();
  if (!cats.includes(category)) { cats.push(category); saveToStorage(STORAGE_KEYS.CATEGORIES, cats); }
};

export const deleteCategory = (category) => {
  saveToStorage(STORAGE_KEYS.CATEGORIES, getCategories().filter(c => c !== category));
};

export const saveAllCategories = (cats) => saveToStorage(STORAGE_KEYS.CATEGORIES, cats);

// --- BRANDS ---
const DEFAULT_BRANDS = ['Sunlu', 'Bambu Lab', 'eSUN', 'Creality', 'Polymaker'];

export const getBrands = () => {
  const brands = lerJSON(STORAGE_KEYS.BRANDS, null, Array.isArray);
  if (!brands) { saveToStorage(STORAGE_KEYS.BRANDS, DEFAULT_BRANDS); return [...DEFAULT_BRANDS]; }
  return brands;
};

export const saveBrand = (brand) => {
  const brands = getBrands();
  if (!brands.includes(brand)) { brands.push(brand); saveToStorage(STORAGE_KEYS.BRANDS, brands); }
};

export const deleteBrand = (brand) => {
  saveToStorage(STORAGE_KEYS.BRANDS, getBrands().filter(b => b !== brand));
};

export const saveAllBrands = (brands) => saveToStorage(STORAGE_KEYS.BRANDS, brands);

// --- COST CALCULATION ---
// Preço médio por grama de cada SKU, somando TODOS os itens com preço de todos os pedidos recebidos
// (inclusive vários carretéis do mesmo SKU no mesmo pedido).
// Fica em cache enquanto os pedidos guardados não mudarem, para não reler tudo a cada cálculo.
let priceCache = { raw: null, map: new Map() };

const getPriceMap = () => {
  const raw = localStorage.getItem(STORAGE_KEYS.UNIFIED_ORDERS);
  if (raw === priceCache.raw) return priceCache.map;
  const totals = new Map();
  getUnifiedOrders().filter(o => !isOrderPending(o)).forEach(order => {
    (order.items || [])
      .filter(i => i.type === 'filament' && Number(i.price) > 0)
      .forEach(i => {
        const t = totals.get(i.sku) || { cost: 0, grams: 0 };
        t.cost += Number(i.price);
        t.grams += Number(i.weightGrams) || 0;
        totals.set(i.sku, t);
      });
  });
  const map = new Map();
  totals.forEach((t, sku) => { if (t.grams > 0) map.set(sku, t.cost / t.grams); });
  priceCache = { raw: localStorage.getItem(STORAGE_KEYS.UNIFIED_ORDERS), map };
  return map;
};

export const getFilamentPricePerGram = (sku) => getPriceMap().get(String(sku)) || 0;

// Sem compra registrada nos Pedidos o preço por grama é 0 e o material entra como €0
export const temCompraRegistrada = (sku) => getFilamentPricePerGram(sku) > 0;

// Preço médio por grama de todas as compras de filamento (opcionalmente só de uma categoria)
export const getAveragePricePerGram = (categoria = null) => {
  const categoriaPorSku = new Map(getFilaments().map(f => [f.sku, f.categoria]));
  let totalCost = 0;
  let totalGrams = 0;
  getUnifiedOrders().filter(o => !isOrderPending(o)).forEach(order => {
    order.items
      .filter(i => i.type === 'filament' && Number(i.price) > 0)
      .filter(i => !categoria || categoriaPorSku.get(i.sku) === categoria)
      .forEach(i => {
        totalCost += Number(i.price);
        totalGrams += Number(i.weightGrams);
      });
  });
  return totalGrams > 0 ? totalCost / totalGrams : 0;
};

// Usa o preço gravado no registro da impressão; sem preço gravado, usa a média atual dos Pedidos
export const getPrintCost = (print) => {
  return (print.filamentsUsed || []).reduce((acc, f) => {
    const ppg = Number(f.pricePerGram) > 0 ? Number(f.pricePerGram) : getFilamentPricePerGram(f.sku);
    return acc + ppg * (Number(f.weightGrams) || 0);
  }, 0);
};

// --- ACCESSORIES HELPERS ---
export const getAccessoriesByCategory = (category) => {
  const orders = getUnifiedOrders();
  const names = new Set();
  orders.filter(o => !isOrderPending(o)).forEach(order => {
    order.items
      .filter(i => i.type === 'accessory' && i.category === category)
      .forEach(i => names.add(i.name));
  });
  return [...names].sort();
};

// --- ACCESSORY CATEGORIES ---
const DEFAULT_ACC_CATEGORIES = ['Ferramentas', 'Consumíveis', 'Adesivos', 'Superfície de Impressão', 'Armazenamento', 'Limpeza', 'Eletrônica', 'Outros'];

export const getAccCategories = () => {
  const parsed = lerJSON(STORAGE_KEYS.ACC_CATEGORIES, null, Array.isArray);
  if (!parsed) { saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, DEFAULT_ACC_CATEGORIES); return [...DEFAULT_ACC_CATEGORIES]; }
  return parsed;
};

export const saveAccCategory = (cat) => {
  const cats = getAccCategories();
  if (!cats.includes(cat)) { cats.push(cat); saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, cats); }
};

export const deleteAccCategory = (cat) => {
  saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, getAccCategories().filter(c => c !== cat));
};

export const saveAllAccCategories = (cats) => saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, cats);

// --- CUSTO UNITÁRIO DOS ACESSÓRIOS (extras de uma venda: argola, saquinho, etiqueta...) ---
// Equipamentos não entram: não são gastos por peça vendida.
const CATEGORIAS_EQUIPAMENTO = ['Impressora', 'Impressora (devolvida)'];

// Custo de 1 unidade de cada acessório = soma dos preços ÷ soma das quantidades de todas as
// compras recebidas com preço (o preço do item no pedido já inclui a parte do frete e do desconto).
// Devolve [{ name, category, unitCost, quantity }] em ordem de nome.
// Acessórios que o dono marcou como "Extra de venda" (gastos por peça: argola, saquinho...).
// Guarda só os nomes; só eles aparecem na lista de extras do Orçamento.
export const getExtrasVenda = () => getFromStorage(STORAGE_KEYS.EXTRAS_VENDA);

export const setExtraVenda = (nome, marcado) => {
  const n = String(nome || '').trim();
  if (!n) return;
  const outros = getExtrasVenda().filter(x => x !== n);
  saveToStorage(STORAGE_KEYS.EXTRAS_VENDA, marcado ? [...outros, n] : outros);
};

export const getCustosAcessorios = () => {
  const totais = new Map();
  getUnifiedOrders().filter(o => !isOrderPending(o)).forEach(order => {
    order.items
      .filter(i => i.type === 'accessory' && i.price != null && Number(i.quantity) > 0)
      .filter(i => !CATEGORIAS_EQUIPAMENTO.includes(i.category))
      .forEach(i => {
        const nome = String(i.name || '').trim();
        if (!nome) return;
        const t = totais.get(nome) || { name: nome, category: i.category, cost: 0, quantity: 0 };
        t.cost += Number(i.price) || 0;
        t.quantity += Number(i.quantity) || 0;
        totais.set(nome, t);
      });
  });
  return [...totais.values()]
    .map(t => ({ name: t.name, category: t.category, unitCost: t.cost / t.quantity, quantity: t.quantity }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
};

// --- PRÓXIMAS IMPRESSÕES ---
export const getProximas = () => getFromStorage(STORAGE_KEYS.PROXIMAS);

export const saveProxima = (item) => {
  const list = getProximas();
  list.push({ id: generateId(), ...item, createdAt: new Date().toISOString() });
  saveToStorage(STORAGE_KEYS.PROXIMAS, list);
};

export const updateProxima = (item) => {
  const list = getProximas();
  const idx = list.findIndex(p => p.id === item.id);
  if (idx >= 0) { list[idx] = { ...list[idx], ...item }; saveToStorage(STORAGE_KEYS.PROXIMAS, list); }
};

export const deleteProxima = (id) => {
  saveToStorage(STORAGE_KEYS.PROXIMAS, getProximas().filter(p => p.id !== id));
};

export const reorderProximas = (list) => saveToStorage(STORAGE_KEYS.PROXIMAS, list);

// --- VENDAS ---
// Each sale: { id, date, client, description, printIds, materialCost, costTotal,
//              suggestedPrice, finalPrice (preço do produto com IVA, sem o envio), vatPct, notes, createdAt }
export const getSales = () => getFromStorage(STORAGE_KEYS.SALES);

export const saveSale = (sale) => {
  const list = getSales();
  const idx = sale.id ? list.findIndex(s => s.id === sale.id) : -1;
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...sale };
  } else {
    list.push({ ...sale, id: generateId(), createdAt: new Date().toISOString() });
  }
  saveToStorage(STORAGE_KEYS.SALES, list);
};

export const deleteSale = (id) => {
  saveToStorage(STORAGE_KEYS.SALES, getSales().filter(s => s.id !== id));
};

// Campos opcionais (desde 03/12/2026):
//   marca           ex.: 'Nailmetry' (vazio = sem marca)
//   itens           [{ nome, detalhe, preco }]: o que foi vendido (ex.: itens do kit)
//   envioCobrado    frete pago pelo cliente (fora do finalPrice, que é só o produto)
//   envioPago       frete que nós pagamos à transportadora
//   pagamento       'paypal' | 'dinheiro' | 'transferencia' | 'outro' | ''
//   taxaPagamento   taxa cobrada pelo meio de pagamento (PayPal)

// Taxa do PayPal (conta da Espanha, pagamentos nacionais): 0,35 € + 2,9% do total recebido.
// Conferida com duas cobranças reais: 1 € → 0,38 € (30/11/2026) e 80 € → 2,67 € (03/12/2026).
export const PAYPAL_FIXO = 0.35;
export const PAYPAL_PCT = 2.9;
export const taxaPaypal = (totalRecebido) =>
  totalRecebido > 0 ? Math.round((PAYPAL_FIXO + totalRecebido * PAYPAL_PCT / 100) * 100) / 100 : 0;

// Resultado do envio de uma venda: cobrado do cliente − pago à transportadora
export const getResultadoEnvio = (sale) => (Number(sale.envioCobrado) || 0) - (Number(sale.envioPago) || 0);

// Marcas já usadas nas vendas, mais as do estúdio
export const getMarcasVenda = () => {
  const usadas = getSales().map(s => (s.marca || '').trim()).filter(Boolean);
  return [...new Set(['Nailmetry', 'DM Atelier', ...usadas])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
};

// IVA da última venda da mesma marca (para a próxima venda já vir com ele); null = nenhuma venda
export const getIvaDaMarca = (marca) => {
  const m = (marca || '').trim().toLowerCase();
  if (!m) return null;
  const ultima = getSales()
    .filter(s => (s.marca || '').trim().toLowerCase() === m)
    .sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''))[0];
  return ultima ? Number(ultima.vatPct) || 0 : null;
};

// Itens já vendidos (nome → último preço), para sugerir na próxima venda
export const getItensVendidos = () => {
  const mapa = new Map();
  getSales()
    .slice()
    .sort((a, b) => (a.createdAt || a.date || '').localeCompare(b.createdAt || b.date || ''))
    .forEach(s => (s.itens || []).forEach(i => {
      if (i.nome && i.nome.trim()) mapa.set(i.nome.trim(), Number(i.preco) || 0);
    }));
  return [...mapa.entries()].map(([nome, preco]) => ({ nome, preco }));
};

// Lucro de uma venda: preço do produto sem IVA menos o custo gravado na venda,
// mais o resultado do envio (cobrado − pago) e menos a taxa de pagamento.
// Vendas sem custo (ex.: importadas da Popzu) devolvem null e ficam fora do lucro.
export const temCusto = (sale) => sale.costTotal !== null && sale.costTotal !== undefined;

export const getSaleProfit = (sale) => {
  if (!temCusto(sale)) return null;
  const semIva = (Number(sale.finalPrice) || 0) / (1 + (Number(sale.vatPct) || 0) / 100);
  return semIva - (Number(sale.costTotal) || 0) + getResultadoEnvio(sale) - (Number(sale.taxaPagamento) || 0);
};

// --- SINCRONIZAÇÃO POPZU (planilha Vendas_Popzu via Apps Script) ---
export const getPopzuConfig = () => {
  try { return { url: '', token: '', lastSync: null, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.POPZU_SYNC) || '{}') }; }
  catch { return { url: '', token: '', lastSync: null }; }
};

export const savePopzuConfig = (cfg) => {
  localStorage.setItem(STORAGE_KEYS.POPZU_SYNC, JSON.stringify({ ...getPopzuConfig(), ...cfg }));
};

const TAMANHOS_OCULTOS = ['', 'Normal', 'Único'];

// Linha da aba Vendas da planilha → venda do app
const temNumero = (v) => v !== null && v !== undefined && v !== '' && !isNaN(Number(v));

const popzuParaVenda = (r) => ({
  id:          `popzu-${r.id}`,
  source:      'popzu',
  externalId:  r.id,
  date:        r.data || '',
  origem:      r.origem || '',
  description: r.produto + (TAMANHOS_OCULTOS.includes(r.tamanho || '') ? '' : ` · ${r.tamanho}`),
  quantity:    Number(r.qtd) || 1,
  unitPrice:   r.preco,
  finalPrice:  Number(r.total) || 0,
  semPreco:    r.total === null || r.total === undefined,
  vatPct:      0,
  // Custo por peça gravado na planilha (coluna O da aba Vendas); sem custo = fora do lucro
  unitCost:    temNumero(r.custoUnit) ? Number(r.custoUnit) : null,
  costTotal:   temNumero(r.custoUnit) ? Math.round(Number(r.custoUnit) * (Number(r.qtd) || 1) * 100) / 100 : null,
  client:      r.cliente || '',
  notes:       [r.pagamento, r.entrega, r.obs].filter(Boolean).join(' · '),
  pronta:      r.pronta || '',
  printIds:    [],
});

// A planilha é a fonte das vendas Popzu: substitui todas as vendas Popzu do app pelas da planilha
// Custos definidos no app para vendas Popzu (peças avulsas/personalizadas).
// { [externalId]: { costTotal, printIds, metodo: 'impressoes' | 'manual', updatedAt } }
// Têm prioridade sobre o custo da planilha e sobrevivem às sincronizações.
export const getPopzuCustos = () => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.POPZU_CUSTOS) || '{}'); } catch { return {}; }
};

const comCustoDoApp = (venda, custos) => {
  const c = custos[venda.externalId];
  if (!c) return { ...venda, costSource: temNumero(venda.costTotal) ? 'planilha' : null };
  return { ...venda, costTotal: Number(c.costTotal) || 0, printIds: c.printIds || [], costSource: c.metodo === 'impressoes' ? 'impressoes' : 'manual' };
};

// custo = null remove o custo do app (volta a usar o da planilha, se houver)
export const setPopzuCusto = (externalId, custo) => {
  const custos = getPopzuCustos();
  if (custo === null) delete custos[externalId];
  else custos[externalId] = { ...custo, updatedAt: new Date().toISOString() };
  localStorage.setItem(STORAGE_KEYS.POPZU_CUSTOS, JSON.stringify(custos));
  // Atualiza já a venda guardada, sem esperar a próxima sincronização
  const vendas = getSales().map(v => {
    if (v.source !== 'popzu' || v.externalId !== externalId) return v;
    const base = { ...v, costTotal: temNumero(v.unitCost) ? Math.round(v.unitCost * (Number(v.quantity) || 1) * 100) / 100 : null, printIds: [] };
    return comCustoDoApp(base, custos);
  });
  saveToStorage(STORAGE_KEYS.SALES, vendas);
};

export const aplicarVendasPopzu = (linhas) => {
  const atuais = getSales();
  const antigas = new Map(atuais.filter(s => s.source === 'popzu').map(s => [s.externalId, s]));
  const custos = getPopzuCustos();
  const novas = linhas.map(popzuParaVenda).map(v => comCustoDoApp(v, custos));
  let adicionadas = 0, alteradas = 0;
  novas.forEach(n => {
    const a = antigas.get(n.externalId);
    if (!a) { adicionadas++; return; }
    n.createdAt = a.createdAt;
    const semData = (o) => JSON.stringify({ ...o, createdAt: null });
    if (semData(a) !== semData(n)) alteradas++;
  });
  const idsNovos = new Set(novas.map(n => n.externalId));
  const removidas = [...antigas.keys()].filter(id => !idsNovos.has(id)).length;
  const agora = new Date().toISOString();
  saveToStorage(STORAGE_KEYS.SALES, [
    ...atuais.filter(s => s.source !== 'popzu'),
    ...novas.map(n => ({ ...n, createdAt: n.createdAt || agora })),
  ]);
  savePopzuConfig({ lastSync: agora });
  return { total: novas.length, adicionadas, alteradas, removidas };
};

// Busca as vendas na planilha (URL do app da Web do Apps Script + senha)
export const buscarVendasPopzu = async () => {
  const { url, token } = getPopzuConfig();
  if (!url || !token) throw new Error('Configure o endereço e a senha da planilha (⚙️ Popzu).');
  let resp;
  try {
    resp = await fetch(`${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`);
  } catch {
    throw new Error('Não foi possível acessar a planilha. Verifique a internet e o endereço.');
  }
  let dados;
  try { dados = await resp.json(); } catch {
    throw new Error('A planilha não respondeu como esperado. Confira se o endereço termina em /exec e se o acesso está como "Qualquer pessoa".');
  }
  if (!dados.ok) throw new Error(dados.error || 'Erro na planilha.');
  return aplicarVendasPopzu(dados.vendas || []);
};

// --- MIGRAÇÕES ---
// 31/10/2026: o custo das vendas passou a NÃO incluir a mão de obra (ela fica no lucro).
// Tira a mão de obra (placas × minutos × €/h) das vendas cujo custo foi calculado a partir de impressões.
const MIG_CUSTO_SEM_MO = 'filamentflow_mig_custo_sem_mao_de_obra';

// Correções de dados antigos. Roda toda vez que o app abre (e após importar um backup),
// antes de qualquer tela ler os dados; só grava o que mudou.
const semIdRepetido = (lista) => {
  const vistos = new Set();
  return lista.filter(x => { if (vistos.has(x.id)) return false; vistos.add(x.id); return true; });
};

const migrarDadosLegados = () => {
  // Pedidos: nomes antigos de categorias/impressoras e registros duplicados
  const pedidosBrutos = getFromStorage(STORAGE_KEYS.UNIFIED_ORDERS);
  const pedidos = semIdRepetido(pedidosBrutos.map(o => ({
    ...o,
    items: (o.items || []).map(i => {
      if (i.type === 'accessory' && i.category === 'Electrónica') return { ...i, category: 'Eletrônica' };
      if (i.type === 'accessory' && i.category === 'Impressora') {
        if (i.name === 'P2S')      return { ...i, name: 'P2S-1' };
        if (i.name === 'A1 Combo') return { ...i, category: 'Impressora (devolvida)' };
      }
      return i;
    }),
  })));
  if (JSON.stringify(pedidos) !== JSON.stringify(pedidosBrutos)) saveToStorage(STORAGE_KEYS.UNIFIED_ORDERS, pedidos);

  // Filamentos sem id
  const filamentos = getFromStorage(STORAGE_KEYS.FILAMENTS);
  if (filamentos.some(f => !f.id)) {
    saveToStorage(STORAGE_KEYS.FILAMENTS, filamentos.map(f => (f.id ? f : { ...f, id: generateId() })));
  }

  // Impressões: id, impressora padrão, preço por grama gravado e registros duplicados
  const impressoesBrutas = getFromStorage(STORAGE_KEYS.PRINTS);
  const impressoes = semIdRepetido(impressoesBrutas.map(p => {
    const q = { ...p };
    if (!q.id) q.id = generateId();
    if (!q.printer || q.printer === 'Bambu Lab P2S' || q.printer === 'P2S') q.printer = 'P2S-1';
    if (q.filamentsUsed) {
      q.filamentsUsed = q.filamentsUsed.map(f => {
        const item = { ...f, sku: String(f.sku) };
        // Impressões antigas sem preço gravado: grava o preço médio atual (se houver compra)
        if (!(Number(item.pricePerGram) > 0)) {
          const ppg = getFilamentPricePerGram(item.sku);
          if (ppg > 0) item.pricePerGram = ppg;
        }
        return item;
      });
    }
    return q;
  }));
  if (JSON.stringify(impressoes) !== JSON.stringify(impressoesBrutas)) saveToStorage(STORAGE_KEYS.PRINTS, impressoes);

  // Categorias de acessórios em português do Brasil
  const cats = lerJSON(STORAGE_KEYS.ACC_CATEGORIES, null, Array.isArray);
  if (cats && cats.includes('Electrónica')) {
    saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, [...new Set(cats.map(c => (c === 'Electrónica' ? 'Eletrônica' : c)))]);
  }
};

export const executarMigracoes = () => {
  migrarDadosLegados();
  migrarCustoSemMaoDeObra();
};

const migrarCustoSemMaoDeObra = () => {
  if (localStorage.getItem(MIG_CUSTO_SEM_MO)) return;
  const cfg = { laborMinutes: 5, hourlyRate: 15, ...(getPriceSettingsRaw() || {}) };
  const moPorPlaca = (Number(cfg.laborMinutes) || 0) / 60 * (Number(cfg.hourlyRate) || 0);
  const tirar = (custo, placas) => Math.max(0, Math.round((Number(custo) - placas * moPorPlaca) * 100) / 100);

  const custos = getPopzuCustos();
  Object.values(custos).forEach(c => {
    if (c.metodo === 'impressoes' && (c.printIds || []).length) c.costTotal = tirar(c.costTotal, c.printIds.length);
  });
  localStorage.setItem(STORAGE_KEYS.POPZU_CUSTOS, JSON.stringify(custos));

  const vendas = getSales().map(v => {
    if (v.source === 'popzu') {
      const c = custos[v.externalId];
      return c ? { ...v, costTotal: Number(c.costTotal) || 0 } : v;
    }
    const n = (v.printIds || []).length;
    if (!n || !temCusto(v)) return v;
    return { ...v, costTotal: tirar(v.costTotal, n), laborCost: Math.round(n * moPorPlaca * 100) / 100 };
  });
  saveToStorage(STORAGE_KEYS.SALES, vendas);
  localStorage.setItem(MIG_CUSTO_SEM_MO, new Date().toISOString());
};

// --- BACKUP ---
const getPriceSettingsRaw = () => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.PRICE_SETTINGS) || 'null'); } catch { return null; }
};

// Data em que a migração "custo sem mão de obra" entrou no código (commit 8999743)
const DATA_MIG_CUSTO_SEM_MO = '2026-10-31T10:08:04.000Z';

// Backups antigos (versão ≤ 3) não dizem se os custos já estavam sem mão de obra.
// Deduz pela data de exportação: depois da migração ter rodado neste navegador (se rodou perto do
// lançamento) ou, sem essa referência, depois do commit da migração.
const backupJaMigrado = (backup) => {
  if (backup.migracoes) return Boolean(backup.migracoes.custoSemMaoDeObra);
  if (!backup.exportedAt) return false;
  const local = localStorage.getItem(MIG_CUSTO_SEM_MO);
  const limite = new Date(new Date(DATA_MIG_CUSTO_SEM_MO).getTime() + 7 * 864e5).toISOString();
  const referencia = local && local < limite ? local : DATA_MIG_CUSTO_SEM_MO;
  return backup.exportedAt >= referencia;
};

// --- LEMBRETE DE BACKUP ---
const ULTIMO_BACKUP = 'filamentflow_ultimo_backup';
export const getUltimoBackup = () => localStorage.getItem(ULTIMO_BACKUP);
export const registrarBackupFeito = () => localStorage.setItem(ULTIMO_BACKUP, new Date().toISOString());
export const temDadosGuardados = () =>
  [STORAGE_KEYS.FILAMENTS, STORAGE_KEYS.UNIFIED_ORDERS, STORAGE_KEYS.PRINTS, STORAGE_KEYS.SALES]
    .some(k => getFromStorage(k).length > 0);

export const exportBackup = () => ({
  version: 4,
  exportedAt: new Date().toISOString(),
  migracoes: { custoSemMaoDeObra: localStorage.getItem(MIG_CUSTO_SEM_MO) },
  filaments: getFilaments(),
  unifiedOrders: getUnifiedOrders(),
  prints: getPrints(),
  categories: getCategories(),
  brands: getBrands(),
  accCategories: getAccCategories(),
  stockAdjustments: getStockAdjustments(),
  proximas: getProximas(),
  sales: getSales(),
  priceSettings: getPriceSettingsRaw(),
  popzuSync: getPopzuConfig(),
  popzuCustos: getPopzuCustos(),
  extrasVenda: getExtrasVenda()
});

const CAMPOS_LISTA = ['filaments', 'unifiedOrders', 'prints', 'categories', 'brands', 'accCategories', 'stockAdjustments', 'proximas', 'sales', 'extrasVenda'];
const CAMPOS_OBJETO = ['priceSettings', 'popzuSync', 'popzuCustos', 'migracoes'];

// Confere o arquivo inteiro antes de gravar qualquer coisa (para não importar pela metade)
export const validarBackup = (backup) => {
  if (!backup || typeof backup !== 'object' || ![1, 2, 3, 4].includes(backup.version)) {
    throw new Error('Arquivo de backup inválido.');
  }
  const ehObjeto = (v) => typeof v === 'object' && !Array.isArray(v);
  const ruins = [
    ...CAMPOS_LISTA.filter(c => backup[c] != null && !Array.isArray(backup[c])),
    ...CAMPOS_OBJETO.filter(c => backup[c] != null && !ehObjeto(backup[c])),
  ];
  if (ruins.length) throw new Error(`Backup com dados inválidos em: ${ruins.join(', ')}.`);
  if (!CAMPOS_LISTA.some(c => Array.isArray(backup[c]))) throw new Error('O arquivo não contém dados do FilamentFlow.');
  const semId = ['unifiedOrders', 'prints', 'sales']
    .filter(c => (backup[c] || []).some(item => !item || typeof item !== 'object'));
  if (semId.length) throw new Error(`Backup com registros inválidos em: ${semId.join(', ')}.`);
};

export const importBackup = (backup) => {
  validarBackup(backup);
  const jaMigrado = backupJaMigrado(backup);
  if (backup.filaments) saveToStorage(STORAGE_KEYS.FILAMENTS, backup.filaments);
  if (backup.unifiedOrders) saveToStorage(STORAGE_KEYS.UNIFIED_ORDERS, backup.unifiedOrders);
  if (backup.prints) saveToStorage(STORAGE_KEYS.PRINTS, backup.prints);
  if (backup.categories) saveToStorage(STORAGE_KEYS.CATEGORIES, backup.categories);
  if (backup.brands) saveToStorage(STORAGE_KEYS.BRANDS, backup.brands);
  if (backup.accCategories) saveToStorage(STORAGE_KEYS.ACC_CATEGORIES, backup.accCategories);
  if (backup.stockAdjustments) saveToStorage(STORAGE_KEYS.STOCK_ADJUSTMENTS, backup.stockAdjustments);
  if (backup.proximas) saveToStorage(STORAGE_KEYS.PROXIMAS, backup.proximas);
  if (backup.sales) saveToStorage(STORAGE_KEYS.SALES, backup.sales);
  if (backup.popzuCustos) localStorage.setItem(STORAGE_KEYS.POPZU_CUSTOS, JSON.stringify(backup.popzuCustos));
  if (backup.extrasVenda) saveToStorage(STORAGE_KEYS.EXTRAS_VENDA, backup.extrasVenda);
  if (backup.popzuSync) localStorage.setItem(STORAGE_KEYS.POPZU_SYNC, JSON.stringify(backup.popzuSync));
  if (backup.priceSettings) localStorage.setItem(STORAGE_KEYS.PRICE_SETTINGS, JSON.stringify(backup.priceSettings));
  // Backup de antes da migração: roda de novo sobre os dados importados (senão a mão de obra
  // volta para dentro do custo e o lucro fica menor). Backup já migrado: marca como feita.
  // Backup sem vendas nem custos Popzu: as vendas atuais continuam as mesmas, nada a migrar.
  if (!backup.sales && !backup.popzuCustos) return;
  if (jaMigrado) {
    if (!localStorage.getItem(MIG_CUSTO_SEM_MO)) {
      localStorage.setItem(MIG_CUSTO_SEM_MO, backup.migracoes?.custoSemMaoDeObra || backup.exportedAt);
    }
  } else {
    // Mantém a data original da migração neste navegador: ela é a referência para
    // decidir se os próximos backups antigos já estavam migrados.
    const dataOriginal = localStorage.getItem(MIG_CUSTO_SEM_MO);
    localStorage.removeItem(MIG_CUSTO_SEM_MO);
    executarMigracoes();
    if (dataOriginal) localStorage.setItem(MIG_CUSTO_SEM_MO, dataOriginal);
  }
};

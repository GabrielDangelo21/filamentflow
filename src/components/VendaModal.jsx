import { useState, useEffect, useRef } from 'react';
import MaskedNumberInput from './MaskedNumberInput';
import { saveSale, getMarcasVenda, getIvaDaMarca, getItensVendidos, taxaPaypal, PAYPAL_FIXO, PAYPAL_PCT } from '../services/storage';
import Portal from './Portal';

const fmtEur = (v) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(v || 0);

const hoje = () => new Date().toISOString().split('T')[0];
const arred = (v) => Math.round((Number(v) || 0) * 100) / 100;

const PAGAMENTOS = [
  { id: '',              nome: '—' },
  { id: 'paypal',        nome: 'PayPal' },
  { id: 'transferencia', nome: 'Transferência' },
  { id: 'dinheiro',      nome: 'Dinheiro' },
  { id: 'outro',         nome: 'Outro' },
];

// Marcas que ainda não têm atividade registrada: venda direta, sem IVA
const SEM_IVA = ['nailmetry'];

// IVA de uma marca: o da última venda dela; sem venda, 0 para as de venda direta
const ivaPadrao = (marca) => {
  const iva = getIvaDaMarca(marca);
  if (iva !== null) return iva;
  return SEM_IVA.includes((marca || '').trim().toLowerCase()) ? 0 : null;
};

const itemVazio = () => ({ nome: '', detalhe: '', preco: '' });

// Modal para registrar ou editar uma venda.
// venda: venda existente (edição) ou dados iniciais vindos do Orçamento
export default function VendaModal({ venda, onClose, onSaved }) {
  const editando = Boolean(venda?.id);
  const [marcas] = useState(getMarcasVenda);
  const [sugestoesItens] = useState(getItensVendidos);

  const [form, setForm] = useState(() => {
    // Marca: a da venda ou a que aparece no nome do projeto (ex.: "Nailmetry - Sismy Essence")
    const desc = (venda?.description || '').toLowerCase();
    const marca = venda?.marca ?? (marcas.find(m => desc.includes(m.toLowerCase())) || '');
    const ivaMarca = editando ? null : ivaPadrao(marca);
    return {
      date:          (venda?.date || hoje()).split('T')[0],
      client:        venda?.client || '',
      marca,
      description:   venda?.description || '',
      itens:         (venda?.itens || []).map(i => ({ ...i, preco: i.preco ?? '' })),
      costTotal:     arred(venda?.costTotal),
      finalPrice:    arred(venda?.finalPrice ?? venda?.suggestedPrice),
      vatPct:        ivaMarca ?? venda?.vatPct ?? 21,
      pagamento:     venda?.pagamento || '',
      envioCobrado:  arred(venda?.envioCobrado),
      envioPago:     arred(venda?.envioPago),
      taxaPagamento: arred(venda?.taxaPagamento),
      notes:         venda?.notes || '',
    };
  });
  // Taxa digitada à mão: deixa de ser recalculada
  const [taxaManual, setTaxaManual] = useState(editando && venda?.pagamento === 'paypal');
  const [erro, setErro] = useState('');
  const focarItem = useRef(null); // índice do item novo que recebe o cursor

  // Recalcula a taxa do PayPal quando preço, envio ou pagamento mudam
  const comTaxa = (f) => {
    if (taxaManual) return f;
    if (f.pagamento !== 'paypal') return { ...f, taxaPagamento: f.pagamento ? 0 : f.taxaPagamento };
    return { ...f, taxaPagamento: taxaPaypal((Number(f.finalPrice) || 0) + (Number(f.envioCobrado) || 0)) };
  };
  const set = (k, v) => setForm(f => comTaxa({ ...f, [k]: v }));

  const mudarMarca = (marca) => {
    const iva = ivaPadrao(marca);
    setForm(f => ({ ...f, marca, ...(iva !== null ? { vatPct: iva } : {}) }));
  };

  // Com algum item com preço, o preço do produto passa a ser a soma dos itens
  const comItens = (f, itens) => {
    const soma = arred(itens.reduce((s, i) => s + (Number(i.preco) || 0), 0));
    return comTaxa(soma > 0 ? { ...f, itens, finalPrice: soma } : { ...f, itens });
  };

  const mudarItem = (idx, k, v) => setForm(f => {
    const itens = f.itens.map((it, i) => {
      if (i !== idx) return it;
      const novo = { ...it, [k]: v };
      // Nome de um item já vendido: traz o último preço, se o preço estiver vazio
      if (k === 'nome' && (it.preco === '' || it.preco === null)) {
        const s = sugestoesItens.find(x => x.nome.toLowerCase() === v.trim().toLowerCase());
        if (s) novo.preco = s.preco;
      }
      return novo;
    });
    return comItens(f, itens);
  });
  const addItem = () => {
    focarItem.current = form.itens.length;
    setForm(f => ({ ...f, itens: [...f.itens, itemVazio()] }));
  };

  // Depois de "+ Item", o cursor vai para o nome do item novo
  useEffect(() => {
    if (focarItem.current === null) return;
    document.getElementById(`venda-item-nome-${focarItem.current}`)?.focus();
    focarItem.current = null;
  }, [form.itens.length]);
  const delItem = (idx) => setForm(f => comItens(f, f.itens.filter((_, i) => i !== idx)));

  const somaItens = arred(form.itens.reduce((s, i) => s + (Number(i.preco) || 0), 0));
  const itensComPreco = form.itens.some(i => Number(i.preco) > 0);

  const preco        = Number(form.finalPrice) || 0;
  const semIva       = preco / (1 + (Number(form.vatPct) || 0) / 100);
  const lucroProduto = semIva - (Number(form.costTotal) || 0);
  const envio        = (Number(form.envioCobrado) || 0) - (Number(form.envioPago) || 0);
  const taxa         = Number(form.taxaPagamento) || 0;
  const lucro        = lucroProduto + envio - taxa;
  const temEnvio     = Number(form.envioCobrado) > 0 || Number(form.envioPago) > 0;
  const temImpressoes = (venda?.printIds || []).length > 0;

  const salvar = (e) => {
    e.preventDefault();
    if (!form.description.trim()) { setErro('Informe a descrição da venda.'); return; }
    if (!(preco > 0)) { setErro('Informe o preço do produto.'); return; }
    const itens = form.itens
      .filter(i => i.nome.trim() || i.detalhe.trim() || Number(i.preco) > 0)
      .map(i => ({ nome: i.nome.trim(), detalhe: i.detalhe.trim(), preco: Number(i.preco) || 0 }));
    saveSale({
      ...venda,
      ...form,
      description:   form.description.trim(),
      client:        form.client.trim(),
      marca:         form.marca.trim(),
      itens,
      costTotal:     Number(form.costTotal) || 0,
      finalPrice:    preco,
      vatPct:        Number(form.vatPct) || 0,
      envioCobrado:  Number(form.envioCobrado) || 0,
      envioPago:     Number(form.envioPago) || 0,
      taxaPagamento: taxa,
      printIds:      venda?.printIds || [],
    });
    onSaved();
  };

  const dica = { fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' };
  const linha = { display: 'flex', justifyContent: 'space-between', gap: '1rem' };

  return (
    <Portal>
    <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-content glass-panel" style={{ padding: '2rem', background: '#151B2D', maxWidth: '680px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.3rem' }}>{editando ? 'Editar Venda' : 'Registrar Venda'}</h2>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.4rem', cursor: 'pointer' }}>✕</button>
        </div>

        <form onSubmit={salvar}>
          <div className="grid-3" style={{ gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Data da venda</label>
              <input type="date" className="form-input" value={form.date} onChange={e => set('date', e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Marca</label>
              <input className="form-input" list="venda-marcas" value={form.marca} placeholder="Ex: Nailmetry" onChange={e => mudarMarca(e.target.value)} />
              <datalist id="venda-marcas">
                {marcas.map(m => <option key={m} value={m} />)}
              </datalist>
            </div>
            <div className="form-group">
              <label className="form-label">Cliente (opcional)</label>
              <input className="form-input" value={form.client} placeholder="Ex: Maria" onChange={e => set('client', e.target.value)} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Descrição *</label>
            <input className="form-input" value={form.description} placeholder="Ex: Kit Sismy Essence" onChange={e => set('description', e.target.value)} />
            {temImpressoes && (
              <div style={dica}>
                {Number(venda.quantity) > 1 ? `${venda.quantity} peças, ligada a` : 'Ligada a'} {venda.printIds.length} placa{venda.printIds.length !== 1 ? 's' : ''} da aba Impressões.
              </div>
            )}
          </div>

          {/* Itens vendidos (ex.: o que vai no kit) */}
          <div className="form-group">
            <label className="form-label">O que foi vendido (opcional)</label>
            {form.itens.length > 0 && (
              <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '0.5rem' }}>
                {form.itens.map((it, idx) => (
                  <div key={idx} className="venda-item">
                    <input id={`venda-item-nome-${idx}`} className="form-input" list="venda-itens" value={it.nome} placeholder="Item (ex.: Kit básico)"
                      aria-label={`Item ${idx + 1}`} onChange={e => mudarItem(idx, 'nome', e.target.value)} />
                    <input className="form-input" value={it.detalhe} placeholder="Detalhe (ex.: llama, pino, bola…)"
                      aria-label={`Detalhe do item ${idx + 1}`} onChange={e => mudarItem(idx, 'detalhe', e.target.value)} />
                    <MaskedNumberInput className="form-input" prefix="€" value={it.preco}
                      aria-label={`Preço do item ${idx + 1}`} onChange={v => mudarItem(idx, 'preco', v)} />
                    <button type="button" className="btn btn-secondary" onClick={() => delItem(idx)}
                      aria-label={`Tirar o item ${idx + 1}`} title="Tirar o item" style={{ padding: '0.4rem 0.7rem' }}>✕</button>
                  </div>
                ))}
              </div>
            )}
            <datalist id="venda-itens">
              {sugestoesItens.map(s => <option key={s.nome} value={s.nome} />)}
            </datalist>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={addItem} style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}>+ Item</button>
              {itensComPreco && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Soma dos itens: <strong style={{ color: 'var(--text-main)' }}>{fmtEur(somaItens)}</strong>
                  {Math.abs(somaItens - preco) > 0.004 ? (
                    <button type="button" onClick={() => set('finalPrice', somaItens)}
                      style={{ marginLeft: '0.5rem', background: 'none', border: 'none', color: '#00F0FF', cursor: 'pointer', fontSize: '0.8rem', textDecoration: 'underline', padding: 0 }}>
                      voltar a usar como preço do produto
                    </button>
                  ) : ', é o preço do produto'}
                </span>
              )}
            </div>
          </div>

          <div className="grid-2" style={{ gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Custo (sem mão de obra)</label>
              <MaskedNumberInput className="form-input" prefix="€" value={form.costTotal} onChange={v => set('costTotal', v)} />
              <div style={dica}>
                {temImpressoes ? 'Calculado no Orçamento, sem a mão de obra. Pode ajustar.' : 'Material, falhas, energia, desgaste e embalagem.'}
              </div>
              {(venda?.extras || []).length > 0 && (
                <div style={dica}>
                  Inclui extras de {fmtEur(venda.extrasCost)}:{' '}
                  {venda.extras.map(e => `${e.quantidade.toLocaleString('pt-BR')} ${e.name} (${fmtEur(e.total)})`).join(', ')}
                </div>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">Preço do produto *</label>
              <MaskedNumberInput className="form-input" prefix="€" value={form.finalPrice} onChange={v => set('finalPrice', v)} />
              <div style={dica}>
                Sem o envio{Number(form.vatPct) > 0 ? ', com IVA' : ''}.
                {venda?.suggestedPrice > 0 && <> Sugerido pelo Orçamento: {fmtEur(venda.suggestedPrice)}.</>}
              </div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Envio cobrado do cliente</label>
              <MaskedNumberInput className="form-input" prefix="€" value={form.envioCobrado} onChange={v => set('envioCobrado', v)} />
            </div>
            <div className="form-group">
              <label className="form-label">Envio pago à transportadora</label>
              <MaskedNumberInput className="form-input" prefix="€" value={form.envioPago} onChange={v => set('envioPago', v)} />
            </div>
          </div>

          <div className="grid-3" style={{ gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Pagamento</label>
              <select className="form-select" value={form.pagamento} onChange={e => set('pagamento', e.target.value)}>
                {PAGAMENTOS.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Taxa do pagamento</label>
              <MaskedNumberInput className="form-input" prefix="€" value={form.taxaPagamento}
                onChange={v => { setTaxaManual(true); setForm(f => ({ ...f, taxaPagamento: v })); }} />
              {form.pagamento === 'paypal' && (
                <div style={dica}>
                  {taxaManual ? (
                    <button type="button" onClick={() => { setTaxaManual(false); setForm(f => ({ ...f, taxaPagamento: taxaPaypal((Number(f.finalPrice) || 0) + (Number(f.envioCobrado) || 0)) })); }}
                      style={{ background: 'none', border: 'none', color: '#00F0FF', cursor: 'pointer', fontSize: '0.75rem', textDecoration: 'underline', padding: 0 }}>
                      recalcular ({PAYPAL_FIXO.toLocaleString('pt-BR')} € + {PAYPAL_PCT.toLocaleString('pt-BR')}%)
                    </button>
                  ) : `${PAYPAL_FIXO.toLocaleString('pt-BR')} € + ${PAYPAL_PCT.toLocaleString('pt-BR')}% do produto com o envio`}
                </div>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">IVA (%)</label>
              <input type="number" min="0" step="1" className="form-input" value={form.vatPct} onChange={e => set('vatPct', e.target.value)} />
              {Number(form.vatPct) === 0 && <div style={dica}>Venda direta, sem IVA.</div>}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Observações</label>
            <input className="form-input" value={form.notes} placeholder="Ex: Mondial Relay, ponto de recolha" onChange={e => set('notes', e.target.value)} />
          </div>

          <div style={{ padding: '0.9rem 1rem', borderRadius: '10px', background: lucro >= 0 ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)', border: `1px solid ${lucro >= 0 ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.3)'}`, marginBottom: '1.25rem', fontSize: '0.88rem', display: 'grid', gap: '0.3rem' }}>
            <div style={linha}>
              <span style={{ color: 'var(--text-muted)' }}>Produto{Number(form.vatPct) > 0 ? ' sem IVA' : ''} {fmtEur(semIva)} − custo {fmtEur(form.costTotal)}</span>
              <span>{fmtEur(lucroProduto)}</span>
            </div>
            {temEnvio && (
              <div style={linha}>
                <span style={{ color: 'var(--text-muted)' }}>Envio: cobrado {fmtEur(form.envioCobrado)} − pago {fmtEur(form.envioPago)}</span>
                <span style={{ color: envio < 0 ? '#F87171' : 'inherit' }}>{fmtEur(envio)}</span>
              </div>
            )}
            {taxa > 0 && (
              <div style={linha}>
                <span style={{ color: 'var(--text-muted)' }}>Taxa {form.pagamento === 'paypal' ? 'do PayPal' : 'do pagamento'}</span>
                <span style={{ color: '#F87171' }}>−{fmtEur(taxa)}</span>
              </div>
            )}
            <div style={{ ...linha, fontWeight: 700, color: lucro >= 0 ? '#10B981' : '#F87171', borderTop: (temEnvio || taxa > 0) ? '1px solid rgba(255,255,255,0.08)' : 'none', paddingTop: (temEnvio || taxa > 0) ? '0.3rem' : 0 }}>
              <span>{lucro >= 0 ? 'Lucro' : 'Prejuízo'}{temEnvio ? ` · cliente pagou ${fmtEur(preco + (Number(form.envioCobrado) || 0))}` : ''}</span>
              <span>{fmtEur(Math.abs(lucro))}</span>
            </div>
          </div>

          {erro && <div style={{ color: '#F87171', fontSize: '0.85rem', marginBottom: '1rem' }}>{erro}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn btn-primary">{editando ? 'Salvar Alterações' : 'Registrar Venda'}</button>
          </div>
        </form>
      </div>
    </div>
    </Portal>
  );
}

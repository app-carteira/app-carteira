/* Cálculos da Carteira. Valores sempre em centavos inteiros; datas em texto AAAA-MM-DD. */
(function (raiz) {
const TIPOS = { corrente: 'Conta corrente', poupanca: 'Poupança', dinheiro: 'Dinheiro', cartao: 'Cartão de crédito', investimento: 'Investimento', emprestimo: 'Empréstimo', bem: 'Bem' };
const GRUPOS = [['Contas bancárias', ['corrente', 'poupanca', 'dinheiro']], ['Cartões de crédito', ['cartao']], ['Investimentos', ['investimento']], ['Bens', ['bem']], ['Empréstimos', ['emprestimo']]];
const FREQ = { unica: 'Uma vez', semanal: 'Toda semana', quinzenal: 'A cada 14 dias', mensal: 'Todo mês', bimestral: 'A cada 2 meses', trimestral: 'A cada 3 meses', semestral: 'A cada 6 meses', anual: 'Todo ano' };
const PASSO = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }, DIAS = { semanal: 7, quinzenal: 14 };
const vivos = a => (a || []).filter(x => !x.cancelado);
const p2 = n => String(n).padStart(2, '0');
const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate(); // m de 1 a 12
const somaDias = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const somaMeses = (d, n, dia) => { let [a, m, x] = d.split('-').map(Number); const t = a * 12 + m - 1 + n; a = Math.floor(t / 12); m = t % 12 + 1; return `${a}-${p2(m)}-${p2(Math.min(dia || x, ultimoDia(a, m)))}`; };
const mesMais = (m, n) => somaMeses(m + '-01', n).slice(0, 7);
const difDias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
/* ---------- extrato ---------- */
/* efeito de um lançamento no saldo de uma conta */
const efeito = (l, conta) => l.tipo === 't' ? (l.conta === conta ? -l.valor : 0) + (l.para === conta ? l.valor : 0) : l.conta !== conta ? 0 : l.tipo === 'r' ? l.valor : -l.valor;
const situacao = (l, conta) => (l.tipo === 't' && l.para === conta && l.conta !== conta ? l.st2 : l.st) || '';
const ordena = a => a.sort((x, y) => x.data < y.data ? -1 : x.data > y.data ? 1 : (x.ord || 0) - (y.ord || 0) || (x.id < y.id ? -1 : 1));
function extrato(S, conta) {
  const c = S.contas.find(x => x.id === conta); let s = c?.inicial || 0;
  return ordena(vivos(S.lancamentos).filter(l => l.conta === conta || l.para === conta)).map(l => ({ l, v: efeito(l, conta), st: situacao(l, conta), saldo: s += efeito(l, conta) }));
}
/* saldo de todas as contas até uma data (sem data: tudo) */
function saldos(S, ate) {
  const r = Object.fromEntries(vivos(S.contas).map(c => [c.id, !ate || !c.desde || c.desde <= ate ? c.inicial || 0 : 0]));
  for (const l of vivos(S.lancamentos)) { if (ate && l.data > ate) continue; if (l.conta in r) r[l.conta] += efeito(l, l.conta); if (l.tipo === 't' && l.para in r && l.para !== l.conta) r[l.para] += l.valor; }
  return r;
}
const conciliado = (S, conta) => { const c = S.contas.find(x => x.id === conta); return extrato(S, conta).reduce((s, x) => s + (x.st === 'R' ? x.v : 0), c?.inicial || 0); };
/* ---------- categorias ---------- */
/* partes de um lançamento por categoria: despesa negativa, receita positiva; transferência não conta */
function partes(l) { if (l.tipo === "t" || l.ajuste) return []; const s = l.tipo === 'r' ? 1 : -1; return l.partes?.length ? l.partes.map(p => ({ cat: p.cat || '', v: s * p.valor, memo: p.memo })) : [{ cat: l.cat || '', v: s * l.valor }]; }
const raizDe = (S, id) => { const c = S.categorias.find(x => x.id === id); return c?.pai && S.categorias.some(x => x.id === c.pai) ? c.pai : id || ''; };
const nomeCat = (S, id) => { const c = S.categorias.find(x => x.id === id); if (!c) return ''; const p = c.pai && S.categorias.find(x => x.id === c.pai); return p ? `${p.nome} : ${c.nome}` : c.nome; };
/* tipo de cada parte: o da categoria; sem categoria, o do lançamento. Estorno abate a despesa. */
function movimentos(S, de, ate, contas) {
  const t = new Map(S.categorias.map(c => [c.id, c.tipo])), r = [];
  for (const l of vivos(S.lancamentos)) { if (l.data < de || l.data > ate || contas && !contas.has(l.conta)) continue; for (const p of partes(l)) r.push({ l, cat: t.has(p.cat) ? p.cat : '', v: p.v, tipo: t.get(p.cat) || (p.v > 0 ? 'r' : 'd') }); }
  return r;
}
function porCategoria(S, de, ate, tipo, contas) { // {raiz: {total, subs:{id:valor}}}
  const o = {}; for (const m of movimentos(S, de, ate, contas)) { if (m.tipo !== tipo) continue; const v = tipo === 'r' ? m.v : -m.v, g = o[raizDe(S, m.cat)] ??= { total: 0, subs: {} }; g.total += v; g.subs[m.cat] = (g.subs[m.cat] || 0) + v; } return o;
}
const totais = (S, de, ate, contas) => { let r = 0, d = 0; for (const m of movimentos(S, de, ate, contas)) m.tipo === 'r' ? r += m.v : d -= m.v; return { r, d, saldo: r - d }; };
/* ---------- orçamento ----------
   item: {t:'item', cat, hist:[{de:'AAAA-MM', v, per, meses?, fora?}]}  valor planejado, com período, a partir de um mês
   aj:   {t:'aj', mes, para, v, de?, mesDe?, nome?}                      remanejamento, ou item único quando não tem "de"
   meta: {t:'meta', nome, valor, conta, de, ate}                         meta de economia ligada a uma conta
   Categorias especiais: 'e:div' pagamento de dívidas; 'e:pou' transferências para poupança e investimentos. */
const PERIODO = { semanal: 'Por semana', quinzenal: 'A cada 2 semanas', mensal: 'Por mês', bimestral: 'A cada 2 meses', trimestral: 'Por trimestre', semestral: 'Por semestre', anual: 'Por ano', meses: 'Diferente a cada mês' };
const FATOR = { semanal: 52 / 12, quinzenal: 26 / 12, mensal: 1, bimestral: 1 / 2, trimestral: 1 / 3, semestral: 1 / 6, anual: 1 / 12 };
const ESP = { 'e:div': 'Pagamento de dívidas', 'e:pou': 'Transferências para poupança e investimentos' };
const doTipo = (S, t) => vivos(S.orcamentos).filter(x => x.t === t);
const vigente = (it, mes) => { const h = (it?.hist || []).filter(x => x.de <= mes).sort((a, b) => a.de < b.de ? -1 : 1).at(-1); return h && !h.fora ? h : null; };
const porMes = (h, mes) => !h ? 0 : h.per === 'meses' ? h.meses?.[+mes.slice(5) - 1] || 0 : Math.round(h.v * (FATOR[h.per] || 1));
/* troca o valor a partir de um mês e preserva os anteriores */
const mudaItem = (it, cat, de, n) => ({ t: 'item', cat, hist: [...(it?.hist || []).filter(x => x.de < de), { de, ...n }], criadoEm: it?.criadoEm });
const mesesMeta = m => { const n = (+m.ate.slice(0, 4) - +m.de.slice(0, 4)) * 12 + +m.ate.slice(5) - +m.de.slice(5) + 1; return Math.max(1, n); };
const metaMes = (m, mes) => mes < m.de || mes > m.ate ? 0 : Math.round(m.valor / mesesMeta(m));
function orcMes(S, mes) {
  const o = {}, soma = (c, v) => { if (v) o[c] = (o[c] || 0) + v; };
  for (const it of doTipo(S, 'item')) soma(it.cat, porMes(vigente(it, mes), mes));
  for (const a of doTipo(S, 'aj')) { if (a.mes === mes) soma(a.para, a.v); if (a.de && (a.mesDe || a.mes) === mes) soma(a.de, -a.v); }
  return o;
}
/* transferências que saem do dia a dia: dívidas, reservas e metas */
function especiais(S, de, ate) {
  const ct = new Map(S.contas.map(c => [c.id, c.tipo])), mt = new Set(doTipo(S, 'meta').map(m => m.conta)), r = { 'e:div': 0, 'e:pou': 0, metas: {} };
  const poe = (id, v) => { if (mt.has(id)) r.metas[id] = (r.metas[id] || 0) + v; else if (ct.get(id) === 'emprestimo') { if (v > 0) r['e:div'] += v; } else if (['poupanca', 'investimento', 'bem'].includes(ct.get(id))) r['e:pou'] += v; };
  for (const l of vivos(S.lancamentos)) if (l.tipo === 't' && l.data >= de && l.data <= ate) { poe(l.para, l.valor); poe(l.conta, -l.valor); } return r;
}
const fimDe = m => `${m}-${p2(ultimoDia(+m.slice(0, 4), +m.slice(5)))}`;
function orcamento(S, mes) { // um mês ou uma lista de meses seguidos
  const ms = Array.isArray(mes) ? mes : [mes], de = ms[0] + '-01', ate = fimDe(ms.at(-1)), o = {}; for (const m of ms) for (const [k, v] of Object.entries(orcMes(S, m))) o[k] = (o[k] || 0) + v;
  const r = { tem: doTipo(S, 'item').some(i => ms.some(m => vigente(i, m))) };
  for (const tipo of ['r', 'd']) {
    const real = porCategoria(S, de, ate, tipo), g = {};
    for (const [k, x] of Object.entries(real)) g[k] = { id: k, real: x.total, orc: 0, subs: Object.fromEntries(Object.entries(x.subs).map(([i, v]) => [i, { real: v, orc: 0 }])) };
    for (const [id, v] of Object.entries(o)) { const c = S.categorias.find(x => x.id === id); if (!c || c.tipo !== tipo || !v) continue; const k = raizDe(S, id), y = g[k] ??= { id: k, real: 0, orc: 0, subs: {} }; y.orc += v; (y.subs[id] ??= { real: 0, orc: 0 }).orc += v; }
    r[tipo] = Object.values(g).filter(x => x.orc || x.real).sort((a, b) => nomeCat(S, a.id).localeCompare(nomeCat(S, b.id), 'pt-BR'));
    r['t' + tipo] = r[tipo].reduce((s, x) => ({ orc: s.orc + x.orc, real: s.real + x.real }), { orc: 0, real: 0 });
  }
  const e = especiais(S, de, ate); r.esp = Object.keys(ESP).map(id => ({ id, nome: ESP[id], real: e[id], orc: o[id] || 0 })).filter(x => x.orc || x.real);
  r.metas = doTipo(S, 'meta').map(m => ({ id: m.id, meta: m, nome: 'Meta: ' + m.nome, real: e.metas[m.conta] || 0, orc: ms.reduce((s, x) => s + metaMes(m, x), 0) })).filter(x => x.orc || x.real);
  r.ts = [...r.d, ...r.esp, ...r.metas].reduce((s, x) => ({ orc: s.orc + x.orc, real: s.real + x.real }), { orc: 0, real: 0 }); // despesas + transferências
  return r;
}
/* meses completos com lançamentos antes deste, até 12: a base da média de gastos */
const mesesMedia = (S, mes) => { let p = ''; for (const l of vivos(S.lancamentos)) if (!p || l.data < p) p = l.data; let n = 0; for (let m = mesMais(mes, -1); p && m >= p.slice(0, 7) && n < 12; m = mesMais(m, -1)) n++; return n; };
/* média mensal por categoria nos n meses completos anteriores */
function media(S, mes, n = 3) { const o = {}; for (const m of movimentos(S, mesMais(mes, -n) + '-01', somaDias(mes + '-01', -1))) if (m.cat) o[m.cat] = (o[m.cat] || 0) + (m.tipo === 'r' ? m.v : -m.v); for (const k in o) { o[k] = Math.round(o[k] / n); if (o[k] <= 0) delete o[k]; } return o; }
/* ---------- parcelas ---------- */
function parcelas(total, n, data) { const b = Math.floor(total / n), s = total - b * n; return Array.from({ length: n }, (_, i) => ({ data: somaMeses(data, i), valor: b + (i < s ? 1 : 0), parc: `${i + 1}/${n}` })); }
/* ---------- fatura do cartão ----------
   Compra feita antes do dia do fechamento entra na fatura que fecha; no dia ou depois, na seguinte.
   Pagamentos quitam as faturas da mais antiga para a mais nova. */
function fechaDe(c, d) { const x = `${d.slice(0, 8)}${p2(Math.min(c.fecha, ultimoDia(+d.slice(0, 4), +d.slice(5, 7))))}`; return d < x ? x : somaMeses(d.slice(0, 7) + '-01', 1, c.fecha); }
const venceDe = (c, f) => somaMeses(f.slice(0, 7) + '-01', c.vence > c.fecha ? 0 : 1, c.vence);
function faturas(S, conta, hoje) {
  const c = S.contas.find(x => x.id === conta); if (!c?.fecha || !c?.vence) return [];
  const m = new Map(); let pago = 0; const poe = (d, v, l) => { const f = fechaDe(c, d); if (!m.has(f)) m.set(f, { fecha: f, vence: venceDe(c, f), total: 0, itens: [] }); const x = m.get(f); x.total += v; if (l) x.itens.push(l); };
  if (c.inicial) { if (c.inicial < 0) poe(c.desde || hoje, -c.inicial); else pago += c.inicial; }
  for (const l of ordena(vivos(S.lancamentos).filter(l => l.conta === conta || l.para === conta))) { const v = efeito(l, conta); if (l.tipo === 't' && l.para === conta) { if (l.data <= hoje) pago += v; } else poe(l.data, -v, l); }
  const r = [...m.values()].sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  for (const f of r) { const q = Math.max(0, Math.min(f.total, pago)); if (f.total < 0) pago -= f.total; else pago -= q; f.pago = q; f.aberto = Math.max(0, f.total) - q; f.situacao = f.fecha > hoje ? 'aberta' : f.aberto <= 0 ? 'paga' : f.vence < hoje ? 'vencida' : 'fechada'; }
  return r;
}
/* ---------- agendados ---------- */
function proxima(a, d = a.prox) { if (a.freq === 'unica') return null; const n = DIAS[a.freq] ? somaDias(d, DIAS[a.freq]) : somaMeses(d, PASSO[a.freq] || 1, a.dia || +d.slice(8)); return a.fim && n > a.fim ? null : n; }
function ocorrencias(a, ate) { const r = []; for (let d = a.prox; d && d <= ate && r.length < 800; d = proxima(a, d)) r.push(d); return r; }
const idLanc = a => `ag_${a.id}_${a.prox}`; // o mesmo vencimento lançado em dois aparelhos vira um registro só
/* previsão das contas do dia a dia: saldo de hoje + lançamentos futuros + agendados + faturas em aberto */
function previsao(S, hoje, dias, ids) {
  const cs = vivos(S.contas).filter(c => !c.fechada && (ids ? ids.has(c.id) : ['corrente', 'dinheiro'].includes(c.tipo))), set = new Set(cs.map(c => c.id)), fim = somaDias(hoje, dias), s0 = saldos(S, hoje), ev = [];
  const dentro = x => x.tipo === 't' ? (set.has(x.conta) ? -x.valor : 0) + (set.has(x.para) ? x.valor : 0) : set.has(x.conta) ? (x.tipo === 'r' ? x.valor : -x.valor) : 0;
  const cartoes = vivos(S.contas).filter(c => c.tipo === 'cartao' && !c.fechada && c.fecha && c.vence), autoPg = new Set();
  for (const l of vivos(S.lancamentos)) if (l.data > hoje && l.data <= fim) { const v = dentro(l); if (v) ev.push({ data: l.data, v, nome: l.fav || nomeCat(S, l.cat) || 'Transferência', de: 'lancamento', id: l.id }); }
  for (const a of vivos(S.agendados)) { if (a.tipo === 't' && cartoes.some(c => c.id === a.para)) autoPg.add(a.para); for (const d of ocorrencias(a, fim)) { const v = dentro(a); if (v) ev.push({ data: d < hoje ? hoje : d, v, nome: a.fav || nomeCat(S, a.cat) || 'Transferência', de: 'agendado', id: a.id, atraso: d < hoje }); } }
  /* gastos agendados no cartão entram na fatura do vencimento deles */
  for (const c of cartoes) {
    if (autoPg.has(c.id)) continue; const T = { ...S, lancamentos: [...S.lancamentos, ...vivos(S.agendados).filter(a => a.conta === c.id && a.tipo !== 't').flatMap(a => ocorrencias(a, fim).map(d => ({ id: 'x' + a.id + d, tipo: a.tipo, conta: a.conta, valor: a.valor, data: d }))) ] };
    const jaVai = vivos(S.lancamentos).filter(l => l.tipo === 't' && l.para === c.id && l.data > hoje && l.data <= fim).reduce((s, l) => s + l.valor, 0); let desc = jaVai;
    for (const f of faturas(T, c.id, hoje)) { if (f.aberto <= 0) continue; const u = Math.min(desc, f.aberto); desc -= u; if (f.vence <= fim && f.aberto - u > 0) ev.push({ data: f.vence < hoje ? hoje : f.vence, v: -(f.aberto - u), nome: 'Fatura ' + c.nome, de: 'fatura', id: c.id, atraso: f.vence < hoje }); }
  }
  ev.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : b.v - a.v);
  let s = cs.reduce((t, c) => t + (s0[c.id] || 0), 0); const ini = s, pts = []; let i = 0, menor = { data: hoje, s };
  for (let d = hoje; d <= fim; d = somaDias(d, 1)) { while (i < ev.length && ev[i].data === d) { s += ev[i].v; ev[i++].saldo = s; } pts.push({ d, s }); if (s < menor.s) menor = { data: d, s }; }
  return { ini, fim: s, pts, ev, menor };
}
function patrimonio(S, ate) { const s = saldos(S, ate); let tem = 0, deve = 0; for (const c of vivos(S.contas)) { const v = s[c.id] || 0; v >= 0 ? tem += v : deve -= v; } return { tem, deve, total: tem - deve }; }
/* favorecidos: última categoria e valor usados, como o preenchimento automático do Money */
function favorecidos(S) { const m = new Map(); for (const l of ordena(vivos(S.lancamentos).filter(l => l.fav))) { const k = chave(l.fav), a = m.get(k) || { nome: l.fav, n: 0, total: 0 }; a.nome = l.fav; a.n++; a.ult = l; if (l.cat) a.cat = l.cat; a.total += l.tipo === 'r' ? l.valor : l.tipo === 'd' ? -l.valor : 0; m.set(k, a); } return m; }
const chave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/* ---------- valores digitados: aceita 1.234,56 e contas como 45,90+12*2 ---------- */
function numero(x) { if (x.includes(',')) { if (x.lastIndexOf('.') > x.lastIndexOf(',')) x = x.replace(/,/g, ''); else x = x.replace(/\./g, '').replace(',', '.'); } else if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, ''); return /^\d*\.?\d*$/.test(x) && x !== '.' && x !== '' ? +x : NaN; }
function centavos(t) {
  if (typeof t === 'number') return Math.round(t * 100); t = String(t ?? '').replace(/[R$\s\u00a0=]/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/'); if (!t) return 0;
  if (!/^[+-]?[\d.,]+([+\-*\/][\d.,]+)*$/.test(t)) return NaN; let s = 0;
  for (const [, g, c] of t.matchAll(/([+-]?)([\d.,*\/]+)/g)) { let v = null; for (const [, op, n] of c.matchAll(/([*\/]?)([\d.,]+)/g)) { const x = numero(n); v = v === null ? x : op === '*' ? v * x : v / x; } s += (g === '-' ? -1 : 1) * v; }
  return Number.isFinite(s) ? Math.sign(s) * Math.round(Math.abs(s) * 100 + 1e-6) : NaN;
}
/* ---------- importação ---------- */
const semAsp = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).trim();
function lerOFX(t) {
  const c = (b, k) => { const m = b.match(new RegExp(`<${k}>([^<\\r\\n]*)`, 'i')); return m ? semAsp(m[1]) : ''; }, r = [];
  for (const b of t.split(/<STMTTRN>/i).slice(1)) { const x = b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0], d = c(x, 'DTPOSTED'), v = centavos(c(x, 'TRNAMT')); if (d.length < 8 || !v || Number.isNaN(v)) continue; const n = c(x, 'NAME'), m = c(x, 'MEMO'); r.push({ data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, v, fav: n || m, memo: n && m !== n ? m : '', num: c(x, 'CHECKNUM'), fit: c(x, 'FITID') }); }
  const s = t.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i); // alguns bancos repetem o FITID; nesse caso ele não identifica nada
  const q = {}; for (const x of r) q[x.fit] = (q[x.fit] || 0) + 1; for (const x of r) if (!x.fit || q[x.fit] > 1) x.fit = `${x.fit}|${x.data}|${x.v}|${x.memo || x.fav}`;
  return { itens: r, saldo: s && c(s[1], 'BALAMT') ? centavos(c(s[1], 'BALAMT')) : null };
}
/* QIF exportado pelo Money ou Quicken; o dia vem antes do mês, a não ser que alguma data prove o contrário */
function lerQIF(t) {
  const regs = [], linhas = t.replace(/\r/g, '').split('\n'); let a = {}, ok = false, conta = ''; const ds = [];
  for (const l of linhas) {
    const k = l[0], v = l.slice(1).trim();
    if (k === '!') { ok = /^type:\s*(bank|cash|ccard|oth ?[al]|banco|caixa)/i.test(v); a = {}; continue; } if (!ok) continue;
    if (k === '^') { if (a.D && a.T !== undefined) regs.push(a); a = {}; continue; }
    if (k === 'S') (a.sp ??= []).push({ cat: v }); else if (k === 'E' && a.sp) a.sp.at(-1).memo = v; else if (k === '$' && a.sp) a.sp.at(-1).v = v; else if (k === 'U') a.T ??= v; else if (k) a[k] = v; if (k === 'D') ds.push(v);
  }
  const cent = (s, eua) => { const x = String(s || '').trim(); return eua ? Math.round(+x.replace(/,/g, '') * 100) : centavos(x); };
  const eua = regs.some(x => /\.\d{2}$/.test(x.T)) && !regs.some(x => /,\d{2}$/.test(x.T)), pt = d => d.replace(/\s/g, '').split(/[\/'.-]/).map(Number), mdy = ds.some(d => pt(d)[1] > 12) && !ds.some(d => pt(d)[0] > 12);
  const data = d => { let [x, y, z] = pt(d); if (mdy) [x, y] = [y, x]; if (z < 100) z += d.includes("'") || z < 70 ? 2000 : 1900; return `${z}-${p2(y)}-${p2(x)}`; }, out = [];
  for (const x of regs) {
    const v = cent(x.T, eua), d = data(x.D); if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) || Number.isNaN(v)) continue; const o = { data: d, v, fav: x.P || '', memo: x.M || '', num: x.N || '', st: x.C ? (/[xXrR]/.test(x.C) ? 'R' : 'C') : '' };
    if (x.L) { const tr = x.L.match(/^\[(.+)\]/); if (tr) o.trans = tr[1]; else o.catNome = x.L.split('/')[0]; } if (/saldo (de abertura|inicial)|opening balance/i.test(o.fav)) o.abertura = true;
    if (x.sp?.length > 1) { const ps = x.sp.map(s => ({ catNome: /^\[/.test(s.cat) ? '' : s.cat.split('/')[0], v: cent(s.v, eua), memo: [/^\[/.test(s.cat) ? s.cat : '', s.memo].filter(Boolean).join(' ') })); if (ps.reduce((q, p) => q + p.v, 0) === v) o.sp = ps; }
    out.push(o);
  }
  return { itens: out, saldo: null };
}
function lerCSV(t) {
  t = t.replace(/^\ufeff/, ''); const cab = t.split(/\r?\n/).find(l => l.trim()) || '', sep = [';', '\t', ','].sort((a, b) => cab.split(b).length - cab.split(a).length)[0], ls = []; let l = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === sep) { l.push(c); c = ''; } else if (x === '\n') { l.push(c); ls.push(l); l = []; c = ''; } else if (x !== '\r') c += x; } if (c || l.length) { l.push(c); ls.push(l); }
  const h = ls.findIndex(l => l.some(x => /^(data|date|dt)/.test(chave(x))) && l.some(x => /valor|amount|debito|credito|r\$/.test(chave(x)))); if (h < 0) throw Error('Não achei as colunas de data e valor neste CSV.');
  const n = ls[h].map(chave), ac = re => n.findIndex(x => re.test(x)), iD = ac(/^(data|date|dt)/), iV = ac(/^(valor|amount|r\$|quantia)/), iF = ac(/descri|histor|title|lancamento|estabelec|favorec|identif|detalhe|memo/), iDe = ac(/debito|saida/), iCr = ac(/credito|entrada/), iId = ac(/^(id|identificador)$/), r = [];
  for (const l of ls.slice(h + 1)) { let d = (l[iD] || '').trim(), m; if (m = d.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/)) d = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${p2(m[2])}-${p2(m[1])}`; else if (m = d.match(/^\d{4}-\d{2}-\d{2}/)) d = m[0]; else continue; const v = iV >= 0 ? centavos(l[iV]) : Math.abs(centavos(l[iCr]) || 0) - Math.abs(centavos(l[iDe]) || 0); if (!v || Number.isNaN(v)) continue; const f = (l[iF] || '').trim(); r.push({ data: d, v, fav: f, memo: '', fit: iId >= 0 && l[iId] ? l[iId].trim() : '' }); }
  const vis = {}; for (const x of r) if (!x.fit) { const k = `${x.data}|${x.v}|${x.fav}`; vis[k] = (vis[k] || 0) + 1; x.fit = `csv|${k}|${vis[k]}`; } return { itens: r, saldo: null };
}
const ler = (nome, t) => /<OFX>|<STMTTRN>/i.test(t) ? lerOFX(t) : /^\s*!(type|account|option|clear)/im.test(t) ? lerQIF(t) : lerCSV(t);
/* compara com o que já existe: 'dup' = importado antes; 'casa' = digitado à mão, só confirma; 'novo' */
function confronta(S, conta, itens) {
  const ja = vivos(S.lancamentos).filter(l => l.conta === conta || l.para === conta), fit = l => l.tipo === 't' && l.para === conta && l.conta !== conta ? l.fit2 : l.fit, fits = new Set(ja.map(fit).filter(Boolean)), usados = new Set(), favs = favorecidos(S), nCat = new Map(S.categorias.filter(c => !c.cancelado).map(c => [chave(nomeCat(S, c.id).replace(' : ', ':')), c.id]));
  return itens.map(x => {
    const r = { ...x }; if (x.fit && fits.has(x.fit)) return { ...r, sit: 'dup' };
    const a = ja.filter(l => !fit(l) && !usados.has(l.id) && efeito(l, conta) === x.v && Math.abs(difDias(l.data, x.data)) <= (x.fit ? 4 : 0) && (x.fit || l.tipo === 't' || chave(l.fav) === chave(x.fav))).sort((p, q) => Math.abs(difDias(p.data, x.data)) - Math.abs(difDias(q.data, x.data)))[0];
    if (a) { usados.add(a.id); return { ...r, sit: x.fit ? 'casa' : 'dup', com: a.id }; }
    r.cat = (x.catNome && nCat.get(chave(x.catNome))) || favs.get(chave(x.fav))?.cat || ''; r.sit = 'novo'; return r;
  });
}
const Core = { PERIODO, ESP, doTipo, vigente, porMes, mudaItem, metaMes, mesesMeta, orcMes, especiais, mesesMedia, TIPOS, GRUPOS, FREQ, vivos, somaDias, somaMeses, mesMais, difDias, ultimoDia, efeito, situacao, extrato, saldos, conciliado, partes, raizDe, nomeCat, movimentos, porCategoria, totais, orcamento, media, parcelas, fechaDe, venceDe, faturas, proxima, ocorrencias, idLanc, previsao, patrimonio, favorecidos, chave, centavos, ler, confronta };
if (typeof module !== 'undefined') module.exports = Core; else raiz.Core = Core;
})(typeof self !== 'undefined' ? self : this);

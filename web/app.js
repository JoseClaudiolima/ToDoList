/* Painel — versão JavaScript.
   Carrega tudo do Supabase uma vez, guarda na memória e desenha na hora.
   Cada mudança aparece na tela no mesmo instante; a gravação no banco vai
   numa fila, por trás. Se uma gravação falhar, aparece um aviso.          */
'use strict';
(function () {

// ------------------------------------------------------------------ textos e datas
const DIAS = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
const DIAS_CURTOS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const TIPOS = {
  ativos: { rotulo: 'Ativos agora', icone: 'bolt', cor: '#F59E0B' },
  rotina: { rotulo: 'Rotina semanal', icone: 'autorenew', cor: '#14B8A6' },
  analise: { rotulo: 'Análise (decidir)', icone: 'balance', cor: '#8B5CF6' },
  normal: { rotulo: 'Objetivo / lista', icone: 'flag', cor: '#3B82F6' },
  agenda: { rotulo: 'Agenda (datas)', icone: 'event', cor: '#F43F5E' },
  ideias: { rotulo: 'Ideias (estacionado)', icone: 'lightbulb', cor: '#EAB308' },
  projetos: { rotulo: 'Projetos', icone: 'folder_open', cor: '#0EA5E9' },
};
const MAX_NIVEL = 3; // nos Projetos: atividade + até 3 níveis de subtópico
const CORES_NORMAIS = ['#3B82F6', '#10B981', '#EC4899', '#0EA5E9', '#F97316', '#6366F1'];
const NOME_PADRAO = 'Joseph';
const FOCO = 'foco_ids';
const REVISAO = 'foco_semana';

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const difDias = (a, b) => Math.round((a - b) / 86400000);
const diaSemana = (d) => (d.getDay() + 6) % 7; // segunda = 0
const segundaDaSemana = (d) => somaDias(d, -diaSemana(d));
const proximaSegunda = (d) => somaDias(d, 7 - diaSemana(d));
function paraData(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
}
function agora() {
  const d = new Date();
  return `${iso(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
/** Data "só com o mês", guardada como 'AAAA-MM' na mesma coluna data. */
function paraMes(s) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return new Date(+m[1], +m[2] - 1, 1);
}
const isoMes = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
/** Semestre ('AAAA-S1' / 'AAAA-S2') ou ano inteiro ('AAAA'), na mesma coluna data. Devolve { tipo, ano, n, ini, fim } ou null. */
function paraPeriodo(s) {
  const v = String(s || '');
  let m = /^(\d{4})-S([12])$/.exec(v);
  if (m) { const a = +m[1], n = +m[2]; return { tipo: 'semestre', ano: a, n, ini: new Date(a, n === 1 ? 0 : 6, 1), fim: new Date(a, n === 1 ? 6 : 12, 1) }; }
  m = /^(\d{4})$/.exec(v);
  if (m) { const a = +m[1]; return { tipo: 'ano', ano: a, n: 0, ini: new Date(a, 0, 1), fim: new Date(a + 1, 0, 1) }; }
  return null;
}
const rotuloPeriodo = (p) => (p.tipo === 'ano' ? String(p.ano) : `${p.n}º sem/${p.ano}`);
const nomePeriodo = (p) => (p.tipo === 'ano' ? `Ano de ${p.ano}` : `${p.n}º semestre de ${p.ano}`);
function relativoPeriodo(p, h) {
  if (h >= p.fim) return 'atrasado';
  if (h >= p.ini) return p.tipo === 'ano' ? 'este ano' : 'este semestre';
  const n = difMeses(p.ini, h);
  return n <= 1 ? (p.tipo === 'ano' ? 'ano que vem' : 'próximo semestre') : `em ${n} meses`;
}
const classePeriodo = (p, h, feito) => (feito ? 'p-neutral' : h >= p.fim ? 'p-danger' : h >= p.ini ? 'p-warn' : 'p-neutral');
/** Chave para ordenar datas: o ano vem antes de Janeiro, o 1º semestre também, e o 2º semestre antes de Julho. */
function chaveData(s) {
  const p = paraPeriodo(s);
  if (!p) return s || '9999';
  return p.tipo === 'ano' ? `${p.ano}-00-0` : p.n === 1 ? `${p.ano}-00-1` : `${p.ano}-06-9`;
}
const mesCurto = (d) => `${MESES_CURTOS[d.getMonth()]}/${d.getFullYear()}`;
const difMeses = (a, b) => (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth();
function relativoMes(d, h) {
  const n = difMeses(d, h);
  if (n === 0) return 'este mês';
  if (n === 1) return 'mês que vem';
  if (n === -1) return 'atrasado 1 mês';
  if (n < 0) return `atrasado ${-n} meses`;
  return `em ${n} meses`;
}
function classeMes(d, h, feito) {
  if (feito) return 'p-neutral';
  const n = difMeses(d, h);
  return n < 0 ? 'p-danger' : n === 0 ? 'p-warn' : n === 1 ? 'p-accent' : 'p-neutral';
}
/** Mês do item (tenha ele um dia ou só o mês), ou null. */
function mesDoItem(it) {
  const d = paraData(it.data);
  if (d) return new Date(d.getFullYear(), d.getMonth(), 1);
  return paraMes(it.data);
}
const dataCurta = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${DIAS_CURTOS[diaSemana(d)]}`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
function relativo(d, h) {
  const n = difDias(d, h);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'atrasado 1 dia';
  if (n < 0) return `atrasado ${-n} dias`;
  if (n < 14) return `em ${n} dias`;
  if (n < 60) return `em ${Math.round(n / 7)} semanas`;
  return `em ${Math.round(n / 30)} meses`;
}
function classeData(d, h, feito) {
  if (feito) return 'p-neutral';
  const n = difDias(d, h);
  if (n < 0) return 'p-danger';
  if (n === 0) return 'p-warn';
  if (n <= 7) return 'p-accent';
  return 'p-neutral';
}
function saudacao() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}
const rotuloCurto = (nome) => String(nome || '').replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/^Objetivo\s+/i, 'Obj. ');

const DIAS_FALADOS = { segunda: 0, terca: 1, quarta: 2, quinta: 3, sexta: 4, sabado: 5, domingo: 6 };
const MESES_FALADOS = { janeiro: 0, jan: 0, fevereiro: 1, fev: 1, marco: 2, mar: 2, abril: 3, abr: 3, maio: 4, mai: 4, junho: 5, jun: 5,
  julho: 6, jul: 6, agosto: 7, ago: 7, setembro: 8, set: 8, outubro: 9, out: 9, novembro: 10, nov: 10, dezembro: 11, dez: 11 };
// "mar", "dez", "set", "out" e "Marco" (sem ç) também são palavras comuns: sozinhas no fim não viram mês, só com o ano ("mar/2027")
const MES_SO_COM_ANO = new Set(['mar', 'dez', 'set', 'out', 'marco']);
function mesSemAno(mes, h) { return new Date(mes < h.getMonth() ? h.getFullYear() + 1 : h.getFullYear(), mes, 1); }
/** Tira uma data do fim do texto: "hoje", "amanhã", "sexta", "15/01", "15/01/2027";
 *  ou só o mês: "janeiro", "fev", "03/2027", "jan/2027". Devolve [texto, dia, mês 'AAAA-MM']. */
function extrairData(texto, h) {
  const t = String(texto || '').trim();
  let m = /\s+(\d{1,2})\/(\d{2})(?:\/(\d{2}|\d{4}))?$/.exec(t);
  if (m) {
    const dia = +m[1], mes = +m[2], ano = m[3];
    const a = ano ? (ano.length === 2 ? 2000 + +ano : +ano) : h.getFullYear();
    let d = new Date(a, mes - 1, dia);
    if (d.getMonth() !== mes - 1 || d.getDate() !== dia) return [t, null, null];
    if (!ano && d < h) d = new Date(a + 1, mes - 1, dia);
    return [t.slice(0, m.index).replace(/^[\s,-]+|[\s,-]+$/g, ''), d, null];
  }
  const base = semAcento(t);
  m = /\s+(hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?$/.exec(base);
  if (m) {
    const w = m[1];
    let d;
    if (w === 'hoje') d = h;
    else if (w === 'amanha') d = somaDias(h, 1);
    else d = somaDias(h, ((DIAS_FALADOS[w] - diaSemana(h) + 7) % 7) || 7);
    return [t.slice(0, m.index).replace(/^[\s,-]+|[\s,-]+$/g, ''), d, null];
  }
  const limpa = (i) => t.slice(0, i).replace(/\s+(em|para|ate|até)$/i, '').replace(/^[\s,-]+|[\s,-]+$/g, '');
  m = /\s+(\d{1,2})\/(\d{4})$/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) return [limpa(m.index), null, isoMes(new Date(+m[2], +m[1] - 1, 1))];
  const NOMES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez';
  // "15 de janeiro", "dia 10 de março de 2027": dia completo
  m = new RegExp(`\\s+(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${NOMES})(?:\\s+de\\s+(\\d{4}))?$`).exec(base);
  if (m) {
    const dia = +m[1], mes = MESES_FALADOS[m[2]];
    let d = new Date(m[3] ? +m[3] : h.getFullYear(), mes, dia);
    if (d.getMonth() !== mes || d.getDate() !== dia) return [t, null, null];
    if (!m[3] && d < h) d = new Date(h.getFullYear() + 1, mes, dia);
    return [limpa(m.index), d, null];
  }
  // só o mês: "janeiro", "fev", "jan/27", "janeiro de 2027", "março 2027"
  m = new RegExp(`\\s+(${NOMES})(?:\\s*\\/\\s*(\\d{2}|\\d{4})|\\s+(?:de\\s+)?(\\d{4}))?$`).exec(base);
  if (m) {
    const ano = m[2] || m[3];
    const comCedilha = m[1] === 'marco' && /ç/i.test(t.slice(m.index));
    if (ano || comCedilha || !MES_SO_COM_ANO.has(m[1])) {
      const mes = MESES_FALADOS[m[1]];
      const d = ano ? new Date(ano.length === 2 ? 2000 + +ano : +ano, mes, 1) : mesSemAno(mes, h);
      return [limpa(m.index), null, isoMes(d)];
    }
  }
  return [t, null, null];
}

// ------------------------------------------------------------------ etiquetas
// Várias etiquetas por item, na mesma coluna itens.etiqueta, separadas por vírgula ("EDP, UNIP").
// As cores escolhidas ficam no meta 'etiquetas_cores'.
// 12 paletas prontas, que combinam com o Bege quente: cor de base (bolinha), e fundo + letra no claro e no escuro.
const ETQ_PALETAS = [
  { id: 'vinho', nome: 'Vinho', c: '#9B2C2C', claro: ['#F6DCDA', '#7A1C1C'], escuro: ['#431D1D', '#F3AAA6'] },
  { id: 'vermelho', nome: 'Vermelho', c: '#DC2626', claro: ['#FFD9D6', '#B4141A'], escuro: ['#551414', '#FF9A94'] },
  { id: 'laranja', nome: 'Laranja', c: '#EA580C', claro: ['#FFE0C7', '#A63A06'], escuro: ['#5A2508', '#FFB37A'] },
  { id: 'amarelo', nome: 'Amarelo-sol', c: '#CA8A04', claro: ['#FFF0A8', '#7A5A00'], escuro: ['#4D3D05', '#FFDD55'] },
  { id: 'oliva', nome: 'Oliva', c: '#65731F', claro: ['#ECEFCF', '#47530F'], escuro: ['#333A1E', '#CBD68C'] },
  { id: 'salvia', nome: 'Sálvia', c: '#3F7D57', claro: ['#DDEEDF', '#2B5C3F'], escuro: ['#1F3A2A', '#9FD3B0'] },
  { id: 'turquesa', nome: 'Turquesa', c: '#0891B2', claro: ['#C8F1F8', '#0B6477'], escuro: ['#0B3A46', '#6FE0F5'] },
  { id: 'azul', nome: 'Azul', c: '#2563A8', claro: ['#DCE8F7', '#1C4A80'], escuro: ['#1B2C44', '#9CC2EE'] },
  { id: 'indigo', nome: 'Índigo', c: '#5B4FC4', claro: ['#E6E3F8', '#40359A'], escuro: ['#2A2647', '#BDB4F2'] },
  { id: 'ameixa', nome: 'Ameixa', c: '#8E4A8C', claro: ['#F1E1EF', '#6C366A'], escuro: ['#3A2339', '#E0B2DD'] },
  { id: 'magenta', nome: 'Magenta', c: '#C026D3', claro: ['#F9D5FB', '#8E1C9C'], escuro: ['#4A1652', '#F2A3FA'] },
  { id: 'grafite', nome: 'Grafite', c: '#57534E', claro: ['#DCD6CF', '#38342F'], escuro: ['#3D3935', '#E0DAD2'] },
];
// cores da versão anterior: continuam sorteando do mesmo jeito e viram a paleta mais parecida
const ETQ_CORES = ['#0EA5E9', '#8B5CF6', '#F97316', '#10B981', '#EC4899', '#EAB308', '#6366F1', '#14B8A6', '#EF4444', '#64748B'];
const ETQ_ANTIGAS = {
  // as 10 cores da primeira versão
  '#0ea5e9': 'azul', '#8b5cf6': 'ameixa', '#f97316': 'laranja', '#10b981': 'salvia', '#ec4899': 'magenta', '#eab308': 'amarelo', '#6366f1': 'indigo', '#14b8a6': 'turquesa', '#ef4444': 'vermelho', '#64748b': 'grafite',
  // paletas que saíram: viram a vizinha mais parecida
  '#c2410c': 'laranja', '#b45309': 'laranja', '#2f6f66': 'turquesa', '#4a6a8a': 'azul', '#5b6b7a': 'azul', '#b5476a': 'magenta',
};
function paletaDaCor(c) {
  const k = String(c || '').toLowerCase();
  const id = ETQ_ANTIGAS[k];
  return ETQ_PALETAS.find((p) => (id ? p.id === id : p.c.toLowerCase() === k)) || null;
}
/** Variáveis de cor de uma etiqueta (base, e fundo/letra no claro e no escuro), para pôr no style. */
function estiloEtq(nome, cor) {
  const c = cor || corEtq(nome);
  const p = paletaDaCor(c);
  return p ? `--c:${p.c};--eb:${p.claro[0]};--ef:${p.claro[1]};--ebe:${p.escuro[0]};--efe:${p.escuro[1]}` : `--c:${c}`;
}
const ETQ_META = 'etiquetas_cores';
const chaveEtq = (n) => semAcento(String(n || '').trim()).replace(/\s+/g, ' ');
function coresEtq() { try { return JSON.parse((S.meta || {})[ETQ_META] || '{}') || {}; } catch (e) { return {}; } }
function corEtq(nome) {
  const k = chaveEtq(nome);
  let c = coresEtq()[k];
  if (!c) {
    let hsh = 0;
    for (const ch of k) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
    c = ETQ_CORES[hsh % ETQ_CORES.length];
  }
  const p = paletaDaCor(c);
  return p ? p.c : c;
}
/** As etiquetas de um item (ou de um texto "EDP, UNIP"), sem repetir. */
function etqsDe(x) {
  const v = x && typeof x === 'object' ? x.etiqueta : x;
  const out = [];
  for (const t of String(v || '').split(',')) { const n = t.trim(); if (n && !out.some((o) => chaveEtq(o) === chaveEtq(n))) out.push(n); }
  return out;
}
const juntarEtqs = (lista) => { const l = etqsDe((lista || []).filter(Boolean).join(',')); return l.length ? l.join(', ') : null; };
const temEtq = (it, nome) => etqsDe(it).some((e) => chaveEtq(e) === chaveEtq(nome));
/** Etiquetas em uso, com quantos itens têm cada uma (nome como foi escrito da primeira vez). */
function todasEtiquetas() {
  const m = new Map();
  for (const i of S.itens) {
    for (const nome of etqsDe(i)) {
      const k = chaveEtq(nome);
      if (!m.has(k)) m.set(k, { nome, n: 0 });
      m.get(k).n++;
    }
  }
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
/** Limpa o que foi digitado: tira o #, troca _ por espaço e usa a grafia que já existe. */
function nomeEtq(v) {
  let t = String(v || '').trim().replace(/^#+/, '').replace(/[_,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const ja = todasEtiquetas().find((e) => chaveEtq(e.nome) === chaveEtq(t));
  if (ja) return ja.nome;
  return t[0].toUpperCase() + t.slice(1);
}
/** Tira os "#Etiqueta" do texto (em qualquer lugar). Devolve [texto, etiquetas] ("EDP, UNIP" ou null). */
function extrairEtiqueta(texto) {
  let resto = String(texto || '');
  const achadas = [];
  for (;;) {
    const m = /(^|\s)#([\p{L}_][\p{L}\p{N}_-]*)/u.exec(resto);
    if (!m) break;
    achadas.push(nomeEtq(m[2]));
    resto = resto.slice(0, m.index) + ' ' + resto.slice(m.index + m[0].length);
  }
  if (!achadas.length) return [String(texto || ''), null];
  resto = resto.replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').replace(/^[\s,.;:]+/, '').trim();
  return [resto, juntarEtqs(achadas)];
}
const pilulaEtq = (nome) => `<span class="pill p-etq" style="${estiloEtq(nome)}">${esc(nome)}</span>`;

// ------------------------------------------------------------------ estado
const S = {
  secoes: [], itens: [], meta: {}, foco: [],
  pagina: 'visao', busca: '', ocultar: false, tema: 'claro', gmapa: {}, blocos: new Set(['dia', 'semana']),
  pronto: false, carregadoEm: 0, abertos: new Set(),
};
let sb = null;
let DEMO_ATIVO = false;
let destaque = 0;       // item recém-criado: pisca uma vez na lista
let acabouDeMarcar = 0; // item recém-marcado: anima o check
const recemMarcados = new Set(); // ficam no lugar um instante antes de ir para "concluídos"
let proxK = 1;
const porK = new Map();

const lerLocal = (k, padrao) => { try { const v = localStorage.getItem(k); return v == null ? padrao : v; } catch (e) { return padrao; } };
const gravarLocal = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
// cards fechados (Início e grupos das seções): lembra neste aparelho
const fechados = new Set((() => { try { return JSON.parse(lerLocal('painel_fechados', '[]')); } catch (e) { return []; } })());
const classeDobra = (chave) => (chave && fechados.has(chave) ? ' dobrado' : '');
const botaoDobra = (chave, titulo) => `<button class="ib dobra-b" data-act="dobrar" data-dobra="${esc(chave)}" aria-expanded="${fechados.has(chave) ? 'false' : 'true'}" title="${fechados.has(chave) ? 'Abrir' : 'Fechar'}: ${esc(titulo)}">${mi('expand_more')}</button>`;

function novoK(it) { it._k = proxK++; porK.set(it._k, it); return it; }
const secao = (id) => S.secoes.find((s) => s.id === id);
const filhosDe = (it) => S.itens.filter((f) => f.paiK === it._k);
/** Todos os que estão dentro de um item, em qualquer nível. */
function descendentes(it) { const out = []; const ir = (x) => { for (const f of filhosDe(x)) { out.push(f); ir(f); } }; ir(it); return out; }
/** Nível do item: 0 é atividade principal, 1 é subtópico, 2 é subtópico de subtópico… */
function nivelDe(it) { let n = 0, x = it; while (x && x.paiK && n < 20) { x = porK.get(x.paiK); n++; } return n; }
const ehProjetos = (sid) => (secao(sid) || {}).tipo === 'projetos';
/** Item da Agenda com dia certo entre hoje e daqui a 7 dias: entra sozinho em Ativos agora (só na tela, nada é gravado). */
function ativoAuto(it) {
  if (!it || it.paiK || (secao(it.secao_id) || {}).tipo !== 'agenda') return false;
  const d = paraData(it.data);
  if (!d) return false;
  const h = hoje(), k = iso(d);
  return k >= iso(h) && k <= iso(somaDias(h, 7));
}
/** Hora no começo do título ("09:00 Reunião", "9h30 Aula"), em minutos; sem hora: -1 (vem antes, como dia inteiro). */
function horaDoTitulo(t) { const m = /^\s*(\d{1,2})[:h](\d{2})\b/.exec(String(t || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1; }
/** Ordem de agenda: pela data (só o mês vem no começo do mês; sem data, no fim) e, no mesmo dia, pela hora. */
function porDataHora(a, b) {
  const da = chaveData(a.data), db = chaveData(b.data);
  return (da < db ? -1 : da > db ? 1 : 0) || (horaDoTitulo(a.titulo) - horaDoTitulo(b.titulo)) || idOrdem(a) - idOrdem(b);
}
/** Está em Ativos agora: escolhido por você ou entrou sozinho pela data. */
const emAtivosAgora = (it) => S.foco.includes(it._k) || ativoAuto(it);
/** Fora dos Projetos só existe um nível de subtópico: quem estiver mais fundo passa a ficar direto no item principal. */
function achatar(sid) {
  if (ehProjetos(sid)) return;
  for (const x of S.itens.filter((i) => i.secao_id === sid && nivelDe(i) > 1)) {
    let topo = x; while (topo.paiK && porK.get(topo.paiK)) topo = porK.get(topo.paiK);
    atualizarItem(x, { paiK: topo._k });
  }
}
/** Pode ganhar subtópico? Nos Projetos, até MAX_NIVEL níveis; nas outras seções, só o item principal. */
const podeTerSub = (it) => (ehProjetos(it.secao_id) ? nivelDe(it) < MAX_NIVEL : !it.paiK);

function ordenarItens(lista) {
  // como no app antigo: grupos na ordem em que apareceram (menor id), depois ordem e id
  const minGrupo = new Map();
  for (const i of S.itens) {
    const chave = i.secao_id + '|' + (i.subsecao || '');
    const v = idOrdem(i);
    if (!minGrupo.has(chave) || v < minGrupo.get(chave)) minGrupo.set(chave, v);
  }
  return lista.slice().sort((a, b) =>
    (a.secao_id - b.secao_id) ||
    (minGrupo.get(a.secao_id + '|' + (a.subsecao || '')) - minGrupo.get(b.secao_id + '|' + (b.subsecao || ''))) ||
    (a.ordem - b.ordem) || (idOrdem(a) - idOrdem(b)));
}
// itens novos (ainda sem id do banco) vão para o fim
const idOrdem = (i) => (i.id > 0 ? i.id : 1e12 + i._k);
const porOrdem = (a, b) => (a.ordem - b.ordem) || (idOrdem(a) - idOrdem(b));

const itensDaSecao = (sid) => ordenarItens(S.itens.filter((i) => i.secao_id === sid));
function gruposDaSecao(sid) {
  const out = [];
  for (const i of itensDaSecao(sid)) if (i.subsecao && !out.includes(i.subsecao)) out.push(i.subsecao);
  return out;
}
// Projetos: cada projeto é um grupo da seção. A lista (com os vazios e a ordem) fica no meta 'projetos'.
const PROJ_META = 'projetos';
function listaProjetos() {
  try { const m = JSON.parse(metaGet(PROJ_META) || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch (e) { return {}; }
}
/** Todos os projetos da seção, também os concluídos (é esta lista que se grava). */
function projetosTodos(sid) {
  const v = listaProjetos()[sid];
  const out = [];
  for (const x of Array.isArray(v) ? v : []) if (typeof x === 'string' && x.trim() && !out.includes(x)) out.push(x);
  for (const g of gruposDaSecao(sid)) if (!out.includes(g)) out.push(g);
  return out;
}
/** Os projetos que aparecem na seção: o concluído some, a não ser que tenha voltado a ter atividade aberta. */
function projetosDe(sid) {
  const fechados = projetosConcluidos(sid);
  return projetosTodos(sid).filter((n) => !fechados.includes(n) || itensDaSecao(sid).some((i) => i.subsecao === n && !i.feito));
}
// projetos concluídos pelo ⋯ (meta 'projetos_concluidos'): as atividades foram para Concluídos e o card sai da seção
const PROJ_FEITOS = 'projetos_concluidos';
function projetosConcluidos(sid) {
  try { const m = JSON.parse(metaGet(PROJ_FEITOS) || '{}'); const v = m && typeof m === 'object' ? m[sid] : null; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch (e) { return []; }
}
function marcarProjetoConcluido(sid, nome, sim) {
  let m;
  try { m = JSON.parse(metaGet(PROJ_FEITOS) || '{}'); if (!m || typeof m !== 'object' || Array.isArray(m)) m = {}; } catch (e) { m = {}; }
  const l = (Array.isArray(m[sid]) ? m[sid] : []).filter((x) => x !== nome);
  if (sim) l.push(nome);
  m[sid] = l; metaSet(PROJ_FEITOS, JSON.stringify(m));
}
function salvarProjetos(sid, nomes) { const m = listaProjetos(); m[sid] = nomes; metaSet(PROJ_META, JSON.stringify(m)); }
function guardarProjeto(sid, nome) { if (projetosConcluidos(sid).includes(nome)) marcarProjetoConcluido(sid, nome, false); const l = projetosTodos(sid); if (!l.includes(nome)) { l.push(nome); salvarProjetos(sid, l); } }

function proximaOrdem(sid, sub) {
  let m = 0;
  for (const i of S.itens) if (i.secao_id === sid && (i.subsecao || '') === (sub || '') && i.ordem > m) m = i.ordem;
  return m + 1;
}
function progresso(sid) {
  let f = 0, t = 0;
  const todos = ehProjetos(sid); // nos Projetos contam todas as atividades, de todos os níveis
  for (const i of S.itens) if (i.secao_id === sid && (todos || !i.paiK)) { t++; if (i.feito) f++; }
  return [f, t];
}
function itensPorTipo(tipo, soPendentes) {
  const ids = new Set(S.secoes.filter((s) => s.tipo === tipo).map((s) => s.id));
  return S.itens.filter((i) => ids.has(i.secao_id) && (!soPendentes || !i.feito)).sort(porOrdem);
}

function infoSecoes() {
  const out = {};
  let n = 0;
  for (const s of S.secoes) {
    const t = TIPOS[s.tipo] || TIPOS.normal;
    let cor = t.cor, icone = t.icone;
    if (s.tipo === 'normal' || !TIPOS[s.tipo]) {
      cor = CORES_NORMAIS[n % CORES_NORMAIS.length];
      n++;
      const nm = semAcento(s.nome);
      for (const [chaves, ic] of [
        [['unip', 'formar', 'faculdade', 'curso', 'estud', 'escola'], 'school'],
        [['ganhar', 'dinheiro', 'carreira', 'renda', 'trabalho', 'emprego'], 'trending_up'],
        [['pessoal', 'saude', 'vida', 'habito'], 'self_improvement'],
        [['casa', 'familia'], 'home'],
      ]) { if (chaves.some((c) => nm.includes(c))) { icone = ic; break; } }
    }
    out[s.id] = { icone, cor, rotulo: t.rotulo, tipo: s.tipo };
  }
  return out;
}

// ------------------------------------------------------------------ gravação (fila)
let fila = Promise.resolve();
let pendentes = 0;
let falhou = false;
let mudancas = 0; // sobe a cada gravação; a recarga desiste se mudou no meio

function checar(r) { if (r && r.error) throw r.error; return r; }

/** Põe uma gravação na fila. fn roda quando chegar a vez dela, na ordem. */
function gravar(fn, op) {
  const visivel = !(op && op.silencioso); // arrumações automáticas (rotina, foco) não mostram "Salvando…"
  pendentes++;
  if (visivel) pendentesVisiveis++;
  mudancas++;
  agendarSalvando();
  const p = fila.then(async () => {
    try { checar(await fn()); falhou = false; } catch (e) {
      console.error('Falha ao salvar:', e);
      falhou = true;
      avisoErro();
    } finally { pendentes--; if (visivel) pendentesVisiveis--; marcarSalvando(); }
  });
  fila = p;
  return p;
}

// "Salvando…" só aparece se uma gravação sua demorar mais que um instante (sem piscar a cada clique)
let pendentesVisiveis = 0;
let salvandoDesde = 0;
let timerSalvando = 0;
function agendarSalvando() {
  if (pendentesVisiveis > 0 && !salvandoDesde) salvandoDesde = Date.now();
  clearTimeout(timerSalvando);
  timerSalvando = setTimeout(marcarSalvando, 700);
}
function marcarSalvando() {
  if (pendentesVisiveis === 0) salvandoDesde = 0;
  const mostrar = pendentesVisiveis > 0 && salvandoDesde && Date.now() - salvandoDesde >= 650;
  document.querySelectorAll('[data-salvando]').forEach((el) => {
    el.textContent = falhou ? 'Erro ao salvar' : (mostrar ? 'Salvando…' : 'Organização pessoal');
    el.classList.toggle('sv-on', !!mostrar);
    el.classList.toggle('sv-err', falhou);
  });
}

function avisoErro() {
  toast('Não consegui salvar a última mudança. Confira a internet e recarregue a página.', 'error', 8000,
    { rotulo: 'Recarregar', fn: () => location.reload() });
}

window.addEventListener('beforeunload', (e) => {
  if (pendentes > 0) { e.preventDefault(); e.returnValue = ''; }
});

const linhaItem = (it) => ({
  secao_id: it.secao_id, subsecao: it.subsecao, titulo: it.titulo, notas: it.notas, data: it.data,
  feito: it.feito, feito_em: it.feito_em, repete_semanal: it.repete_semanal,
  parent_id: it.paiK ? (porK.get(it.paiK) || {}).id || null : null,
  ordem: it.ordem, criado_em: it.criado_em, atualizado_em: it.atualizado_em,
  ...(S.colEtq ? { etiqueta: it.etiqueta || null } : {}),
});

function salvarItem(it, campos) {
  gravar(async () => {
    if (!(it.id > 0)) return null; // criação falhou antes: nada a fazer
    const c = Object.assign({}, campos);
    if ('paiK' in c) { c.parent_id = c.paiK ? porK.get(c.paiK).id : null; delete c.paiK; }
    if (!S.colEtq) delete c.etiqueta; // coluna ainda não criada no Supabase
    const r = checar(await sb.from('itens').update(c).eq('id', it.id).select('id'));
    if (!r.data || !r.data.length) throw new Error('nenhuma linha atualizada (sessão expirou ou item apagado em outro aparelho)');
    return null;
  });
}

function criarItemNoBanco(it) {
  gravar(async () => {
    const pai = it.paiK ? porK.get(it.paiK) : null;
    if (pai && !(pai.id > 0)) return null;
    try {
      const r = checar(await sb.from('itens').insert(linhaItem(it)).select().single());
      it.id = r.data.id;
    } catch (e) {
      const fora = [it, ...descendentes(it)];
      S.itens = S.itens.filter((x) => !fora.includes(x));
      desenhar();
      throw e;
    }
    return null;
  });
}

function salvarMeta(chave, valorFn, silencioso) {
  gravar(() => sb.from('meta').upsert({ chave, valor: typeof valorFn === 'function' ? valorFn() : valorFn }), { silencioso: !!silencioso });
}

// ------------------------------------------------------------------ ações nos dados
function metaGet(chave) { return S.meta[chave] == null ? null : S.meta[chave]; }
function metaSet(chave, valor) { S.meta[chave] = valor; salvarMeta(chave, valor); }

function focoSalvar(silencioso) {
  const ks = S.foco.slice();
  S.meta[FOCO] = ks.map((k) => (porK.get(k) || {}).id).filter((i) => i > 0).join(',');
  salvarMeta(FOCO, () => ks.map((k) => (porK.get(k) || {}).id).filter((i) => i > 0).join(','), silencioso);
}

/** Tira do foco itens apagados ou que já estão numa seção de ativos. */
function limparFoco() {
  const ativos = new Set(S.secoes.filter((s) => s.tipo === 'ativos').map((s) => s.id));
  const vivos = S.foco.filter((k, i, a) => a.indexOf(k) === i && porK.has(k) && S.itens.includes(porK.get(k)) && !ativos.has(porK.get(k).secao_id) && !porK.get(k).paiK);
  if (vivos.length !== S.foco.length) { S.foco = vivos; focoSalvar(true); }
}

function marcarFeito(it, feito) {
  it.feito = feito ? 1 : 0;
  it.feito_em = feito ? agora() : null;
  it.atualizado_em = agora();
  salvarItem(it, { feito: it.feito, feito_em: it.feito_em, atualizado_em: it.atualizado_em });
}

/** Marca ou desmarca respeitando os subtópicos. Devolve uma função que desfaz exatamente o que mudou. */
function alternarFeito(it, feito) {
  if (!feito && it.subsecao && projetosConcluidos(it.secao_id).includes(it.subsecao)) marcarProjetoConcluido(it.secao_id, it.subsecao, false);
  const mexidos = [[it, it.feito, it.feito_em]];
  marcarFeito(it, feito);
  if (feito) for (const f of descendentes(it)) if (!f.feito) { mexidos.push([f, f.feito, f.feito_em]); marcarFeito(f, true); }
  if (!feito) for (let x = it.paiK ? porK.get(it.paiK) : null; x; x = x.paiK ? porK.get(x.paiK) : null) if (x.feito) { mexidos.push([x, x.feito, x.feito_em]); marcarFeito(x, false); }
  const desfazer = () => { for (const [x, f0, em0] of mexidos) if (S.itens.includes(x) && (x.feito !== f0 || x.feito_em !== em0)) atualizarItem(x, { feito: f0, feito_em: em0 }); };
  desfazer.filhos = feito ? mexidos.length - 1 : 0;
  return desfazer;
}

function atualizarItem(it, campos) {
  Object.assign(it, campos);
  it.atualizado_em = agora();
  salvarItem(it, Object.assign({}, campos, { atualizado_em: it.atualizado_em }));
}

function criarItem(secaoId, titulo, opts) {
  const o = opts || {};
  const s = secao(secaoId);
  const t = agora();
  const sub = o.subsecao || null;
  if (sub && projetosConcluidos(secaoId).includes(sub)) marcarProjetoConcluido(secaoId, sub, false);
  const it = novoK({
    id: 0, secao_id: secaoId, subsecao: sub, titulo, notas: o.notas || null, data: o.data || null, etiqueta: o.etiqueta || null,
    feito: 0, feito_em: null,
    repete_semanal: o.repete_semanal == null ? (s && s.tipo === 'rotina' ? 1 : 0) : (o.repete_semanal ? 1 : 0),
    paiK: o.paiK || null, ordem: proximaOrdem(secaoId, sub), criado_em: t, atualizado_em: t,
  });
  S.itens.push(it);
  criarItemNoBanco(it);
  destaque = it._k;
  return it;
}

function excluirItem(it) {
  const apagar = [it, ...descendentes(it)];
  S.itens = S.itens.filter((i) => !apagar.includes(i));
  gravar(() => (it.id > 0 ? sb.from('itens').delete().eq('id', it.id) : null));
  limparFoco();
}

function moverItem(it, direcao) {
  const irmaos = S.itens.filter((i) => i.secao_id === it.secao_id && (i.subsecao || '') === (it.subsecao || '') && (i.paiK || 0) === (it.paiK || 0)).sort(porOrdem);
  // troca só com os vizinhos que aparecem junto (concluídos ficam recolhidos no fim do grupo)
  // pula só quem está escondido: concluídos do topo recolhidos no fim do grupo, ou todos com "Ocultar concluídos"
  const escondido = (x) => x !== it && x.feito && !recemMarcados.has(x._k) && (S.ocultar || (!x.paiK && /^\d+$/.test(S.pagina) && !S.busca.trim()));
  const vis = irmaos.filter((x) => !escondido(x));
  const i = vis.indexOf(it), j = i + direcao;
  if (j < 0 || j >= vis.length) return false;
  [vis[i], vis[j]] = [vis[j], vis[i]];
  let n = 0;
  for (let p = 0; p < irmaos.length; p++) if (!escondido(irmaos[p])) irmaos[p] = vis[n++];
  irmaos.forEach((x, pos) => { if (x.ordem !== pos + 1) { x.ordem = pos + 1; salvarItem(x, { ordem: x.ordem }); } });
  return true;
}

/** Irmãos de verdade: mesma seção, mesmo grupo e mesmo item principal. */
function mesmoLugar(a, b) {
  return a.secao_id === b.secao_id && (a.subsecao || '') === (b.subsecao || '') && (a.paiK || 0) === (b.paiK || 0);
}
/** Põe o item logo antes (ou depois) de outro irmão e renumera. A ordem é uma só: vale na seção e no Início. */
function reordenar(it, alvo, depois) {
  if (!alvo || alvo === it || !mesmoLugar(it, alvo)) return false;
  const irmaos = S.itens.filter((i) => mesmoLugar(i, it) && i !== it).sort(porOrdem);
  let pos = irmaos.indexOf(alvo) + (depois ? 1 : 0);
  irmaos.splice(pos, 0, it);
  let mudou = false;
  irmaos.forEach((x, p) => { if (x.ordem !== p + 1) { x.ordem = p + 1; salvarItem(x, { ordem: x.ordem }); mudou = true; } });
  return mudou;
}
/** Subir/Descer olhando o que está na tela, no mesmo bloco (seção, grupo ou bloco do Início). */
function moverNoBloco(it, direcao, bloco) {
  if (!bloco) return moverItem(it, direcao);
  const vis = [...bloco.querySelectorAll('.row[data-k]')].map((r) => porK.get(+r.dataset.k)).filter((x) => x && mesmoLugar(x, it));
  const i = vis.indexOf(it);
  if (i < 0) return moverItem(it, direcao);
  const alvo = vis[i + direcao];
  return alvo ? reordenar(it, alvo, direcao > 0) : false;
}
let blocoDoDialogo = null;

/** Liga ou desliga "Mostrar em Ativos agora" conforme o interruptor do diálogo. */
function aplicarAtivo(f, it) {
  const cb = f.elements.ativo;
  if (!cb || it.paiK) return;
  const pode = !['ativos', 'rotina'].includes((secao(it.secao_id) || {}).tipo) && !it.feito;
  const quer = pode && cb.checked, esta = S.foco.includes(it._k);
  if (quer === esta) return;
  S.foco = quer ? S.foco.concat(it._k) : S.foco.filter((k) => k !== it._k);
  focoSalvar(true);
}

function resetarRotinaSePreciso() {
  const seg = iso(segundaDaSemana(hoje()));
  const ultimo = metaGet('ultimo_reset_rotina');
  if (ultimo && ultimo >= seg) return false;
  const t = agora();
  // só desmarca o que foi concluído antes desta segunda: o que outro aparelho já marcou nesta semana fica
  for (const i of S.itens) if (i.repete_semanal && i.feito && (!i.feito_em || i.feito_em < seg)) { i.feito = 0; i.feito_em = null; i.atualizado_em = t; }
  const zera = { feito: 0, feito_em: null, atualizado_em: t };
  gravar(async () => {
    checar(await sb.from('itens').update(zera).eq('repete_semanal', 1).eq('feito', 1).lt('feito_em', seg));
    return sb.from('itens').update(zera).eq('repete_semanal', 1).eq('feito', 1).is('feito_em', null);
  }, { silencioso: true });
  S.meta.ultimo_reset_rotina = seg;
  salvarMeta('ultimo_reset_rotina', seg, true);
  return true;
}

// ------------------------------------------------------------------ carregar
async function carregar(versao) {
  const [a, b, c] = await Promise.all([
    sb.from('secoes').select('*').order('ordem').order('id'),
    sb.from('itens').select('*').order('id'),
    sb.from('meta').select('*'),
  ]);
  for (const r of [a, b, c]) checar(r);
  if (versao != null && (versao !== mudancas || pendentes > 0 || dlg().open)) return false; // algo mudou enquanto buscava
  porK.clear();
  S.secoes = a.data.map((s) => Object.assign({}, s));
  const itens = b.data.map((i) => novoK(Object.assign({}, i, {
    feito: i.feito ? 1 : 0, repete_semanal: i.repete_semanal ? 1 : 0, ordem: +i.ordem || 0,
  })));
  const kPorId = new Map(itens.map((i) => [i.id, i._k]));
  for (const i of itens) i.paiK = i.parent_id ? (kPorId.get(i.parent_id) || null) : null;
  S.itens = itens;
  // a coluna etiqueta só existe depois do SQL; sem ela, o painel segue funcionando sem etiquetas
  if (b.data.length) S.colEtq = Object.prototype.hasOwnProperty.call(b.data[0], 'etiqueta');
  else { try { S.colEtq = !(await sb.from('itens').select('etiqueta').limit(1)).error; } catch (e) { S.colEtq = true; } }
  S.meta = {};
  for (const m of c.data) S.meta[m.chave] = m.valor;
  S.foco = String(S.meta[FOCO] || '').split(',').map((x) => kPorId.get(+x)).filter(Boolean);
  S.gmapa = {};
  try { for (const [ev, id] of Object.entries(JSON.parse(S.meta[G_MAPA] || '{}'))) if (kPorId.has(+id)) S.gmapa[ev] = kPorId.get(+id); } catch (e) { /* mapa vazio */ }
  S.carregadoEm = Date.now();
  resetarRotinaSePreciso();
  limparFoco();
}

// ------------------------------------------------------------------ pedaços de HTML
const animar = () => !!(window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const ICONE_CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.6 10.4l2.9 2.9 5.9-6.2"/></svg>';
const mi = (nome, cls) => `<span class="mi${cls ? ' ' + cls : ''}" aria-hidden="true">${nome}</span>`;

function htmlItem(it, h, o) {
  const op = o || {};
  const feito = !!it.feito;
  const partes = [];
  const d = paraData(it.data);
  if (d && !op.semData) partes.push(`<span class="pill ${classeData(d, h, feito)}">${mi('calendar_today')}${dataCurta(d)}<i>${relativo(d, h)}</i></span>`);
  const pm = d ? null : paraMes(it.data);
  if (pm && !op.semData) partes.push(`<span class="pill ${classeMes(pm, h, feito)}">${mi('calendar_month')}${mesCurto(pm)}<i>${relativoMes(pm, h)}</i></span>`);
  const pp = d || pm ? null : paraPeriodo(it.data);
  if (pp && !op.semData) partes.push(`<span class="pill ${classePeriodo(pp, h, feito)}">${mi('calendar_month')}${rotuloPeriodo(pp)}</span>`);
  if (it.repete_semanal && op.mostrarSemanal !== false) partes.push(`<span class="pill p-teal">${mi('autorenew')}semanal</span>`);
  {
    const fs = filhosDe(it);
    if (fs.length) { const fe = fs.filter((x) => x.feito).length; partes.push(`<span class="pill${fe === fs.length ? ' p-ok' : ''}">${mi('subdirectory_arrow_right')}${fe} de ${plural(fs.length, 'subtópico', 'subtópicos')}</span>`); }
  }
  for (const e of etqsDe(it)) partes.push(pilulaEtq(e));
  if (op.tambemAtivo && !feito) partes.push(`<span class="pill p-ativo" title="Este item também está em Ativos agora">${mi('bolt')}Também em Ativos agora</span>`);
  if (op.marcaAtivo && !feito && emAtivosAgora(it)) partes.push(`<span class="pill p-ativo" title="Também aparece em Ativos agora, no Início">${mi('bolt')}Ativos agora</span>`);
  if (op.nomeSecao && op.info) partes.push(`<span class="pill p-sec" style="--c:${op.info.cor}"><b class="dot"></b>${esc(op.nomeSecao)}</span>`);
  const pai = op.mostrarPai && it.paiK ? porK.get(it.paiK) : null;
  if (pai) partes.push(`<span class="pill p-neutral">${mi('subdirectory_arrow_right')}${esc(pai.titulo.slice(0, 40))}${pai.titulo.length > 40 ? '…' : ''}</span>`);
  if (it.notas) {
    const nota = String(it.notas).trim().replace(/\n/g, ' ');
    partes.push(`<span class="note">${mi('notes')}<span>${esc(nota.slice(0, 90))}${nota.length > 90 ? '…' : ''}</span></span>`);
  }
  const meta = partes.length ? `<div class="it-m">${partes.join('')}</div>` : '';
  return `<div class="it${feito ? ' done' : ''}" data-act="editar"><div class="it-t">${esc(it.titulo)}</div>${meta}</div>`;
}

function linhaHTML(it, h, o) {
  const op = o || {};
  const mover = op.mover !== false, sub = op.sub === false ? false : podeTerSub(it);
  const nivel = op.nivel || (op.filho ? 1 : 0);
  const extra = (it._k === destaque ? ' novo' : '') + (it._k === acabouDeMarcar ? ' marcou' : '') + (op.tambemAtivo && !it.feito ? ' em-ativo' : '');
  return `<div class="row${op.filho ? ' filho' : ''}${extra}" data-k="${it._k}" data-n="${nivel}"${nivel > 1 ? ` style="--n:${nivel}"` : ''}>`
    + (mover ? `<span class="alca" data-alca aria-hidden="true" title="Arraste para mudar a ordem">${mi('drag_indicator')}</span>` : '')
    + `<button class="ck${it.feito ? ' on' : ''}" data-act="check" role="checkbox" aria-checked="${it.feito ? 'true' : 'false'}" aria-label="${it.feito ? 'Reabrir' : 'Concluir'}: ${esc(it.titulo)}">${ICONE_CHECK}</button>`
    + htmlItem(it, h, { info: op.info, nomeSecao: op.nomeSecao, semData: op.semData, mostrarPai: op.mostrarPai, mostrarSemanal: !(op.info && op.info.tipo === 'rotina'), marcaAtivo: op.marcaAtivo, tambemAtivo: op.tambemAtivo })
    + `<div class="acts">`
    + (sub ? `<button class="ib so-pc" data-act="sub" title="Adicionar subtópico">${mi('subdirectory_arrow_right')}</button>` : '')
    + `<button class="ib" data-act="editar" title="Editar, mover ou excluir">${mi('more_horiz')}</button>`
    + `</div></div>`;
}

function arvore(itens) {
  const ks = new Set(itens.map((i) => i._k));
  const filhos = new Map();
  const topo = [];
  for (const i of itens) {
    if (i.paiK && ks.has(i.paiK)) { if (!filhos.has(i.paiK)) filhos.set(i.paiK, []); filhos.get(i.paiK).push(i); } else topo.push(i);
  }
  for (const l of filhos.values()) l.sort(porOrdem);
  return [topo, filhos];
}

function listaHTML(itens, h, ocultar, o) {
  const op = o || {};
  const [topo, filhos] = arvore(itens);
  let html = '', n = 0, nf = 0;
  for (const it of topo) {
    if (ocultar && it.feito) continue;
    const inf = op.info ? op.info[it.secao_id] : null;
    let bloco = linhaHTML(it, h, { mover: op.mover, info: inf, nomeSecao: op.nomes ? op.nomes[it.secao_id] : null, marcaAtivo: op.marcaAtivo });
    const desce = (pai, nivel) => {
      for (const f of filhos.get(pai._k) || []) {
        if (ocultar && f.feito) continue;
        bloco += linhaHTML(f, h, { filho: true, nivel, mover: op.mover, info: inf });
        desce(f, nivel + 1);
      }
    };
    desce(it, 1);
    // nas seções, os concluídos saem da lista (ficam na página Concluídos); o recém-marcado fica um instante
    const temPendente = descendentes(it).some((f) => !f.feito);
    if (op.recolher && it.feito && !temPendente && !recemMarcados.has(it._k)) { nf++; } else { html += bloco; n++; }
  }
  return [html, n, nf];
}

function cabecalhoCard(titulo, icone, cor, direita, sub, dobra) {
  return `<div class="ch"${dobra ? ` data-act="dobrar" data-dobra="${esc(dobra)}"` : ''}><div class="ch-l"><span class="ch-ic" style="--c:${cor}">${mi(icone)}</span><div><div class="ch-t">${esc(titulo)}</div>`
    + (sub ? `<div class="ch-s">${sub}</div>` : '') + `</div></div><div class="ch-r">${direita || ''}${dobra ? botaoDobra(dobra, titulo) : ''}</div></div>`;
}
const vazio = (texto, icone, sub) => `<div class="empty">${mi(icone || 'check_circle')}<div><b>${esc(texto)}</b>${sub ? `<span>${sub}</span>` : ''}</div></div>`;
const addRapido = (chave, secaoId, sub, placeholder, hojeSemData) =>
  `<label class="qa">${mi('add')}<input type="text" enterkeyhint="done" autocomplete="off" data-qa="${esc(chave)}" data-sec="${secaoId}" data-sub="${esc(sub == null ? '' : sub)}"${hojeSemData ? ' data-hoje="1"' : ''} placeholder="${esc(placeholder)}"></label>`;
function anel(pct, tam, traco, cor, texto, sub) {
  const p = Math.max(0, Math.min(1, pct)) * 100;
  return `<div class="ring" style="--s:${tam}px;--w:${traco}px;--p:${p.toFixed(1)};--rc:${cor}"><div class="ring-c"><b>${esc(texto)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
}
const barra = (pct, cor) => `<div class="bar"><span style="width:${(Math.max(0, Math.min(1, pct)) * 100).toFixed(1)}%;background:${cor}"></span></div>`;

// ------------------------------------------------------------------ páginas
const palavras = (t) => new Set((semAcento(t).match(/[a-z0-9]+/g) || []).filter((p) => p.length >= 5));
function repetido(it, mostrados) {
  const pi = palavras(it.titulo);
  return mostrados.some((m) => it === m || (it.data && it.data === m.data && [...palavras(m.titulo)].some((p) => pi.has(p))));
}

function paginaInicio(info, h, ocultar) {
  const nome = metaGet('nome') || NOME_PADRAO;
  // concluídos de Ativos agora ficam riscados só no dia em que foram marcados; depois, só em Concluídos
  const hIso = iso(h);
  const aindaHoje = (i) => !i.feito || recemMarcados.has(i._k) || String(i.feito_em || '').slice(0, 10) >= hIso;
  const ativosTodos = itensPorTipo('ativos', false);
  const ativos = ativosTodos.filter(aindaHoje);
  const rotina = itensPorTipo('rotina', false);
  const fim7 = somaDias(h, 7);
  const seg = segundaDaSemana(h);
  const secAtivos = S.secoes.find((s) => s.tipo === 'ativos');
  const escolhidos = S.foco.map((k) => porK.get(k)).filter(Boolean);
  const automaticos = S.itens.filter((i) => ativoAuto(i) && !escolhidos.includes(i));
  const foco = escolhidos.concat(automaticos).filter((i) => !ativosTodos.includes(i) && aindaHoje(i));
  const revisou = metaGet(REVISAO) === iso(seg);
  const nomeSec = (it) => rotuloCurto((secao(it.secao_id) || {}).nome);

  let html = `<div class="simples"><div class="home-h"><div class="home-d">${DIAS[diaSemana(h)][0].toUpperCase() + DIAS[diaSemana(h)].slice(1)}, ${h.getDate()} de ${MESES[h.getMonth()]}</div><h1>${saudacao()}, ${esc(nome)}</h1></div>`;

  if (!revisou) {
    html += `<div class="semana"><div class="sem"><span class="sem-ic">${mi('bolt')}</span><div><b>Semana nova</b><span>A rotina recomeçou. Escolha o que fica no foco.</span></div></div>`
      + `<div class="sem-b"><button class="btn primary" data-act="foco">${mi('checklist')}Escolher</button><button class="ib" data-act="semana-fechar" title="Agora não">${mi('close')}</button></div></div>`;
  }

  // Ativos agora
  const todosAtivos = ativos.concat(foco);
  const nAf = todosAtivos.filter((a) => a.feito).length;
  html += `<section class="card${classeDobra('i:ativos')}">` + cabecalhoCard('Ativos agora', 'bolt', TIPOS.ativos.cor,
    todosAtivos.length ? `<span class="count${nAf === todosAtivos.length ? ' c-ok' : ''}">${nAf} de ${todosAtivos.length}</span>` : '', 'O que está na sua mão esta semana', 'i:ativos');
  const vis = ativos.filter((a) => !(ocultar && a.feito));
  const visFoco = foco.filter((f) => !(ocultar && f.feito));
  if (vis.length || visFoco.length) {
    if (vis.length) html += `<div class="bloco-at">` + vis.map((it) => linhaHTML(it, h, { sub: false, info: info[it.secao_id] })).join('') + `</div>`;
    // itens das outras seções: um bloco por seção, na ordem das seções; dentro, na ordem da própria seção
    for (const sc of S.secoes) {
      const doBloco = visFoco.filter((f) => f.secao_id === sc.id);
      if (!doBloco.length) continue;
      const grupos = [];
      for (const x of S.itens.filter((i) => i.secao_id === sc.id && !i.paiK).sort(porOrdem)) if (!grupos.includes(x.subsecao || '')) grupos.push(x.subsecao || '');
      if (sc.tipo === 'agenda') doBloco.sort(porDataHora);
      else doBloco.sort((a, b) => (grupos.indexOf(a.subsecao || '') - grupos.indexOf(b.subsecao || '')) || porOrdem(a, b));
      const cor = (info[sc.id] || {}).cor || 'var(--accent)';
      html += `<div class="bloco-at"><div class="bloco-t" style="--c:${cor}"><b class="dot"></b>${esc(rotuloCurto(sc.nome))}</div>`
        + doBloco.map((it) => linhaHTML(it, h, { sub: false, info: info[it.secao_id] })).join('') + `</div>`;
    }
  } else html += vazio('Nada ativo agora', 'bolt', 'Escolha o que vai ter a sua atenção nesta semana.');
  const estreito = window.matchMedia && window.matchMedia('(max-width: 480px)').matches;
  if (secAtivos) html += addRapido('ativos', secAtivos.id, null, estreito ? 'Adicionar ativo' : 'Adicionar ativo · ex.: ligar no dentista Sexta');
  html += `<button class="link-btn" data-act="foco">${mi('checklist')}Escolher das outras seções</button></section>`;

  // Rotina
  const feitos = rotina.filter((r) => r.feito).length, total = rotina.length;
  html += `<section class="card${classeDobra('i:rotina')}">` + cabecalhoCard('Rotina da semana', 'autorenew', TIPOS.rotina.cor,
    `<span class="count${total && feitos === total ? ' c-ok' : ''}">${feitos} de ${total}</span>`, 'Recomeça sozinha toda Segunda', 'i:rotina');
  const visR = rotina.filter((r) => !(ocultar && r.feito));
  if (visR.length) for (const it of visR) html += linhaHTML(it, h, { mover: false, sub: false, info: info[it.secao_id] });
  else if (rotina.length) html += vazio('Rotina da semana completa', 'celebration', `Ela recomeça na Segunda, ${dataCurta(somaDias(seg, 7))}.`);
  else html += vazio('Sem rotina ainda', 'autorenew', 'Adicione na seção Rotina o que se repete toda semana.');
  html += `</section>`;

  // o que foi posto em Ativos agora continua na Agenda, com um destaque (só os itens da própria seção Ativos e da Rotina ficam fora)
  html += cartaoAgendaInicio(info, h, ativos.concat(rotina), nomeSec);
  const fora = todosAtivos.concat(ativosTodos, rotina);
  html += cartao30Dias(info, h, fora, nomeSec, ocultar);
  html += cartao180Dias(info, h, fora.concat(itens30Dias(h, fora)), nomeSec, ocultar);
  html += `</div>`;
  return html;
}

/** O que vem nos próximos 30 dias, sem repetir o que já está em Ativos agora ou na Agenda (até 7 dias).
 *  Com dia: do 8º ao 30º dia. Só o mês: o mês que vem (os deste mês ficam na Agenda). Semestre: no último mês dele. Ano: em Dezembro. */
function itens30Dias(h, fora) {
  const lim7 = iso(somaDias(h, 7)), lim30 = iso(somaDias(h, 30));
  const mesQV = isoMes(new Date(h.getFullYear(), h.getMonth() + 1, 1));
  const out = [];
  for (const it of S.itens) {
    if ((it.feito && !recemMarcados.has(it._k)) || fora.includes(it)) continue;
    const d = paraData(it.data);
    if (d) { const k = it.data.slice(0, 10); if (k > lim7 && k <= lim30) out.push(it); continue; }
    const m = paraMes(it.data);
    if (m) { if (isoMes(m) === mesQV) out.push(it); continue; } // os deste mês já estão na Agenda, em "Este mês"
    const pp = paraPeriodo(it.data);
    if (pp && isoMes(h) === isoMes(new Date(pp.fim.getFullYear(), pp.fim.getMonth() - 1, 1))) out.push(it);
  }
  return out.sort(porDataHora);
}
/** Do 31º ao 180º dia, sem repetir o que já está nos blocos de cima.
 *  Com dia: do 31º ao 180º dia. Só o mês: os meses que começam nessa janela, depois do mês que vem.
 *  Semestre e Ano: quando o último mês deles começa nessa janela (o último mês em si já fica no bloco de 30 dias). */
function itens180Dias(h, fora) {
  const lim30 = iso(somaDias(h, 30)), lim180 = iso(somaDias(h, 180));
  const mesQV = isoMes(new Date(h.getFullYear(), h.getMonth() + 1, 1));
  const ultimo = isoMes(somaDias(h, 180));
  const out = [];
  for (const it of S.itens) {
    if ((it.feito && !recemMarcados.has(it._k)) || fora.includes(it)) continue;
    const d = paraData(it.data);
    if (d) { const k = it.data.slice(0, 10); if (k > lim30 && k <= lim180) out.push(it); continue; }
    const m = paraMes(it.data);
    if (m) { const k = isoMes(m); if (k > mesQV && k <= ultimo) out.push(it); continue; }
    const pp = paraPeriodo(it.data);
    if (pp) { const k = isoMes(new Date(pp.fim.getFullYear(), pp.fim.getMonth() - 1, 1)); if (k > isoMes(h) && k <= ultimo) out.push(it); }
  }
  return out.sort(porDataHora);
}
function cartao180Dias(info, h, fora, nomeSec, ocultar) {
  const todos = itens180Dias(h, fora);
  const vis = todos.filter((i) => !(ocultar && i.feito));
  const linha = (it) => linhaHTML(it, h, { mover: false, sub: false, info: info[it.secao_id], nomeSecao: nomeSec(it), mostrarPai: true });
  const ini = somaDias(h, 31), fim = somaDias(h, 180), pend = todos.filter((i) => !i.feito).length;
  const faixa = `${pad(ini.getDate())}/${pad(ini.getMonth() + 1)} a ${pad(fim.getDate())}/${pad(fim.getMonth() + 1)}/${fim.getFullYear()}`;
  let html = `<section class="card card-30 card-180${classeDobra('i:180d')}">` + cabecalhoCard('Próximos 180 dias', 'event_upcoming', '#6366F1',
    pend ? `<span class="count">${pend}</span>` : '', `De ${faixa}`, 'i:180d');
  if (!vis.length) return html + vazio(`Nada marcado de ${faixa}`, 'event_available', 'Prazos dos meses seguintes e de fim de semestre ou ano aparecem aqui.') + `</section>`;
  // mês a mês: primeiro o que é do mês todo (sem dia), depois os dias em ordem
  const meses = new Map(), periodos = [];
  for (const it of vis) {
    if (paraPeriodo(it.data)) { periodos.push(it); continue; }
    const k = it.data.slice(0, 7);
    if (!meses.has(k)) meses.set(k, []);
    meses.get(k).push(it);
  }
  for (const k of [...meses.keys()].sort()) {
    const m = paraMes(k);
    const lst = meses.get(k).sort((a, b) => (paraData(a.data) ? 1 : 0) - (paraData(b.data) ? 1 : 0) || porDataHora(a, b));
    html += `<div class="g-dia"><b>${MESES[m.getMonth()]}</b><span>${m.getFullYear()}</span></div>` + lst.map((it) => linha(it)).join('');
  }
  if (periodos.length) {
    const ult = (it) => { const pp = paraPeriodo(it.data); return isoMes(new Date(pp.fim.getFullYear(), pp.fim.getMonth() - 1, 1)); };
    periodos.sort((a, b) => (ult(a) < ult(b) ? -1 : ult(a) > ult(b) ? 1 : porDataHora(a, b)));
    html += `<div class="g-dia g-fim"><b>Fim de semestre ou ano</b></div>` + periodos.map((it) => linha(it)).join('');
  }
  return html + `</section>`;
}
function grupo30(cor, nome, lst, linha, chave) {
  const pend = lst.filter((i) => !i.feito).length;
  // o título do grupo abre e fecha só este grupo; o painel lembra no aparelho
  return `<div class="bloco-at g30${classeDobra(chave)}"><div class="bloco-t" style="--c:${cor}" data-act="dobrar" data-dobra="${esc(chave)}"><b class="dot"></b>${esc(nome)}${pend ? `<span class="bt-n">${pend}</span>` : ''}`
    + `<button class="ib dobra-b dobra-p" data-act="dobrar" data-dobra="${esc(chave)}" aria-expanded="${fechados.has(chave) ? 'false' : 'true'}" title="${fechados.has(chave) ? 'Abrir' : 'Fechar'}: ${esc(nome)}">${mi('expand_more')}</button></div>`
    + lst.map(linha).join('') + `</div>`;
}
function cartao30Dias(info, h, fora, nomeSec, ocultar) {
  const todos = itens30Dias(h, fora);
  const vis = todos.filter((i) => !(ocultar && i.feito));
  // a seção já está no título do grupo, então a linha não repete a pílula da seção
  const linha = (it) => linhaHTML(it, h, { mover: false, sub: false, info: info[it.secao_id], mostrarPai: true });
  const fim = somaDias(h, 30), pend = todos.filter((i) => !i.feito).length;
  let html = `<section class="card card-30${classeDobra('i:30d')}">` + cabecalhoCard('Próximos 30 dias', 'date_range', '#6366F1',
    pend ? `<span class="count">${pend}</span>` : '', `O que vem depois da Agenda, até ${pad(fim.getDate())}/${pad(fim.getMonth() + 1)}`, 'i:30d');
  if (!vis.length) return html + vazio('Nada marcado para os próximos 30 dias', 'event_available', 'Prazos do 8º ao 30º dia, do mês que vem e de fim de semestre ou ano aparecem aqui.') + `</section>`;
  // agrupado por seção, na ordem do menu; dentro, primeiro o que tem dia (por data), depois mês, semestre ou ano
  for (const sc of S.secoes) {
    const lst = vis.filter((i) => i.secao_id === sc.id);
    if (!lst.length) continue;
    lst.sort((a, b) => (paraData(a.data) ? 0 : 1) - (paraData(b.data) ? 0 : 1) || porDataHora(a, b));
    const cor = (info[sc.id] || {}).cor || 'var(--accent)';
    html += grupo30(cor, rotuloCurto(sc.nome), lst, linha, 'i:30d:' + sc.id);
  }
  // item de uma seção que não está mais no menu: não some, vai para Outros
  const ids = new Set(S.secoes.map((x) => x.id)), resto = vis.filter((i) => !ids.has(i.secao_id)).sort(porDataHora);
  if (resto.length) html += grupo30('var(--accent)', 'Outros', resto, linha, 'i:30d:outros');
  return html + `</section>`;
}

/** Agenda do Início: próximos 7 dias por dia, com os prazos do painel, os eventos do Google e um campo para adicionar. */
function cartaoAgendaInicio(info, h, mostrados, nomeSec) {
  const fim7 = somaDias(h, 7);
  const hIso = iso(h), fIso = iso(fim7);
  const porData = porDataHora;
  const comData = S.itens.filter((i) => !i.feito && paraData(i.data)).sort(porData);
  const unicos = [];
  for (const i of comData) {
    if (i.data.slice(0, 10) > fIso || mostrados.includes(i)) continue;
    unicos.push(i);
  }
  const mesH = isoMes(h);
  const soMes = S.itens.filter((i) => !i.feito && paraMes(i.data) && !mostrados.includes(i) && i.data <= mesH).sort(porData);
  const atrasados = unicos.filter((i) => i.data.slice(0, 10) < hIso).concat(soMes.filter((i) => i.data < mesH)).sort(porData);
  const doMes = soMes.filter((i) => i.data === mesH);
  const doDia = (k) => unicos.filter((i) => i.data.slice(0, 10) === k);

  const nAtr = atrasados.length;
  const dir = nAtr ? `<span class="count c-danger">${nAtr} atrasado${nAtr > 1 ? 's' : ''}</span>` : '';
  const sub = `Próximos 7 dias · até ${DIAS_CURTOS[diaSemana(fim7)]}, ${pad(fim7.getDate())}/${pad(fim7.getMonth() + 1)}`;
  let corpo = '';
  // itens da própria Agenda não precisam da pílula "Agenda" aqui
  const opSec = (it) => (info[it.secao_id] && info[it.secao_id].tipo === 'agenda' ? null : nomeSec(it));
  const emAtivo = (it) => emAtivosAgora(it);
  if (atrasados.length) {
    corpo += `<div class="g-dia ag-d ag-atr"><span class="ag-cal" aria-hidden="true">${mi('schedule')}</span><div class="ag-tx"><b>Atrasados</b><span>já passou a data</span></div></div>`;
    for (const it of atrasados) corpo += linhaHTML(it, h, { mover: false, sub: false, info: info[it.secao_id], nomeSecao: opSec(it), tambemAtivo: emAtivo(it) });
  }
  for (let n = 0; n <= 7; n++) {
    const d = somaDias(h, n), k = iso(d);
    const its = doDia(k);
    if (!its.length) continue;
    const rot = n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : DIAS[diaSemana(d)].split('-')[0];
    // dia em destaque: um quadradinho de calendário com o dia da semana e o número
    const curto = DIAS_CURTOS[diaSemana(d)].slice(0, 3).toUpperCase();
    corpo += `<div class="g-dia ag-d${n === 0 ? ' ag-hoje' : ''}"><span class="ag-cal" aria-hidden="true"><small>${curto}</small><b>${pad(d.getDate())}</b></span>`
      + `<div class="ag-tx"><b>${rot[0].toUpperCase() + rot.slice(1)}</b><span>${pad(d.getDate())}/${pad(d.getMonth() + 1)}</span></div></div>`;
    for (const it of its) corpo += linhaHTML(it, h, { mover: false, sub: false, semData: true, info: info[it.secao_id], nomeSecao: opSec(it), tambemAtivo: emAtivo(it) });
  }
  if (doMes.length) {
    corpo += `<div class="g-dia ag-d ag-mes"><span class="ag-cal" aria-hidden="true">${mi('calendar_month')}</span><div class="ag-tx"><b>Este mês</b><span>${MESES[h.getMonth()]}, sem dia marcado</span></div></div>`;
    for (const it of doMes) corpo += linhaHTML(it, h, { mover: false, sub: false, semData: true, info: info[it.secao_id], nomeSecao: opSec(it), tambemAtivo: emAtivo(it) });
  }
  if (!corpo) corpo = `<div class="home-livre">Nada marcado nos próximos 7 dias.</div>`;
  const secAg = S.secoes.find((x) => x.tipo === 'agenda');
  const estreito = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
  let pe = '';
  if (secAg) pe += addRapido('agenda-inicio', secAg.id, null, estreito ? 'Adicionar · ex.: dentista Sexta' : 'Adicionar à agenda · ex.: dentista Sexta (sem dia, fica para hoje)', true);
  if (secAg && temGoogle()) { setTimeout(prepararGoogle, 0); pe += botaoSync('link-btn'); }
  return `<section class="card card-agenda${classeDobra('i:agenda')}">` + cabecalhoCard('Agenda', TIPOS.agenda.icone, TIPOS.agenda.cor, dir, sub, 'i:agenda') + corpo + pe + `</section>`;
}

function paginaSecao(sec, info, h, ocultar) {
  if (sec.tipo === 'projetos') return paginaProjetos(sec, info, h, ocultar);
  const inf = info[sec.id];
  const itens = itensDaSecao(sec.id);
  const topo = itens.filter((i) => !i.paiK);
  const f = topo.filter((i) => i.feito).length, t = topo.length;
  const pct = t ? f / t : 0;
  const ideia = sec.tipo === 'ideias';
  const chips = [`<span class="pill p-sec" style="--c:${inf.cor}"><b class="dot"></b>${esc(inf.rotulo)}</span>`];
  if (sec.tipo === 'rotina') {
    const seg = segundaDaSemana(h), dom = somaDias(seg, 6);
    chips.push(`<span class="pill p-teal">${mi('autorenew')}semana de ${pad(seg.getDate())}/${pad(seg.getMonth() + 1)} a ${pad(dom.getDate())}/${pad(dom.getMonth() + 1)}</span>`);
  }
  chips.push(`<span class="pill p-neutral">${plural(itens.length, 'item', 'itens')}</span>`);
  let desc = sec.descricao || (ideia ? 'estacionado' : '');
  let html = `<div class="pagina"><div class="sh sh-faixa${ideia ? ' sh-ideia' : ''}" style="--c:${inf.cor}"><div class="sh-l"><div class="sh-ic">${mi(inf.icone)}</div><div><h1>${esc(sec.nome)}</h1>`
    + (desc ? `<p>${esc(desc[0].toUpperCase() + desc.slice(1))}</p>` : '')
    + `<div class="chips">${chips.join('')}</div></div></div><div class="sh-r">${ideia || sec.tipo === 'agenda' ? '' : anel(pct, 72, 7, inf.cor, `${Math.round(pct * 100)}%`, `${f} de ${t}`)}</div></div>`;
  html += `<div class="acoes"><button class="btn primary" data-act="novo" data-sec="${sec.id}">${mi('add')}Novo item</button>`
    + (sec.tipo === 'agenda' && temGoogle() ? botaoSync('btn') : '')
    + `<button class="btn" data-act="editar-secao" data-sec="${sec.id}">${mi('edit')}Editar seção</button></div>`;
  if (ideia) html += `<div class="banner">${mi('lightbulb')}<div><b>Ideias estacionadas.</b> Sem prazo e sem pressa. Quando uma virar prioridade, abra o item (${mi('more_horiz', 'inl')}) e mova para outra seção.</div></div>`;
  if (sec.tipo === 'rotina') html += `<div class="banner b-teal">${mi('autorenew')}<div><b>Rotina semanal.</b> Os itens voltam a ficar pendentes sozinhos toda Segunda-feira.</div></div>`;

  const grupos = new Map();
  for (const i of itens) { const g = i.subsecao || null; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(i); }
  if (!grupos.size) grupos.set(null, []);
  const soUm = grupos.size === 1 && grupos.has(null);
  let gi = 0;
  for (const [nomeG, lst] of grupos) {
    const topoG = lst.filter((i) => !i.paiK);
    const fg = topoG.filter((i) => i.feito).length;
    const chG = `g:${sec.id}|${nomeG || ''}`;
    html += `<section class="card${ideia ? ' card-ideia' : ''}${soUm ? '' : classeDobra(chG)}">`;
    if (!soUm) {
      html += `<div class="gh" data-act="dobrar" data-dobra="${esc(chG)}"><div class="gh-t">${esc(nomeG || 'Geral')}</div><div class="gh-r">${ideia ? '' : `<span class="count">${fg}/${topoG.length}</span>`}${botaoDobra(chG, nomeG || 'Geral')}</div></div>`
        + (ideia || !topoG.length || !fg ? '' : barra(fg / topoG.length, inf.cor));
    }
    // na Agenda quem manda na ordem é a data (e a hora): sem arrastar nem Subir/Descer
    const ehAgenda = sec.tipo === 'agenda';
    const [lh, n, nf] = listaHTML(ehAgenda ? lst.slice().sort(porDataHora) : lst, h, ocultar, { info, recolher: `${sec.id}|${nomeG || ''}`, marcaAtivo: true, mover: ehAgenda ? false : undefined });
    if (lst.length && n === 0) html += vazio('Tudo concluído aqui', 'task_alt', `${plural(nf || topoG.length, 'item está', 'itens estão')} em <a href="#/concluidos">Concluídos</a>.`);
    else if (!lst.length) html += vazio('Nada por aqui ainda', inf.icone, 'Escreva abaixo e tecle Enter para adicionar o primeiro item.');
    html += lh;
    html += addRapido(`s${sec.id}|${nomeG || ''}`, sec.id, nomeG, ideia ? 'Anotar uma ideia e teclar Enter' : 'Adicionar item e teclar Enter');
    html += `</section>`;
    gi++;
  }
  return html + `</div>`;
}

/** Seção de Projetos: cada projeto é um card (não é tarefa); as atividades dentro dele são as tarefas, com subtópicos em vários níveis. */
function paginaProjetos(sec, info, h, ocultar) {
  const inf = info[sec.id];
  const itens = itensDaSecao(sec.id);
  const nomes = projetosDe(sec.id);
  const semProj = itens.filter((i) => !i.subsecao);
  const tudo = itens.length, feitos = itens.filter((i) => i.feito).length;
  const pct = tudo ? feitos / tudo : 0;
  const chips = [`<span class="pill p-sec" style="--c:${inf.cor}"><b class="dot"></b>${esc(inf.rotulo)}</span>`, `<span class="pill p-neutral">${plural(nomes.length, 'projeto', 'projetos')}</span>`];
  let html = `<div class="pagina"><div class="sh sh-faixa" style="--c:${inf.cor}"><div class="sh-l"><div class="sh-ic">${mi(inf.icone)}</div><div><h1>${esc(sec.nome)}</h1>`
    + (sec.descricao ? `<p>${esc(sec.descricao[0].toUpperCase() + sec.descricao.slice(1))}</p>` : '')
    + `<div class="chips">${chips.join('')}</div></div></div><div class="sh-r">${anel(pct, 72, 7, inf.cor, `${Math.round(pct * 100)}%`, `${feitos} de ${tudo}`)}</div></div>`;
  html += `<div class="acoes"><button class="btn primary" data-act="novo-projeto" data-sec="${sec.id}">${mi('create_new_folder')}Novo projeto</button>`
    + `<button class="btn" data-act="novo" data-sec="${sec.id}"${nomes.length ? ` data-sub="${esc(nomes[0])}"` : ''}>${mi('add')}Nova atividade</button>`
    + `<button class="btn" data-act="editar-secao" data-sec="${sec.id}">${mi('edit')}Editar seção</button></div>`;
  if (!nomes.length && !semProj.length) {
    html += `<section class="card">${vazio('Nenhum projeto ainda', 'folder_open', 'Toque em Novo projeto. Dentro dele, cada atividade é uma tarefa, e pode ter subtópicos.')}</section>`;
  }
  const card = (nomeP) => {
    const lst = itens.filter((i) => (i.subsecao || null) === nomeP);
    const tot = lst.length, fe = lst.filter((i) => i.feito).length;
    const chP = `p:${sec.id}|${nomeP || ''}`;
    let c = `<section class="card card-projeto${classeDobra(chP)}" data-proj="${esc(nomeP || '')}" data-sec="${sec.id}">`
      + `<div class="gh" data-act="dobrar" data-dobra="${esc(chP)}"><div class="gh-t">${mi('folder_open', 'inl')} ${esc(nomeP || 'Sem projeto')}</div><div class="gh-r">`
      + (tot ? `<span class="count${fe === tot ? ' c-ok' : ''}">${fe}/${tot}</span>` : '')
      + (nomeP ? `<button class="ib" data-act="editar-projeto" data-sec="${sec.id}" data-proj="${esc(nomeP)}" title="Concluir, renomear ou excluir o projeto">${mi('more_horiz')}</button>` : '')
      + `${botaoDobra(chP, nomeP || 'Sem projeto')}</div></div>`
      + (tot ? barra(fe / tot, inf.cor) : '');
    const [lh, n, nf] = listaHTML(lst, h, ocultar, { info, recolher: `${sec.id}|${nomeP || ''}`, marcaAtivo: true, niveis: true });
    if (tot && n === 0) c += vazio('Tudo concluído neste projeto', 'task_alt', `${plural(nf || tot, 'atividade está', 'atividades estão')} em <a href="#/concluidos">Concluídos</a>.`);
    else if (!tot) c += vazio('Projeto sem atividades ainda', 'folder_open', 'Escreva abaixo e tecle Enter para adicionar a primeira atividade.');
    c += lh + addRapido(`p${sec.id}|${nomeP || ''}`, sec.id, nomeP, 'Adicionar atividade e teclar Enter') + `</section>`;
    return c;
  };
  for (const nm of nomes) html += card(nm);
  if (semProj.length) html += card(null);
  return html + `</div>`;
}

function dialogoProjeto(secId, nomeAtual) {
  const qtd = nomeAtual ? itensDaSecao(secId).filter((i) => i.subsecao === nomeAtual).length : 0;
  const corpo = `<label class="campo"><span>Nome do projeto<i class="obg" aria-hidden="true"></i><span class="sr-only">(obrigatório)</span></span><input type="text" name="nome" value="${esc(nomeAtual || '')}" placeholder="Ex.: Site do portfólio" autocomplete="off" enterkeyhint="done" autofocus></label>
    <div class="erro" hidden></div>
    <div class="confirma" hidden></div>
    ${nomeAtual ? `<button type="button" class="btn btn-concluir" data-r="concluir">${mi('task_alt')}Concluir projeto</button>` : ''}
    <div class="dlg-foot${nomeAtual ? '' : ' dir'}">${nomeAtual ? `<button type="button" class="btn perigo-t" data-r="excluir">${mi('delete')}Excluir</button>` : ''}<button type="submit" class="btn primary">${mi('check')}${nomeAtual ? 'Salvar' : 'Criar projeto'}</button></div>`;
  abrirDialogo(nomeAtual ? 'Projeto' : 'Novo projeto', nomeAtual ? 'folder_open' : 'create_new_folder', corpo, (f) => {
    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      const box = f.querySelector('.confirma');
      if (b.dataset.r === 'excluir') {
        box.hidden = false;
        box.innerHTML = qtd
          ? `<div class="dlg-danger">${mi('warning')}<div><b>Este projeto tem ${plural(qtd, 'atividade', 'atividades')}.</b><span>Mova ou exclua as atividades antes de excluir o projeto.</span></div></div><div class="dlg-foot dir"><button type="button" class="btn" data-r="cancelar">Entendi</button></div>`
          : `<div class="dlg-danger">${mi('warning')}<div><b>Excluir o projeto ${esc(nomeAtual)}?</b><span>Ele está vazio.</span></div></div><div class="dlg-foot dir"><button type="button" class="btn" data-r="cancelar">Cancelar</button><button type="button" class="btn primary perigo" data-r="excluir-sim">${mi('delete')}Sim, excluir</button></div>`;
      } else if (b.dataset.r === 'concluir') {
        const ab = itensDaSecao(secId).filter((i) => i.subsecao === nomeAtual && !i.feito);
        const nTopo = ab.filter((i) => !i.paiK).length, nSub = ab.length - nTopo;
        const txtAb = !qtd ? 'O projeto está vazio.' : !ab.length ? 'Todas as atividades já estão concluídas.'
          : `${plural(nTopo || ab.length, 'atividade aberta vai', 'atividades abertas vão')} para Concluídos${nTopo && nSub ? `, com ${plural(nSub, 'subtópico', 'subtópicos')}` : ''}.`;
        box.hidden = false;
        box.innerHTML = `<div class="dlg-ok">${mi('task_alt')}<div><b>Concluir o projeto ${esc(nomeAtual)}?</b><span>${txtAb} O projeto sai desta seção.</span></div></div>`
          + `<div class="dlg-foot dir"><button type="button" class="btn" data-r="cancelar">Cancelar</button><button type="button" class="btn primary" data-r="concluir-sim">${mi('task_alt')}Sim, concluir</button></div>`;
        box.querySelector('[data-r="concluir-sim"]').focus();
      } else if (b.dataset.r === 'concluir-sim') {
        const desfazeres = [];
        const abertas = itensDaSecao(secId).filter((i) => i.subsecao === nomeAtual && !i.feito);
        // começa pelos de cima: concluir um item conclui os subtópicos dele
        for (const it of abertas) if (!it.feito) desfazeres.push(alternarFeito(it, true));
        marcarProjetoConcluido(secId, nomeAtual, true);
        fecharDialogo(); desenhar();
        toast(`Projeto concluído: ${nomeAtual}`, 'task_alt', 6000, { rotulo: 'Desfazer', fn: () => { for (const d of desfazeres.reverse()) d(); marcarProjetoConcluido(secId, nomeAtual, false); desenhar(); } });
      } else if (b.dataset.r === 'cancelar') { box.hidden = true; box.innerHTML = ''; }
      else if (b.dataset.r === 'excluir-sim') {
        salvarProjetos(secId, projetosTodos(secId).filter((x) => x !== nomeAtual));
        marcarProjetoConcluido(secId, nomeAtual, false);
        fecharDialogo(); toast('Projeto excluído.', 'delete'); desenhar();
      }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const erro = f.querySelector('.erro');
      const nome = f.elements.nome.value.trim().replace(/\s+/g, ' ');
      if (!nome) { erro.hidden = false; erro.textContent = 'Dê um nome ao projeto.'; return; }
      const lista = projetosTodos(secId);
      if (nome !== nomeAtual && lista.includes(nome)) { erro.hidden = false; erro.textContent = projetosConcluidos(secId).includes(nome) && !projetosDe(secId).includes(nome) ? 'Já existe um projeto concluído com esse nome. Escolha outro.' : 'Já existe um projeto com esse nome.'; return; }
      if (nomeAtual) {
        if (nome !== nomeAtual) {
          for (const it of itensDaSecao(secId).filter((i) => i.subsecao === nomeAtual)) atualizarItem(it, { subsecao: nome });
          salvarProjetos(secId, lista.map((x) => (x === nomeAtual ? nome : x)));
        }
        toast('Projeto atualizado.', 'folder_open');
      } else { salvarProjetos(secId, lista.concat(nome)); toast(`Projeto criado: ${nome}`, 'create_new_folder'); }
      fecharDialogo(); desenhar();
    });
  });
}

/** Concluídos separados por quando foram feitos: hoje, resto da semana, resto do mês, resto do ano, antes. */
function concluidosPorBloco(h) {
  const hIso = iso(h), sIso = iso(segundaDaSemana(h));
  const mIso = `${h.getFullYear()}-${pad(h.getMonth() + 1)}-01`, aIso = `${h.getFullYear()}-01-01`;
  const b = { dia: [], semana: [], mes: [], ano: [], antes: [] };
  for (const it of S.itens) {
    if (!it.feito) continue;
    const d = String(it.feito_em || '').slice(0, 10);
    if (!d) b.antes.push(it);
    else if (d >= hIso) b.dia.push(it);
    else if (d >= sIso) b.semana.push(it);
    else if (d >= mIso) b.mes.push(it);
    else if (d >= aIso) b.ano.push(it);
    else b.antes.push(it);
  }
  const recente = (x, y) => String(y.feito_em || '').localeCompare(String(x.feito_em || '')) || idOrdem(y) - idOrdem(x);
  for (const k of Object.keys(b)) b[k].sort(recente);
  b.semanaTotal = b.dia.length + b.semana.length;
  // totais do mês e do ano inteiros (os blocos abaixo não repetem itens, então "Este ano" sozinho mostra só os meses anteriores)
  b.mesTotal = 0; b.anoTotal = 0;
  for (const it of S.itens) {
    if (!it.feito) continue;
    const d = String(it.feito_em || '').slice(0, 10);
    if (d >= aIso && d <= hIso) { b.anoTotal++; if (d >= mIso) b.mesTotal++; }
  }
  return b;
}

function quandoFeito(it, h) {
  const v = String(it.feito_em || '');
  const d = paraData(v.slice(0, 10));
  if (!d) return '';
  const hr = v.length >= 16 ? v.slice(11, 16) : '';
  const n = difDias(h, d);
  const antigo = d < new Date(h.getFullYear(), h.getMonth(), 1);
  const dia = n === 0 ? 'hoje' : n === 1 ? 'ontem' : `${DIAS_CURTOS[diaSemana(d)]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}${antigo ? '/' + String(d.getFullYear()).slice(2) : ''}`;
  return hr && n <= 1 ? `${dia} às ${hr}` : dia;
}

function paginaConcluidos(info, h) {
  const b = concluidosPorBloco(h);
  const cor = '#10B981';
  const seg = segundaDaSemana(h);
  let html = `<div class="pagina"><div class="sh sh-faixa" style="--c:${cor}"><div class="sh-l"><div class="sh-ic">${mi('task_alt')}</div><div><h1>Concluídos</h1><p>O que você já terminou</p>`
    + `<div class="chips"><span class="pill p-neutral">${b.dia.length} hoje</span><span class="pill p-neutral">${b.semanaTotal} nesta semana</span>`
    + `<span class="pill p-neutral">${b.mesTotal} em ${MESES[h.getMonth()]}</span><span class="pill p-neutral">${b.anoTotal} em ${h.getFullYear()}</span></div></div></div>`
    + `<div class="sh-r c-total"><b>${b.anoTotal}</b><small>no ano</small></div></div>`;
  const linha = (it) => {
    const inf = info[it.secao_id];
    const pai = it.paiK ? porK.get(it.paiK) : null;
    const partes = [`<span class="pill p-ok">${mi('check')}${esc(quandoFeito(it, h))}</span>`];
    for (const e of etqsDe(it)) partes.push(pilulaEtq(e));
    if (inf) partes.push(`<span class="pill p-sec" style="--c:${inf.cor}"><b class="dot"></b>${esc(rotuloCurto((secao(it.secao_id) || {}).nome))}</span>`);
    if (pai) partes.push(`<span class="pill p-neutral">${mi('subdirectory_arrow_right')}${esc(pai.titulo.slice(0, 40))}${pai.titulo.length > 40 ? '…' : ''}</span>`);
    return `<div class="row row-c" data-k="${it._k}"><span class="c-ic" aria-hidden="true">${mi('check_circle')}</span>`
      + `<div class="it" data-act="editar"><div class="it-t">${esc(it.titulo)}</div><div class="it-m">${partes.join('')}</div></div>`
      + `<div class="acts"><button class="ib" data-act="editar" title="Abrir, reabrir ou excluir">${mi('more_horiz')}</button></div></div>`;
  };
  const blocos = [
    ['dia', 'Hoje', `${DIAS[diaSemana(h)]}, ${pad(h.getDate())}/${pad(h.getMonth() + 1)}`],
    ['semana', 'Esta semana', `de Segunda, ${pad(seg.getDate())}/${pad(seg.getMonth() + 1)}, até ontem`],
    ['mes', 'Este mês', `${MESES[h.getMonth()]}, antes desta semana`],
    ['ano', 'Este ano', `${h.getFullYear()}, antes de ${MESES[h.getMonth()]}`],
    ['antes', 'Anos anteriores', `antes de ${h.getFullYear()}`],
  ];
  for (const [k, titulo, sub] of blocos) {
    const lst = b[k];
    if (k === 'antes' && !lst.length) continue;
    const aberto = S.blocos.has(k);
    html += `<details class="card cbloco" data-bloco="${k}"${aberto ? ' open' : ''}><summary class="cb-h"><span class="mi cb-seta" aria-hidden="true">expand_more</span>`
      + `<div class="cb-t"><b>${titulo}</b><span>${esc(sub)}</span></div><span class="count${lst.length ? ' c-ok' : ''}">${lst.length}</span></summary>`
      + `<div class="cb-c">${lst.length ? lst.map(linha).join('') : `<div class="home-livre cb-vazio">Nada concluído ${k === 'dia' ? 'hoje ainda' : 'aqui'}.</div>`}</div></details>`;
  }
  return html + `</div>`;
}

/** Itens com data (dia ou só o mês) de todas as seções, separados por mês. */
function itensPorMes(h) {
  const mesH = isoMes(h);
  const atrasados = [], meses = new Map();
  for (const it of S.itens) {
    if (it.feito && !recemMarcados.has(it._k)) continue;
    const pp = paraPeriodo(it.data);
    if (pp) {
      if (h >= pp.fim) { if (!it.feito) atrasados.push(it); continue; }
      if (!meses.has(it.data)) meses.set(it.data, []);
      meses.get(it.data).push(it);
      continue;
    }
    const m = mesDoItem(it);
    if (!m) continue;
    const k = isoMes(m);
    const d = paraData(it.data);
    if (d ? d < h : k < mesH) { if (!it.feito) atrasados.push(it); continue; }
    if (k < mesH) continue;
    if (!meses.has(k)) meses.set(k, []);
    meses.get(k).push(it);
  }
  const porData = porDataHora;
  atrasados.sort(porData);
  for (const l of meses.values()) l.sort((a, b) => (paraData(a.data) ? 0 : 1) - (paraData(b.data) ? 0 : 1) || porData(a, b));
  return { atrasados, meses, chaves: [...meses.keys()].sort((a, b) => (chaveData(a) < chaveData(b) ? -1 : 1)) };
}
function secoesFuturo() {
  const porNome = S.secoes.filter((s) => semAcento(s.nome).includes('futuro'));
  return porNome.length ? porNome : S.secoes.filter((s) => s.tipo === 'ideias');
}
const S_MESES = new Map(); // blocos abertos ou fechados na tela Por mês
function paginaPorMes(info, h) {
  const base = itensPorMes(h);
  const futuros = secoesFuturo().map((s) => [s, ordenarItens(S.itens.filter((i) => i.secao_id === s.id && !mesDoItem(i) && (!i.feito || recemMarcados.has(i._k))))]);
  // botões de etiqueta: as que aparecem nesta tela
  const naTela = new Map();
  const contar = (i) => { for (const nome of etqsDe(i)) { const k = chaveEtq(nome); if (!naTela.has(k)) naTela.set(k, { nome, n: 0 }); naTela.get(k).n++; } };
  base.atrasados.forEach(contar); for (const l of base.meses.values()) l.forEach(contar); for (const [, l] of futuros) l.forEach(contar);
  if (S.filtroEtq && !naTela.has(chaveEtq(S.filtroEtq))) S.filtroEtq = null;
  const passa = (i) => !S.filtroEtq || temEtq(i, S.filtroEtq);
  const atrasados = base.atrasados.filter(passa);
  const meses = new Map([...base.meses].map(([k, l]) => [k, l.filter(passa)]).filter(([, l]) => l.length));
  const chaves = [...meses.keys()].sort((a, b) => (chaveData(a) < chaveData(b) ? -1 : 1));
  const mesH = isoMes(h), mesQV = isoMes(new Date(h.getFullYear(), h.getMonth() + 1, 1));
  const cor = '#6366F1';
  const nEste = (meses.get(mesH) || []).length;
  const nada = S.filtroEtq && !chaves.length && !atrasados.length && !futuros.some(([, l]) => l.some(passa));
  const nomeSec = (it) => rotuloCurto((secao(it.secao_id) || {}).nome);
  const linha = (it, semData) => linhaHTML(it, h, { mover: false, sub: false, semData, info: info[it.secao_id], nomeSecao: nomeSec(it), mostrarPai: true });
  let html = `<div class="pagina"><div class="sh sh-faixa" style="--c:${cor}"><div class="sh-l"><div class="sh-ic">${mi('calendar_month')}</div><div><h1>Por período</h1><p>Tudo com dia, mês, semestre ou ano marcado, de todas as seções. No fim, o que está sem data.</p>`
    + `<div class="chips"><span class="pill p-neutral">${nEste} este mês</span>${atrasados.length ? `<span class="pill p-danger">${plural(atrasados.length, 'atrasado', 'atrasados')}</span>` : ''}</div></div></div></div>`;
  const bloco = (k, titulo, sub, lst, corpo, abertoPadrao, perigo) => {
    const aberto = S_MESES.has(k) ? S_MESES.get(k) : abertoPadrao;
    return `<details class="card cbloco mbloco" data-mes="${k}"${aberto ? ' open' : ''}><summary class="cb-h"><span class="mi cb-seta" aria-hidden="true">expand_more</span>`
      + `<div class="cb-t"><b>${esc(titulo)}</b><span>${esc(sub)}</span></div><span class="count${perigo && lst.length ? ' c-danger' : ''}">${lst.length}</span></summary>`
      + `<div class="cb-c">${corpo}</div></details>`;
  };
  if (naTela.size) {
    const etqs = [...naTela.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    html += `<div class="filtro-etq" role="group" aria-label="Filtrar por etiqueta"><button class="fe${S.filtroEtq ? '' : ' on'}" data-act="filtro-etq" data-etq="" aria-pressed="${S.filtroEtq ? 'false' : 'true'}">Todas</button>`
      + etqs.map((e) => { const on = S.filtroEtq && chaveEtq(S.filtroEtq) === chaveEtq(e.nome); return `<button class="fe${on ? ' on' : ''}" style="${estiloEtq(e.nome)}" data-act="filtro-etq" data-etq="${esc(e.nome)}" aria-pressed="${on ? 'true' : 'false'}"><b class="dot"></b>${esc(e.nome)}<span>${e.n}</span></button>`; }).join('')
      + `</div>`;
  }
  if (!S.filtroEtq && !chaves.length && !atrasados.length) html += `<div class="banner">${mi('lightbulb')}<div><b>Para um item aparecer aqui,</b> dê a ele um dia ou só o mês: no ${mi('more_horiz', 'inl')} do item, ou escrevendo o mês no fim do texto, como “Renovar documento Janeiro”.</div></div>`;
  if (nada) html += `<section class="card">${vazio('Nada com essa etiqueta aqui', 'filter_alt_off', 'Os concluídos ficam em Concluídos.')}</section>`;
  if (atrasados.length) html += bloco('atrasados', 'Atrasados', 'Passou a data e ainda não foi concluído', atrasados, atrasados.map((it) => linha(it, false)).join(''), true, true);
  const todas = chaves.includes(mesH) || S.filtroEtq ? chaves : chaves.concat(mesH).sort((a, b) => (chaveData(a) < chaveData(b) ? -1 : 1));
  for (const k of todas) {
    const lst = meses.get(k) || [];
    const pk = paraPeriodo(k);
    if (pk) {
      const sub = pk.tipo === 'ano' ? 'O ano todo' : pk.n === 1 ? 'Janeiro a Junho' : 'Julho a Dezembro';
      html += bloco(k, nomePeriodo(pk), sub, lst, lst.map((it) => linha(it, false)).join(''), h >= pk.ini);
      continue;
    }
    const m = paraMes(k);
    const n = difMeses(m, h);
    const sub = `${m.getFullYear()} · ${n === 0 ? 'este mês' : n === 1 ? 'mês que vem' : `em ${n} meses`}`;
    let corpo = '';
    const comDia = lst.filter((i) => paraData(i.data)), semDia = lst.filter((i) => !paraData(i.data));
    corpo += comDia.map((it) => linha(it, false)).join('');
    if (semDia.length) corpo += (comDia.length ? `<div class="g-dia"><b>Sem dia marcado</b></div>` : '') + semDia.map((it) => linha(it, true)).join('');
    if (!lst.length) corpo = `<div class="home-livre cb-vazio">Nada marcado para ${MESES[m.getMonth()]}.</div>`;
    html += bloco(k, MESES[m.getMonth()], sub, lst, corpo, k === mesH || k === mesQV);
  }
  for (const [s, todosF] of futuros) {
    const lst = todosF.filter(passa);
    if (S.filtroEtq && !lst.length) continue;
    const corpo = lst.length ? lst.map((it) => linhaHTML(it, h, { mover: false, sub: false, info: info[s.id], mostrarPai: true })).join('')
      : `<div class="home-livre cb-vazio">Nada sem data em ${esc(s.nome)}.</div>`;
    html += bloco('futuro-' + s.id, s.nome, 'Sem data', lst, corpo, false);
  }
  return html + `</div>`;
}

function paginaBusca(termo, info, h, ocultar) {
  const alvo = semAcento(termo.trim().replace(/^#/, ''));
  const achados = ordenarItens(S.itens.filter((i) => semAcento(i.titulo).includes(alvo) || semAcento(i.notas).includes(alvo) || semAcento(i.subsecao).includes(alvo) || semAcento(i.etiqueta).includes(alvo)));
  let html = `<div class="pagina"><div class="sh" style="--c:var(--accent)"><div class="sh-l"><div class="sh-ic">${mi('search')}</div><div><h1>Resultados para “${esc(termo.trim())}”</h1><p>${plural(achados.length, 'item encontrado', 'itens encontrados')} em todas as seções</p></div></div></div>`;
  if (!achados.length) return html + `<section class="card">${vazio('Nada encontrado', 'search_off', 'Tente outra palavra ou limpe a busca.')}</section></div>`;
  for (const s of S.secoes) {
    const lst = achados.filter((i) => i.secao_id === s.id);
    if (!lst.length) continue;
    const inf = info[s.id];
    const [lh, n] = listaHTML(lst, h, ocultar, { mover: false, info });
    html += `<section class="card">${cabecalhoCard(s.nome, inf.icone, inf.cor, `<span class="count">${lst.length}</span>`)}${lh}${n ? '' : vazio('Só itens concluídos (ocultos)', 'visibility_off')}</section>`;
  }
  return html + `</div>`;
}

function paginaGerenciar(info) {
  let html = `<div class="pagina"><div class="sh" style="--c:var(--accent)"><div class="sh-l"><div class="sh-ic">${mi('dashboard_customize')}</div><div><h1>Gerenciar seções</h1><p>Crie, renomeie, reordene ou exclua as seções do painel.</p></div></div></div>`
    + `<div class="acoes"><button class="btn primary" data-act="nova-secao">${mi('add')}Nova seção</button></div><section class="card">`;
  const visiveis = S.secoes.filter(secaoVisivel);
  visiveis.forEach((s, idx) => {
    const inf = info[s.id];
    const [f, t] = progresso(s.id);
    const n = S.itens.filter((i) => i.secao_id === s.id).length;
    html += `<div class="srow" data-sec="${s.id}"><span class="alca" data-alca-sec aria-hidden="true" title="Arraste para mudar a ordem">${mi('drag_indicator')}</span><div class="sr"><span class="pr-ic lg" style="--c:${inf.cor}">${mi(inf.icone)}</span><div><div class="sr-t">${esc(s.nome)}</div>`
      + `<div class="sr-s"><span class="pill p-sec" style="--c:${inf.cor}"><b class="dot"></b>${esc(inf.rotulo)}</span><span>${plural(n, 'item', 'itens')}${s.tipo === 'ideias' ? '' : ` · ${f}/${t} concluídos`}</span>`
      + (s.descricao ? `<span class="sr-d">${esc(s.descricao)}</span>` : '') + `</div></div></div>`
      + `<div class="sacts"><button class="ib" data-act="sec-subir" title="Subir"${idx === 0 ? ' disabled' : ''}>${mi('keyboard_arrow_up')}</button>`
      + `<button class="ib" data-act="sec-descer" title="Descer"${idx === visiveis.length - 1 ? ' disabled' : ''}>${mi('keyboard_arrow_down')}</button>`
      + `<button class="ib" data-act="editar-secao" data-sec="${s.id}" title="Renomear / mudar tipo">${mi('edit')}</button>`
      + `<button class="ib" data-act="excluir-secao" data-sec="${s.id}" title="Excluir seção">${mi('delete')}</button></div></div>`;
  });
  if (!visiveis.length) html += vazio('Nenhuma seção ainda', 'create_new_folder', 'Crie a primeira em “Nova seção”.');
  html += `</section>`;
  return html + `</div>`;
}

function paginaEtiquetas() {
  const etqs = todasEtiquetas();
  let html = `<div class="pagina"><div class="sh" style="--c:var(--accent)"><div class="sh-l"><div class="sh-ic">${mi('sell')}</div><div><h1>Gerenciar etiquetas</h1><p>Toque numa etiqueta para trocar a cor, renomear ou remover.</p></div></div></div><section class="card">`;
  if (!etqs.length) html += vazio('Nenhuma etiqueta ainda', 'sell', 'Escolha uma no Novo item, ou escreva no texto, como “Mandar currículo #EDP”.');
  for (const e of etqs) {
    const p = paletaDaCor(corEtq(e.nome));
    html += `<button class="srow erow" data-act="editar-etq" data-etq="${esc(e.nome)}" title="Trocar a cor, renomear ou remover"><span class="sr"><span class="pill p-etq" style="${estiloEtq(e.nome)}"><span class="pt">${esc(e.nome)}</span></span><span class="sr-n">${plural(e.n, 'item', 'itens')}${p ? ` · ${p.nome}` : ''}</span></span>`
      + `<span class="ib" aria-hidden="true">${mi('edit')}</span></button>`;
  }
  return html + `</section></div>`;
}

// ------------------------------------------------------------------ Google Agenda (só leitura, direto do navegador)
// Nada da agenda vai para o Supabase. O acesso dura 1 hora; depois um toque em "Atualizar" pede de novo.
const G = { carregando: false, token: null, expira: 0, cliente: null, sincronizadoEm: null };
const G_MAPA = 'google_sync';
const G_ESCOPO = 'https://www.googleapis.com/auth/calendar.readonly';
const G_DIAS = 30; // a sincronização traz hoje e os próximos 30 dias (os dos próximos 7 entram sozinhos em Ativos agora)
const temGoogle = () => !!(googleId() || DEMO_ATIVO);
function botaoSync(classe) {
  const quando = G.sincronizadoEm ? `<span class="b-sync-q"> · ${hora(G.sincronizadoEm)}</span>` : '';
  return `<button class="${classe} b-sync" data-act="g-sync"${G.carregando ? ' disabled' : ''}>${G.carregando ? '<span class="spin"></span>Sincronizando…' : mi('sync') + 'Sincronizar com o Google' + quando}</button>`;
}
const googleId = () => ((window.PAINEL_CONFIG || {}).GOOGLE_CLIENT_ID || '').trim();
const googleLigado = () => lerLocal('painel_google', '') === '1';
(function lerTokenGuardado() {
  try {
    const t = JSON.parse(sessionStorage.getItem('painel_google_token') || 'null');
    if (t && t.expira > Date.now() + 60000) { G.token = t.token; G.expira = t.expira; }
  } catch (e) { /* sem armazenamento */ }
})();

function carregarScriptGoogle() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  return new Promise((ok, erro) => {
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client';
    sc.async = true;
    sc.onload = () => ok();
    sc.onerror = () => erro(new Error('Não consegui carregar o login do Google.'));
    document.head.appendChild(sc);
  });
}

// o script do Google é carregado quando o cartão aparece, para o toque em "Conectar" abrir a janela na hora
// (o Safari do iPhone bloqueia a janela se ela abrir depois de uma espera)
function prepararGoogle() {
  if (G.cliente || G.preparando || DEMO_ATIVO || !googleId()) return;
  G.preparando = true;
  carregarScriptGoogle().then(criarClienteGoogle).catch(() => { G.erroScript = true; }).finally(() => { G.preparando = false; });
}
function criarClienteGoogle() {
  if (G.cliente || !(window.google && window.google.accounts && window.google.accounts.oauth2)) return;
  G.cliente = window.google.accounts.oauth2.initTokenClient({
      client_id: googleId(), scope: G_ESCOPO,
    callback: (r) => {
        if (!r || r.error || !r.access_token) { G.carregando = false; toast(r && r.error === 'access_denied' ? 'Você não liberou o acesso à agenda.' : 'O Google não liberou o acesso agora.', 'error', 6000); desenhar(); return; }
        G.token = r.access_token; G.expira = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        try { sessionStorage.setItem('painel_google_token', JSON.stringify({ token: G.token, expira: G.expira })); } catch (e) { /* sem armazenamento */ }
        gravarLocal('painel_google', '1');
        sincronizarGoogle();
      },
      error_callback: () => { G.carregando = false; toast('A janela do Google foi fechada ou bloqueada.', 'error', 6000); desenhar(); },
  });
}

/** Toque em "Sincronizar": com acesso aberto, sincroniza; sem, abre a janelinha do Google na hora (sem esperar nada antes). */
function tocarSync() {
  if (G.carregando) return;
  if (G.token && G.expira > Date.now() + 30000) { sincronizarGoogle(); return; }
  if (DEMO_ATIVO) { gravarLocal('painel_google', '1'); G.token = 'demo'; G.expira = Date.now() + 3600e3; sincronizarGoogle(); return; }
  if (!G.cliente) {
    if (G.erroScript) toast('Não consegui carregar o login do Google. Confira a internet e recarregue.', 'error', 6000);
    else toast('Carregando o Google… toque de novo em um instante.', 'sync');
    prepararGoogle();
    return;
  }
  G.carregando = true;
  G.cliente.requestAccessToken({ prompt: googleLigado() ? '' : 'consent' });
  desenhar();
}

async function gGet(caminho) {
  const r = await fetch('https://www.googleapis.com/calendar/v3/' + caminho, { headers: { Authorization: 'Bearer ' + G.token } });
  if (r.status === 401) { G.token = null; G.expira = 0; try { sessionStorage.removeItem('painel_google_token'); } catch (e) { /* sem armazenamento */ } throw new Error('expirou'); }
  if (!r.ok) throw new Error('Google respondeu ' + r.status);
  return r.json();
}

/** Lê as agendas marcadas na conta e os eventos de hoje até G_DIAS dias. Devolve { eventos, falhas }. */
async function lerEventosGoogle() {
  // só a agenda principal: feriados, datas comemorativas e outras agendas assinadas ficam de fora
  if (DEMO_ATIVO) return { eventos: window.PainelDemo.eventosGoogle().filter((e) => e.id.startsWith('demo|')), falhas: 0, principal: 'demo' };
  const ini = hoje(), fim = somaDias(ini, G_DIAS + 1);
  const lista = await gGet('users/me/calendarList?minAccessRole=reader&maxResults=50');
  const agendas = (lista.items || []).filter((c) => c.primary);
  if (!agendas.length) throw new Error('sem agenda principal');
  let falhas = 0;
  const partes = await Promise.all(agendas.map((c) =>
    gGet(`calendars/${encodeURIComponent(c.id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(ini.toISOString())}&timeMax=${encodeURIComponent(fim.toISOString())}`)
      .then((r) => (r.items || []).filter((e) => e.status !== 'cancelled' && e.start && e.eventType !== 'workingLocation').map((e) => ({
        id: `${c.id}|${e.id}`,
        titulo: String(e.summary || '(sem título)').trim(),
        inicio: e.start.dateTime || e.start.date,
        fim: e.end && (e.end.dateTime || e.end.date),
        diaInteiro: !!(e.start.date && !e.start.dateTime),
      })))
      .catch((e) => { if (e.message === 'expirou') throw e; falhas++; return []; })));
  return { eventos: [].concat(...partes), falhas, principal: agendas[0].id };
}

/** Traz os eventos do Google para a seção Agenda: cria o que é novo, atualiza o que mudou e tira o que sumiu. */
async function sincronizarGoogle() {
  const secAg = S.secoes.find((x) => x.tipo === 'agenda');
  if (!secAg) { G.carregando = false; toast('Crie uma seção do tipo Agenda para sincronizar.', 'info', 6000); desenhar(); return; }
  if (!G.token || G.expira < Date.now()) { G.token = null; G.carregando = false; desenhar(); return; }
  G.carregando = true; desenhar();
  let res;
  try { res = await lerEventosGoogle(); } catch (e) {
    G.carregando = false;
    toast(e.message === 'expirou' ? 'O acesso ao Google expirou. Toque em Sincronizar de novo.' : 'Não consegui ler a agenda do Google agora.', 'error', 7000);
    desenhar(); return;
  }
  const h = hoje(), hIso = iso(h), fIso = iso(somaDias(h, G_DIAS));
  const mapa = S.gmapa; // id do evento -> _k do item
  const vistos = new Set();
  let novos = 0, mudou = 0, tirados = 0;
  for (const ev of res.eventos) {
    const dEv = diaDoEvento(ev);
    const d = dEv < h ? h : dEv; // começou antes e ainda está acontecendo: fica em hoje
    if (ev.diaInteiro && dEv < h) { const f = paraData(ev.fim); if (f && f <= h) continue; }
    const data = iso(d);
    if (data > fIso) continue;
    const titulo = ev.diaInteiro || dEv < h ? ev.titulo : `${hora(ev.inicio)} ${ev.titulo}`;
    vistos.add(ev.id);
    const it = mapa[ev.id] ? porK.get(mapa[ev.id]) : null;
    if (it && S.itens.includes(it)) {
      if (it.titulo !== titulo || (it.data || '').slice(0, 10) !== data) { atualizarItem(it, { titulo, data }); mudou++; }
    } else {
      const novo = criarItem(secAg.id, titulo, { data });
      mapa[ev.id] = novo._k; novos++;
    }
  }
  let feriados = 0;
  for (const [id, k] of Object.entries(mapa)) {
    if (vistos.has(id)) continue;
    const it = porK.get(k);
    if (!it || !S.itens.includes(it)) { delete mapa[id]; continue; }
    // veio de outra agenda (feriados, datas comemorativas...): sai do painel, mesmo marcado ou passado
    if (res.principal && !id.startsWith(res.principal + '|')) { excluirItem(it); delete mapa[id]; feriados++; continue; }
    const dd = paraData(it.data);
    if (!dd) { delete mapa[id]; continue; } // passou a ser "só o mês" ou ficou sem data: não é mais da sincronização
    const dia = iso(dd);
    if (dia < hIso) { delete mapa[id]; continue; } // já passou: fica como está
    // sumiu do Google (apagado ou mudou para depois dos 30 dias): sai daqui, a não ser que já esteja concluído
    if (!res.falhas && !it.feito && dia <= fIso) { excluirItem(it); delete mapa[id]; tirados++; }
  }
  salvarMapaGoogle();
  G.carregando = false; G.sincronizadoEm = new Date().toISOString();
  const partes = [];
  if (novos) partes.push(plural(novos, 'novo', 'novos'));
  if (mudou) partes.push(plural(mudou, 'atualizado', 'atualizados'));
  if (tirados) partes.push(plural(tirados, 'removido', 'removidos'));
  if (feriados) partes.push(`${plural(feriados, 'feriado ou data comemorativa removido', 'feriados e datas comemorativas removidos')}`);
  toast(partes.length ? `Agenda sincronizada: ${partes.join(', ')}.` : 'A agenda já estava em dia com o Google.', 'event_available', 5000);
  if (res.falhas) setTimeout(() => toast(`${plural(res.falhas, 'agenda do Google não carregou', 'agendas do Google não carregaram')}. Nada foi removido.`, 'error', 7000), 5200);
  desenhar();
}

function salvarMapaGoogle() {
  salvarMeta(G_MAPA, () => {
    const o = {};
    for (const [id, k] of Object.entries(S.gmapa)) { const it = porK.get(k); if (it && it.id > 0) o[id] = it.id; }
    return JSON.stringify(o);
  });
}

// data só (dia inteiro) vira meia-noite local; data com hora usa o fuso que vem do Google
function paraInstante(ev) { return ev.diaInteiro ? (paraData(ev.inicio) || new Date(0)).getTime() : new Date(ev.inicio).getTime(); }
function diaDoEvento(ev) { const d = ev.diaInteiro ? paraData(ev.inicio) : new Date(ev.inicio); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
const hora = (s) => { const d = new Date(s); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// ------------------------------------------------------------------ moldura (barra lateral, topo do celular)
function navBtn(pag, icone, rotulo, cor, cont) {
  const ativo = S.pagina === pag && !S.busca;
  return `<a class="nav${ativo ? ' on' : ''}" href="#/${pag === 'visao' ? '' : pag}" data-nav="${pag}">${mi(icone)}${cor ? '' : ''}<span class="nav-t">${esc(rotulo)}</span>${cont != null ? `<span class="nav-c">${cont}</span>` : ''}</a>`;
}

function moldura() {
  return `<div class="layout">
<aside class="lateral" id="lateral">
  <div class="brand"><div class="logo">${mi('dashboard')}</div><div><div class="brand-t">Painel</div><div class="brand-s" data-salvando>Organização pessoal</div></div>
    <button class="ib so-cel fechar-lat" data-act="fechar-lateral" title="Fechar">${mi('close')}</button></div>
  <label class="busca">${mi('search')}<input type="search" id="busca" placeholder="Buscar itens…" autocomplete="off"></label>
  <nav id="nav"></nav>
  <div class="sb-bottom">
    <button class="btn primary largo" data-act="novo">${mi('add')}Novo item</button>
    <label class="toggle"><input type="checkbox" id="ocultar"><span class="tg"></span>Ocultar concluídos</label>
    <div class="seg" role="radiogroup" aria-label="Tema">
      <button role="radio" data-tema="claro">${mi('light_mode')}Claro</button>
      <button role="radio" data-tema="escuro">${mi('dark_mode')}Escuro</button>
    </div>
    <button class="link-btn sair" data-act="sair">${mi('logout')}Sair</button>
  </div>
</aside>
<div class="fundo-lat" data-act="fechar-lateral"></div>
<div class="principal">
  <header class="topo-cel">
    <button class="ib grande" data-act="abrir-lateral" title="Menu">${mi('menu')}</button>
    <div class="logo">${mi('dashboard')}</div><div class="topo-t">Painel</div>
    <span class="topo-sv" data-salvando></span>
    <button class="ib grande" data-act="tema" title="Trocar tema" id="btn-tema"></button>
  </header>
  <nav class="pilulas" id="pilulas"></nav>
  <main id="main"></main>
</div>
<button class="fab" data-act="novo" title="Novo item">${mi('add')}</button>
</div>`;
}

function desenharNav(info) {
  let n = `<div class="nav-h">Navegação</div>` + navBtn('visao', 'space_dashboard', 'Início') + `<div class="nav-h">Seções</div>`;
  let p = navBtn('visao', 'space_dashboard', 'Início');
  for (const s of S.secoes.filter(secaoVisivel)) {
    const [f, t] = progresso(s.id);
    n += navBtn(String(s.id), info[s.id].icone, s.nome, info[s.id].cor, s.tipo === 'ideias' ? t : `${f}/${t}`);
    p += navBtn(String(s.id), info[s.id].icone, rotuloCurto(s.nome));
  }
  const nSem = concluidosPorBloco(hoje()).semanaTotal;
  const nMes = (itensPorMes(hoje()).meses.get(isoMes(hoje())) || []).filter((i) => !i.feito).length;
  n += `<div class="nav-sep"></div>` + navBtn('meses', 'calendar_month', 'Por período', null, nMes || null) + navBtn('concluidos', 'task_alt', 'Concluídos', null, nSem || null) + navBtn('secoes', 'dashboard_customize', 'Gerenciar seções') + (S.colEtq ? navBtn('etiquetas', 'sell', 'Gerenciar etiquetas') : '');
  p += navBtn('meses', 'calendar_month', 'Por período') + navBtn('concluidos', 'task_alt', 'Concluídos');
  const nav = document.getElementById('nav'), pil = document.getElementById('pilulas');
  nav.innerHTML = n;
  pil.innerHTML = p;
  // cor do ícone de cada seção
  for (const box of [nav, pil]) box.querySelectorAll('[data-nav]').forEach((a) => {
    const id = +a.dataset.nav;
    if (info[id]) a.querySelector('.mi').style.color = info[id].cor;
  });
  const on = pil.querySelector('.on');
  if (on) requestAnimationFrame(() => { pil.scrollLeft = Math.max(0, on.offsetLeft - (pil.clientWidth - on.offsetWidth) / 2); });
}

function desenhar() {
  if (!S.pronto) return;
  const info = infoSecoes();
  const h = hoje();
  const ids = new Set(S.secoes.filter(secaoVisivel).map((s) => String(s.id)));
  if (!ids.has(S.pagina) && !['visao', 'secoes', 'concluidos', 'meses'].concat(S.colEtq ? ['etiquetas'] : []).includes(S.pagina)) {
    S.pagina = 'visao';
    if (/^#\/\d+$/.test(location.hash)) history.replaceState(null, '', '#/'); // endereço antigo de uma seção escondida ou apagada
  }
  desenharNav(info);
  // guarda o campo em uso (adicionar rápido) para continuar digitando depois de desenhar
  const ativo = document.activeElement;
  const qa = ativo && ativo.dataset ? ativo.dataset.qa : null;
  const main = document.getElementById('main');
  const rascunhos = {};
  main.querySelectorAll('[data-qa]').forEach((e) => { if (e.value) rascunhos[e.dataset.qa] = e.value; });
  const rolagem = window.scrollY;
  let html;
  if (S.busca.trim()) html = paginaBusca(S.busca, info, h, S.ocultar);
  else if (S.pagina === 'visao') html = paginaInicio(info, h, S.ocultar);
  else if (S.pagina === 'secoes') html = paginaGerenciar(info);
  else if (S.pagina === 'etiquetas') html = paginaEtiquetas();
  else if (S.pagina === 'concluidos') html = paginaConcluidos(info, h);
  else if (S.pagina === 'meses') html = paginaPorMes(info, h);
  else html = paginaSecao(secao(+S.pagina), info, h, S.ocultar);
  main.innerHTML = html;
  main.querySelectorAll('[data-qa]').forEach((e) => {
    if (rascunhos[e.dataset.qa] != null) e.value = rascunhos[e.dataset.qa];
    if (qa != null && e.dataset.qa === qa) e.focus({ preventScroll: true });
  });
  destaque = 0; acabouDeMarcar = 0;
  window.scrollTo(0, rolagem);
  document.getElementById('ocultar').checked = S.ocultar;
  document.querySelectorAll('.seg [data-tema]').forEach((b) => b.setAttribute('aria-checked', b.dataset.tema === S.tema ? 'true' : 'false'));
  document.getElementById('btn-tema').innerHTML = mi(S.tema === 'claro' ? 'dark_mode' : 'light_mode');
  const tit = S.busca.trim() ? 'Busca' : S.pagina === 'visao' ? 'Painel' : S.pagina === 'secoes' ? 'Gerenciar seções' : S.pagina === 'etiquetas' ? 'Gerenciar etiquetas' : S.pagina === 'concluidos' ? 'Concluídos' : S.pagina === 'meses' ? 'Por período' : rotuloCurto((secao(+S.pagina) || {}).nome || 'Painel');
  document.querySelector('.topo-t').textContent = tit;
  document.title = tit === 'Painel' ? 'Painel' : `${tit} · Painel`;
  marcarSalvando();
}

// ------------------------------------------------------------------ navegação
function lerRota() {
  const r = location.hash.replace(/^#\/?/, '');
  S.pagina = r === '' ? 'visao' : r;
}
window.addEventListener('hashchange', () => {
  lerRota();
  recemMarcados.clear();
  S.busca = '';
  const b = document.getElementById('busca');
  if (b) b.value = '';
  fecharLateral();
  desenhar();
  window.scrollTo(0, 0);
});
function abrirLateral() { if (!document.body.classList.contains('lat-aberta')) { document.body.classList.add('lat-aberta'); empilhar('lat'); } }
function fecharLateral(doVoltar) {
  if (!document.body.classList.contains('lat-aberta')) return;
  document.body.classList.remove('lat-aberta');
  if (doVoltar !== true) desempilharSemVoltar('lat');
}
// tira a entrada do histórico sem disparar navegação (o próximo "voltar" funciona normal)
function desempilharSemVoltar(tipo) {
  try { if (!ignorarPop && history.state && history.state.painel === tipo) { ignorarPop = true; history.back(); } } catch (e) { /* sem histórico */ }
}
let ignorarPop = false;

function aplicarTema(t) {
  S.tema = t === 'escuro' ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = S.tema;
  gravarLocal('painel_tema', S.tema);
  const meta = document.getElementById('cor-tema');
  if (meta) meta.setAttribute('content', S.tema === 'escuro' ? '#1A1714' : '#F6F1E8');
}

// ------------------------------------------------------------------ avisos (toast)
function toast(msg, icone, ms, acao) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (icone === 'error' ? ' t-err' : '');
  el.innerHTML = mi(icone || 'check_circle') + `<span>${esc(msg)}</span>` + (acao ? `<button class="link-btn">${esc(acao.rotulo)}</button>` : '');
  const sair = () => { if (!el.isConnected || el.classList.contains('saindo')) return; if (animar()) { el.classList.add('saindo'); setTimeout(() => el.remove(), 180); } else el.remove(); };
  if (acao) el.querySelector('button').addEventListener('click', () => { sair(); acao.fn(); });
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(sair, ms || 2600);
}

// ------------------------------------------------------------------ diálogos
const dlg = () => document.getElementById('dlg');
let aoFechar = null;
function abrirDialogo(titulo, icone, corpo, montar) {
  const d = dlg();
  vezDialogo++;
  if (!d.open) {
    // menu aberto no celular: a folha toma o lugar dele no histórico (um "voltar" fecha a folha)
    if (document.body.classList.contains('lat-aberta')) {
      document.body.classList.remove('lat-aberta');
      try { if (history.state && history.state.painel === 'lat') history.replaceState({ painel: 'dlg' }, '', location.href); else empilhar('dlg'); } catch (e) { /* sem histórico */ }
    } else empilhar('dlg');
  }
  d.classList.remove('fechando');
  d.innerHTML = `<form method="dialog" class="dlg-box" novalidate><div class="dlg-h">${mi(icone)}<h2>${esc(titulo)}</h2><button type="button" class="ib" data-fechar title="Fechar">${mi('close')}</button></div><div class="dlg-c">${corpo}</div></form>`;
  if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  const form = d.querySelector('form');
  const bloquear = (e) => { if (d.classList.contains('fechando')) { e.preventDefault(); e.stopImmediatePropagation(); } };
  form.addEventListener('submit', bloquear, true);
  form.addEventListener('click', bloquear, true);
  d.querySelector('[data-fechar]').addEventListener('click', fecharDialogo);
  if (montar) montar(form);
  const noPc = window.matchMedia && window.matchMedia('(hover: hover) and (min-width: 769px)').matches;
  const primeiro = form.querySelector(noPc ? '[autofocus], [data-foco-pc]' : '[autofocus]');
  if (primeiro) primeiro.focus();
}
let vezDialogo = 0;
// "Voltar" do celular: cada folha ou menu aberto ganha uma entrada no histórico
function empilhar(tipo) { try { history.pushState({ painel: tipo }, '', location.href); } catch (e) { /* sem histórico */ } }
window.addEventListener('popstate', () => {
  if (ignorarPop) { ignorarPop = false; return; }
  if (dlg().open) { fecharDialogo(true); return; }
  if (document.body.classList.contains('lat-aberta')) fecharLateral(true);
});
function fecharDialogo(doVoltar) {
  const d = dlg();
  if (d.classList.contains('fechando') && doVoltar !== true) return;
  if (doVoltar !== true && d.open) desempilharSemVoltar('dlg');
  const minha = ++vezDialogo;
  const terminar = () => {
    if (minha !== vezDialogo) return; // outro diálogo abriu no meio
    d.classList.remove('fechando');
    if (d.open) { if (d.close) d.close(); else d.removeAttribute('open'); }
    d.innerHTML = '';
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (aoFechar) { const f = aoFechar; aoFechar = null; f(); }
  };
  if (d.open && animar()) { d.classList.add('fechando'); setTimeout(terminar, 150); } else terminar();
}
// Fecha só com um clique de verdade no fundo escuro: o toque tem que começar e terminar fora da janela.
// Assim, arrastar uma seleção de texto para fora, ou clicar na barra de rolagem, não fecha mais.
function foraDaJanela(e) {
  const r = dlg().getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
let comecouFora = false;
dlg().addEventListener('pointerdown', (e) => { comecouFora = e.target === dlg() && foraDaJanela(e); });
dlg().addEventListener('click', (e) => {
  const fechar = comecouFora && e.target === dlg() && foraDaJanela(e);
  comecouFora = false;
  if (fechar) fecharDialogo();
});
dlg().addEventListener('cancel', (e) => { e.preventDefault(); fecharDialogo(); });

const SEM_GRUPO = '__sem__', NOVO_GRUPO = '__novo__';
function opcoesSecao(selecionada) {
  return S.secoes.filter((s) => secaoVisivel(s) || s.id === selecionada).map((s) => `<option value="${s.id}"${s.id === selecionada ? ' selected' : ''}>${esc(s.nome)}</option>`).join('');
}
function opcoesGrupo(secId, atual) {
  const proj = ehProjetos(secId);
  const gs = proj ? projetosTodos(secId) : gruposDaSecao(secId);
  return `<option value="${SEM_GRUPO}">— Sem ${proj ? 'projeto' : 'grupo'} —</option>`
    + gs.map((g) => `<option value="${esc(g)}"${g === atual ? ' selected' : ''}>${esc(g)}</option>`).join('')
    + `<option value="${NOVO_GRUPO}">＋ Novo ${proj ? 'projeto' : 'grupo'}…</option>`;
}

/** Formulário de item: novo, editar ou subtópico. */
function dialogoItem(o) {
  if (!S.secoes.length) { toast('Crie uma seção primeiro, em Gerenciar seções.', 'info'); return; }
  const it = o.it || null;
  const pai = it ? (it.paiK ? porK.get(it.paiK) : null) : (o.pai || null);
  let secId = it ? it.secao_id : pai ? pai.secao_id : (o.secaoId && secao(o.secaoId) ? o.secaoId : (S.secoes.find(secaoVisivel) || S.secoes[0]).id);
  const sub = it ? it.subsecao : pai ? pai.subsecao : (o.subsecao || null);
  const h = hoje();
  const rapidas = it ? (() => {
    const tipo = (secao(it.secao_id) || {}).tipo;
    let b = `<div class="dlg-rap-h">Ações rápidas</div><div class="rapido">`
      + `<button type="button" class="chip-b ok" data-r="feito">${mi(it.feito ? 'undo' : 'check_circle')}${it.feito ? 'Reabrir' : 'Concluir'}</button>`;
    if (tipo !== 'ativos' && tipo !== 'rotina' && !it.paiK) {
      const noFoco = S.foco.includes(it._k);
      if (noFoco || !ativoAuto(it)) b += `<button type="button" class="chip-b foco" data-r="foco">${mi('bolt')}${noFoco ? 'Tirar de Ativos agora' : 'Pôr em Ativos agora'}</button>`;
    }
    const podeSub = podeTerSub(it);
    b += (podeSub ? `<button type="button" class="chip-b" data-r="sub">${mi('subdirectory_arrow_right')}Subtópico</button>` : '')
      + (tipo === 'agenda' ? '' : `<button type="button" class="chip-b" data-r="subir" title="Subir na lista">${mi('arrow_upward')}Subir</button><button type="button" class="chip-b" data-r="descer" title="Descer na lista">${mi('arrow_downward')}Descer</button>`);
    b += `</div>`;
    return b;
  })() : '';
  const ctx = (!it && pai) ? `<div class="dlg-ctx">${mi('subdirectory_arrow_right')}Subtópico de <b>${esc(pai.titulo)}</b></div>` : '';
  const dataAtual = it ? paraData(it.data) : null;
  const mesAtual = it && !dataAtual ? paraMes(it.data) : null;
  const perAtual = it && !dataAtual && !mesAtual ? paraPeriodo(it.data) : null;
  const mesBase = mesAtual || (perAtual ? perAtual.ini : null) || (dataAtual ? new Date(dataAtual.getFullYear(), dataAtual.getMonth(), 1) : new Date(h.getFullYear(), h.getMonth(), 1));
  const semBase = perAtual && perAtual.tipo === 'semestre' ? perAtual.n : (mesBase.getMonth() < 6 ? 1 : 2);
  const anos = []; for (let a = Math.min(h.getFullYear(), mesBase.getFullYear()); a <= Math.max(h.getFullYear() + 3, mesBase.getFullYear()); a++) anos.push(a);
  const campoMes = `<div class="mes-ano"${mesAtual || perAtual ? '' : ' hidden'}><select name="semestre" aria-label="Semestre"><option value="1"${semBase === 1 ? ' selected' : ''}>1º semestre</option><option value="2"${semBase === 2 ? ' selected' : ''}>2º semestre</option></select><select name="mes" aria-label="Mês">${MESES.map((nm, i) => `<option value="${i + 1}"${i === mesBase.getMonth() ? ' selected' : ''}>${nm}</option>`).join('')}</select>`
    + `<select name="ano" aria-label="Ano">${anos.map((a) => `<option${a === mesBase.getFullYear() ? ' selected' : ''}>${a}</option>`).join('')}</select></div>`;
  const repPadrao = it ? !!it.repete_semanal : ((secao(secId) || {}).tipo === 'rotina');
  const travado = !!pai;
  const campoSecao = `<label class="campo"><span>Seção<i class="obg" aria-hidden="true"></i><span class="sr-only">(obrigatório)</span></span><select name="secao"${travado ? ' disabled' : ''}>${opcoesSecao(secId)}</select></label>`;
  const campoGrupo = `<label class="campo"><span class="rot-grupo">${ehProjetos(secId) ? 'Projeto' : 'Grupo'}</span><select name="grupo"${travado ? ' disabled' : ''}>${opcoesGrupo(secId, sub)}</select></label>`;
  // "Dentro de": pendurar o item em outro da mesma seção, ou tirar de dentro (um nível só)
  let campoDentro = '';
  if (it) {
    const proj = ehProjetos(it.secao_id);
    const temFilhos = !proj && filhosDe(it).length > 0;
    const meus = new Set([it, ...descendentes(it)]);
    // altura do que vai junto: o item e o mais fundo dos seus subtópicos
    const altura = Math.max(0, ...descendentes(it).map((x) => nivelDe(x) - nivelDe(it)));
    let cands;
    if (proj) {
      const lista = [];
      const ir = (pai, n) => { for (const x of S.itens.filter((y) => (pai ? y.paiK === pai._k : !y.paiK && y.secao_id === it.secao_id)).sort(porOrdem)) { if (meus.has(x) || x.feito) continue; if (n + 1 + altura <= MAX_NIVEL) lista.push(x); ir(x, n + 1); } };
      ir(null, 0);
      cands = lista;
    } else cands = S.itens.filter((x) => x !== it && !x.paiK && !x.feito && x.secao_id === it.secao_id).sort(porOrdem);
    // o pai atual sempre aparece (mesmo concluído), para salvar sem tirar o item de dentro dele por engano
    const paiAtual = it.paiK ? porK.get(it.paiK) : null;
    if (paiAtual && !cands.includes(paiAtual)) cands.unshift(paiAtual);
    const grupos = new Set(cands.map((x) => x.subsecao || ''));
    const op = (x) => `<option value="${x._k}"${it.paiK === x._k ? ' selected' : ''}>${esc((proj ? '\u00a0\u00a0'.repeat(nivelDe(x)) : '') + (grupos.size > 1 && !x.paiK ? (x.subsecao || (proj ? 'Sem projeto' : 'Geral')) + ' · ' : '') + x.titulo.slice(0, 70))}</option>`;
    if (it.paiK && !cands.includes(porK.get(it.paiK))) cands.unshift(porK.get(it.paiK));
    campoDentro = `<label class="campo"><span>Dentro de</span><select name="dentro"${temFilhos ? ' disabled' : ''}><option value="">— Nenhum (item principal) —</option>${cands.map(op).join('')}</select>`
      + (temFilhos ? `<small class="campo-dica">Este item já tem subtópicos, então fica como principal.</small>` : '') + `</label>`;
  }
  const listaEtq = todasEtiquetas();
  // etiquetas que já existem viram botões para tocar (a lista do navegador não aparecia em todo lugar)
  const etqsItem = it ? etqsDe(it) : [];
  const ligada = (nome) => etqsItem.some((x) => chaveEtq(x) === chaveEtq(nome));
  const campoEtq = S.colEtq ? `<div class="campo campo-etq"><label for="f-etq">Etiquetas</label><input type="text" id="f-etq" name="etiqueta" value="${esc(etqsItem.join(', '))}" placeholder="${listaEtq.length ? 'Toque abaixo, ou escreva separando por vírgula' : 'Ex.: EDP, UNIP'}" autocomplete="off" enterkeyhint="done">`
    + (listaEtq.length ? `<div class="etq-opcoes" role="group" aria-label="Etiquetas que você já usa">${listaEtq.map((e) => `<button type="button" class="mini etq-op${ligada(e.nome) ? ' on' : ''}" data-etq-op="${esc(e.nome)}" style="${estiloEtq(e.nome)}" aria-pressed="${ligada(e.nome) ? 'true' : 'false'}"><b class="dot"></b>${esc(e.nome)}</button>`).join('')}</div>` : '')
    + `</div>` : '';
  const podeAtivo = !pai && !(it && (it.paiK || it.feito));
  const semAtivo = (sid) => ['ativos', 'rotina'].includes((secao(sid) || {}).tipo);
  const campoAtivo = podeAtivo ? `<label class="toggle campo-ativo"${semAtivo(secId) ? ' hidden' : ''} title="O item continua na seção dele e também aparece em Ativos agora, no Início."><input type="checkbox" name="ativo"${it && S.foco.includes(it._k) ? ' checked' : ''}><span class="tg"></span>Mostrar em Ativos agora</label>`
    + (it && ativoAuto(it) ? `<small class="campo-dica dica-auto">Já aparece em Ativos agora sozinho enquanto a data estiver nos próximos 7 dias. Ligue para ficar lá mesmo depois.</small>` : '') : '';
  // versão "tudo aberto": todos os campos à vista, na ordem do protótipo aprovado
  const tipoIni = dataAtual ? 'dia' : mesAtual ? 'mes' : perAtual ? perAtual.tipo : 'sem';
  const detalhes = `<div class="duas">${campoSecao}${campoGrupo}</div>
    <label class="campo novo-grupo" hidden><span class="rot-novo-grupo">Nome do novo ${ehProjetos(secId) ? 'projeto' : 'grupo'}</span><input type="text" name="novogrupo" placeholder="Ex.: Viagem de férias"></label>
    ${campoEtq}${campoAtivo}${campoDentro}
    <div class="campo campo-data"><span id="rot-data">Data</span><input type="checkbox" name="temdata" hidden${dataAtual || mesAtual || perAtual ? ' checked' : ''}>
      <div class="seg seg-data" role="radiogroup" aria-labelledby="rot-data">${[['sem', 'Sem data'], ['dia', 'Dia'], ['mes', 'Só o mês'], ['semestre', 'Semestre'], ['ano', 'Ano']].map(([k, r]) => `<button type="button" role="radio" data-td="${k}" aria-checked="${k === tipoIni ? 'true' : 'false'}">${r}</button>`).join('')}</div>
      <div class="datas-rap"${dataAtual ? '' : ' hidden'}><button type="button" class="mini" data-d="0">Hoje</button><button type="button" class="mini" data-d="1">Amanhã</button><button type="button" class="mini" data-d="seg">Segunda</button></div>
      <input type="date" name="data" aria-labelledby="rot-data" value="${iso(dataAtual || h)}"${dataAtual ? '' : ' hidden'}>${campoMes}</div>
    <label class="toggle" title="Volta a ficar pendente toda Segunda-feira."><input type="checkbox" name="rep"${repPadrao ? ' checked' : ''}><span class="tg"></span>Repete toda semana</label>
    <label class="campo"><span>Notas</span><textarea name="notas" rows="4" placeholder="Detalhes, links, próximos passos…">${esc(it ? it.notas || '' : '')}</textarea></label>`;
  const corpo = `${rapidas}${ctx}
    <label class="campo"><span>Título<i class="obg" aria-hidden="true"></i><span class="sr-only">(obrigatório)</span></span><input type="text" name="titulo" value="${esc(it ? it.titulo : '')}" placeholder="O que precisa ser feito?" autocomplete="off" enterkeyhint="done"${it ? ' data-foco-pc' : ' autofocus'}></label>
    ${detalhes}
    <div class="erro" hidden></div>
    <div class="confirma" hidden></div>
    <div class="dlg-foot">${it ? `<button type="button" class="btn perigo-t" data-r="excluir">${mi('delete')}Excluir</button>` : '<div class="dlg-hint">Dica: escreva a data no fim, como <kbd>Sexta</kbd> ou <kbd>Janeiro</kbd>, e a etiqueta com #, como <kbd>#EDP</kbd>.<span class="so-pc"> <kbd>Ctrl</kbd>+<kbd>Enter</kbd> adiciona.</span></div>'}
      <button type="submit" class="btn primary">${mi('check')}${it ? 'Salvar' : 'Adicionar'}</button></div>`;
  const titulo = it ? 'Editar item' : pai ? 'Novo subtópico' : 'Novo item';
  abrirDialogo(titulo, it ? 'edit_note' : pai ? 'subdirectory_arrow_right' : 'add_task', corpo, (f) => {
    const selSec = f.elements.secao, selGrp = f.elements.grupo, ng = f.querySelector('.novo-grupo');
    let repMexido = false;
    f.elements.rep.addEventListener('change', () => { repMexido = true; });
    selSec.addEventListener('change', () => {
      secId = +selSec.value;
      selGrp.innerHTML = opcoesGrupo(secId, secId === (it ? it.secao_id : -1) ? sub : null);
      f.querySelector('.rot-grupo').textContent = ehProjetos(secId) ? 'Projeto' : 'Grupo';
      f.querySelector('.rot-novo-grupo').textContent = `Nome do novo ${ehProjetos(secId) ? 'projeto' : 'grupo'}`;
      ng.hidden = true;
      mostrarAtivo();
      if (!it && !repMexido) f.elements.rep.checked = (secao(secId) || {}).tipo === 'rotina';
    });
    selGrp.addEventListener('change', () => { ng.hidden = selGrp.value !== NOVO_GRUPO; if (!ng.hidden) f.elements.novogrupo.focus(); });
    // interruptor de Ativos agora: some em Ativos/Rotina e quando o item vai ficar dentro de outro
    function mostrarAtivo() {
      const ca = f.querySelector('.campo-ativo');
      if (ca) ca.hidden = semAtivo(secId) || !!(f.elements.dentro && f.elements.dentro.value);
      const da = f.querySelector('.dica-auto');
      if (da && ca) da.hidden = ca.hidden;
    }
    if (f.elements.dentro) f.elements.dentro.addEventListener('change', mostrarAtivo);
    // Ctrl+Enter (ou Cmd+Enter no Mac) faz o mesmo que o botão Adicionar/Salvar, até dentro de Notas
    f.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
      if (!f.querySelector('.confirma').hidden) return;
      e.preventDefault();
      if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true }));
    });
    const caixaEtq = f.querySelector('.etq-opcoes');
    const marcarEtq = () => {
      if (!caixaEtq) return;
      const atuais = etqsDe(f.elements.etiqueta.value);
      caixaEtq.querySelectorAll('[data-etq-op]').forEach((b) => { const on = atuais.some((x) => chaveEtq(x) === chaveEtq(b.dataset.etqOp)); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    };
    if (caixaEtq) caixaEtq.addEventListener('click', (e) => {
      const b = e.target.closest('[data-etq-op]');
      if (!b) return;
      const inp = f.elements.etiqueta;
      const atuais = etqsDe(inp.value), nome = b.dataset.etqOp;
      const tem = atuais.some((x) => chaveEtq(x) === chaveEtq(nome));
      inp.value = (tem ? atuais.filter((x) => chaveEtq(x) !== chaveEtq(nome)) : atuais.concat(nome)).join(', ');
      marcarEtq();
    });
    if (f.elements.etiqueta) f.elements.etiqueta.addEventListener('input', marcarEtq);
    const marcarDataRap = () => {
      f.querySelectorAll('.datas-rap .mini').forEach((b) => {
        const d = b.dataset.d === 'seg' ? proximaSegunda(h) : somaDias(h, +b.dataset.d);
        b.classList.toggle('on', f.elements.temdata.checked && modoData === 'dia' && f.elements.data.value === iso(d));
      });
    };
    let modoData = mesAtual ? 'mes' : perAtual ? perAtual.tipo : 'dia';
    const PERIODICOS = ['mes', 'semestre', 'ano'];
    const segData = f.querySelector('.seg-data'), boxMes = f.querySelector('.mes-ano'), rapD = f.querySelector('.datas-rap');
    const mostrarData = () => {
      const tem = f.elements.temdata.checked;
      f.elements.data.hidden = !tem || modoData !== 'dia';
      boxMes.hidden = !tem || !PERIODICOS.includes(modoData);
      f.elements.mes.hidden = modoData !== 'mes';
      f.elements.semestre.hidden = modoData !== 'semestre';
      if (rapD) rapD.hidden = !tem || modoData !== 'dia';
      const atual = tem ? modoData : 'sem';
      segData.querySelectorAll('[data-td]').forEach((b) => b.setAttribute('aria-checked', b.dataset.td === atual ? 'true' : 'false'));
    };
    segData.addEventListener('click', (e) => {
      const b = e.target.closest('[data-td]');
      if (!b) return;
      if (b.dataset.td === 'sem') { f.elements.temdata.checked = false; mostrarData(); marcarDataRap(); return; }
      const sincMes = () => {
        const d = paraData(f.elements.data.value);
        if (!d) return;
        const a = String(d.getFullYear());
        if (![...f.elements.ano.options].some((o) => o.value === a)) f.elements.ano.add(new Option(a, a));
        f.elements.mes.value = String(d.getMonth() + 1); f.elements.ano.value = a;
        f.elements.semestre.value = d.getMonth() < 6 ? '1' : '2';
      };
      // mês ⇄ semestre: um acompanha o outro
      if (modoData === 'mes' && b.dataset.td === 'semestre') f.elements.semestre.value = +f.elements.mes.value <= 6 ? '1' : '2';
      if (modoData === 'semestre' && b.dataset.td === 'mes') f.elements.mes.value = f.elements.semestre.value === '1' ? '1' : '7';
      if (!f.elements.temdata.checked) {
        // estava sem data: volta ao último dia escolhido (ou hoje, num item novo); o mês acompanha esse dia
        f.elements.temdata.checked = true;
        if (PERIODICOS.includes(b.dataset.td) && modoData === 'dia') sincMes();
        modoData = b.dataset.td; mostrarData(); marcarDataRap(); return;
      }
      if (PERIODICOS.includes(b.dataset.td) && modoData === 'dia') sincMes();
      else if (b.dataset.td === 'dia' && modoData !== 'dia') {
        // vindo do mês, semestre ou ano: o dia começa no começo dele (hoje, se ele já começou e ainda não acabou)
        const a = +f.elements.ano.value;
        const m1 = modoData === 'mes' ? new Date(a, +f.elements.mes.value - 1, 1) : modoData === 'semestre' ? new Date(a, f.elements.semestre.value === '1' ? 0 : 6, 1) : new Date(a, 0, 1);
        const m2 = modoData === 'mes' ? new Date(a, +f.elements.mes.value, 1) : modoData === 'semestre' ? new Date(a, f.elements.semestre.value === '1' ? 6 : 12, 1) : new Date(a + 1, 0, 1);
        if (h >= m1 && h < m2) { f.elements.data.value = iso(h); modoData = b.dataset.td; mostrarData(); marcarDataRap(); return; }
        f.elements.data.value = isoMes(m1) === isoMes(h) ? iso(h) : iso(m1);
      }
      modoData = b.dataset.td; mostrarData(); marcarDataRap();
    });
    f.elements.temdata.addEventListener('change', () => { mostrarData(); marcarDataRap(); });
    f.elements.data.addEventListener('input', marcarDataRap);
    if (f.querySelector('.datas-rap')) f.querySelector('.datas-rap').addEventListener('click', (e) => {
      const b = e.target.closest('.mini');
      if (!b) return;
      const d = b.dataset.d === 'seg' ? proximaSegunda(h) : somaDias(h, +b.dataset.d);
      f.elements.temdata.checked = true; modoData = 'dia'; f.elements.data.value = iso(d); mostrarData();
      marcarDataRap();
    });
    mostrarData(); marcarDataRap();

    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      const r = b.dataset.r;
      if (r === 'feito') {
        const desfazer = alternarFeito(it, !it.feito); fecharDialogo();
        toast(it.feito ? 'Concluído. Boa!' : 'Reaberto.', it.feito ? 'check_circle' : 'undo', 4000, { rotulo: 'Desfazer', fn: () => { desfazer(); desenhar(); } });
      }
      else if (r === 'foco') {
        const no = S.foco.includes(it._k);
        S.foco = no ? S.foco.filter((k) => k !== it._k) : S.foco.concat(it._k);
        focoSalvar(); fecharDialogo(); toast(no ? 'Saiu de Ativos agora.' : 'Está em Ativos agora, no Início.', 'bolt');
      } else if (r === 'hoje' || r === 'amanha' || r === 'segunda') {
        const d = r === 'hoje' ? h : r === 'amanha' ? somaDias(h, 1) : proximaSegunda(h);
        atualizarItem(it, { data: iso(d) }); fecharDialogo(); toast(`Data: ${dataCurta(d)}`, 'event');
      } else if (r === 'semdata') { atualizarItem(it, { data: null }); fecharDialogo(); toast('Data removida.', 'event_busy'); }
      else if (r === 'subir' || r === 'descer') {
        const moveu = moverNoBloco(it, r === 'subir' ? -1 : 1, blocoDoDialogo); fecharDialogo();
        if (moveu) toast(r === 'subir' ? 'Item movido para cima.' : 'Item movido para baixo.', r === 'subir' ? 'arrow_upward' : 'arrow_downward');
      } else if (r === 'sub') { if (podeTerSub(it)) dialogoItem({ pai: it }); return; }
      else if (r === 'excluir') {
        const n = descendentes(it).length;
        const box = f.querySelector('.confirma');
        box.hidden = false;
        box.innerHTML = `<div class="dlg-danger">${mi('warning')}<div><b>Excluir este item?</b><span>${esc(it.titulo)}.${n ? ' ' + esc(plural(n, 'subtópico também será apagado', 'subtópicos também serão apagados')) + '.' : ''} Não dá para desfazer.</span></div></div>`
          + `<div class="dlg-foot dir"><button type="button" class="btn" data-r="cancelar">Cancelar</button><button type="button" class="btn primary perigo" data-r="excluir-sim">${mi('delete')}Sim, excluir</button></div>`;
        f.querySelector('.dlg-foot:not(.dir)').hidden = true;
        if (box.scrollIntoView) box.scrollIntoView({ block: 'end', behavior: 'smooth' });
        return;
      } else if (r === 'cancelar') { f.querySelector('.confirma').hidden = true; f.querySelector('.dlg-foot:not(.dir)').hidden = false; return; }
      else if (r === 'excluir-sim') { excluirItem(it); fecharDialogo(); toast('Item excluído.', 'delete'); }
      else return;
      desenhar();
    });

    f.addEventListener('submit', (e) => {
      e.preventDefault();
      let t = f.elements.titulo.value.trim();
      const erro = f.querySelector('.erro');
      if (!t) { erro.hidden = false; erro.textContent = 'Dê um título ao item.'; f.elements.titulo.focus(); return; }
      const sec = pai ? pai.secao_id : +selSec.value;
      let subFinal;
      if (pai) subFinal = pai.subsecao;
      else if (selGrp.value === NOVO_GRUPO) subFinal = f.elements.novogrupo.value.trim().replace(/\s+/g, ' ') || null;
      else if (selGrp.value === SEM_GRUPO) subFinal = null;
      else subFinal = selGrp.value;
      let dataStr = null;
      if (f.elements.temdata.checked) {
        dataStr = modoData === 'mes' ? `${f.elements.ano.value}-${pad(+f.elements.mes.value)}`
          : modoData === 'semestre' ? `${f.elements.ano.value}-S${f.elements.semestre.value === '2' ? 2 : 1}`
          : modoData === 'ano' ? `${f.elements.ano.value}` : f.elements.data.value || null;
      }
      let etq = f.elements.etiqueta ? juntarEtqs(etqsDe(f.elements.etiqueta.value).map(nomeEtq)) : (it ? it.etiqueta || null : null);
      if (!it && S.colEtq) { const [tt, e2] = extrairEtiqueta(t); if (e2 && tt) { t = tt; etq = juntarEtqs([etq, e2]); } }
      if (!it && !dataStr) { const [tt, d, mes] = extrairData(t, h); if ((d || mes) && tt) { t = tt; dataStr = d ? iso(d) : mes; } }
      const notas = f.elements.notas.value.trim() || null;
      const rep = f.elements.rep.checked ? 1 : 0;
      if (it) {
        const campos = { titulo: t, notas, data: dataStr, repete_semanal: rep };
        if (S.colEtq) campos.etiqueta = etq;
        const selD = f.elements.dentro;
        const novoPai = selD && !selD.disabled && selD.value ? porK.get(+selD.value) : null;
        const paiAntes = it.paiK ? porK.get(it.paiK) : null;
        if (selD && !selD.disabled && (novoPai || null) !== (paiAntes || null)) {
          if (novoPai) {
            Object.assign(campos, { paiK: novoPai._k, secao_id: novoPai.secao_id, subsecao: novoPai.subsecao, ordem: Math.max(0, ...filhosDe(novoPai).map((x) => x.ordem || 0)) + 1 });
            if (!it.feito) for (let x = novoPai; x; x = x.paiK ? porK.get(x.paiK) : null) if (x.feito) atualizarItem(x, { feito: 0, feito_em: null });
          } else Object.assign(campos, { paiK: null, secao_id: it.secao_id, subsecao: it.subsecao, ordem: proximaOrdem(it.secao_id, it.subsecao) });
          Object.assign(it, { paiK: campos.paiK });
          atualizarItem(it, campos);
          for (const fi of descendentes(it)) if (fi.secao_id !== campos.secao_id || fi.subsecao !== campos.subsecao) atualizarItem(fi, { secao_id: campos.secao_id, subsecao: campos.subsecao });
          achatar(campos.secao_id);
          if (novoPai && S.foco.includes(it._k)) { S.foco = S.foco.filter((k) => k !== it._k); focoSalvar(); }
          limparFoco();
          if (!novoPai) aplicarAtivo(f, it);
          toast(novoPai ? `Agora dentro de: ${novoPai.titulo.slice(0, 40)}` : 'Agora é um item principal.', 'subdirectory_arrow_right');
          fecharDialogo(); desenhar(); return;
        }
        if (!it.paiK) {
          const mudou = sec !== it.secao_id || subFinal !== it.subsecao;
          Object.assign(campos, { secao_id: sec, subsecao: subFinal });
          if (mudou) campos.ordem = proximaOrdem(sec, subFinal);
        }
        atualizarItem(it, campos);
        if (!it.paiK) for (const fi of descendentes(it)) if (fi.secao_id !== sec || fi.subsecao !== subFinal) atualizarItem(fi, { secao_id: sec, subsecao: subFinal });
        achatar(sec);
        if (subFinal && ehProjetos(sec)) guardarProjeto(sec, subFinal);
        aplicarAtivo(f, it);
        limparFoco();
        toast('Alterações salvas.');
      } else {
        if (subFinal && ehProjetos(sec)) guardarProjeto(sec, subFinal);
        const novo = criarItem(sec, t, { subsecao: subFinal, data: dataStr, notas, repete_semanal: rep, paiK: pai ? pai._k : null, etiqueta: etq });
        if (novo) aplicarAtivo(f, novo);
        for (let x = pai; x; x = x.paiK ? porK.get(x.paiK) : null) if (x.feito) atualizarItem(x, { feito: 0, feito_em: null }); // tem algo novo a fazer
        toast(pai ? 'Subtópico adicionado.' : 'Item adicionado.', 'add_task');
      }
      fecharDialogo();
      desenhar();
    });
  });
}

function dialogoFoco() {
  const h = hoje();
  let corpo = `<div class="dlg-intro">Marque o que vai ter a sua atenção nesta semana. Os itens continuam na seção deles e aparecem em <b>Ativos agora</b>.</div><div class="foco-lista">`;
  for (const s of S.secoes) {
    if (s.tipo === 'ativos' || s.tipo === 'rotina') continue;
    const itens = itensDaSecao(s.id).filter((i) => !i.feito && !i.paiK);
    if (!itens.length) continue;
    const nSel = itens.filter((i) => S.foco.includes(i._k)).length;
    corpo += `<details class="exp"${nSel || s.tipo === 'analise' ? ' open' : ''}><summary><span>${esc(s.nome)}</span><span class="exp-n" data-sec="${s.id}">${nSel ? `${nSel} no foco` : ''}</span>${mi('expand_more', 'exp-seta')}</summary><div class="exp-c">`;
    for (const i of itens) {
      const d = paraData(i.data);
      corpo += `<label class="cb-linha"><input type="checkbox" value="${i._k}" data-sec="${s.id}"${S.foco.includes(i._k) ? ' checked' : ''}><span class="cb"></span><span>${esc(i.titulo)}${d ? `<small> · ${dataCurta(d)}</small>` : ''}${ativoAuto(i) && !S.foco.includes(i._k) ? `<small> · já em Ativos agora pela data</small>` : ''}</span></label>`;
    }
    corpo += `</div></details>`;
  }
  corpo += `</div><div class="dlg-foot dir"><button type="submit" class="btn primary">${mi('check')}Salvar o foco</button></div>`;
  abrirDialogo('Foco da semana', 'bolt', corpo, (f) => {
    f.addEventListener('change', (e) => {
      const sid = e.target.dataset.sec;
      if (!sid) return;
      const n = f.querySelectorAll(`input[data-sec="${sid}"]:checked`).length;
      f.querySelector(`.exp-n[data-sec="${sid}"]`).textContent = n ? `${n} no foco` : '';
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const marcados = [...f.querySelectorAll('input[type=checkbox]:checked')].map((c) => +c.value);
      S.foco = marcados;
      focoSalvar();
      metaSet(REVISAO, iso(segundaDaSemana(h)));
      fecharDialogo();
      toast(`Foco da semana: ${plural(marcados.length, 'item', 'itens')}.`, 'bolt');
      desenhar();
    });
  });
}

function dialogoSecao(secId) {
  const s = secId ? secao(secId) : null;
  const tipos = Object.keys(TIPOS).filter((t) => t !== 'ativos' || (s && s.tipo === 'ativos'));
  const corpo = `<label class="campo"><span>Nome</span><input type="text" name="nome" value="${esc(s ? s.nome : '')}" placeholder="Ex.: Objetivo 3: Saúde" autocomplete="off" data-foco-pc></label>
    <label class="campo"><span>Descrição (opcional)</span><input type="text" name="desc" value="${esc(s ? s.descricao || '' : '')}" placeholder="Uma linha sobre esta seção"></label>
    <label class="campo"><span>Tipo</span><select name="tipo">${tipos.map((t) => `<option value="${t}"${(s ? s.tipo : 'normal') === t ? ' selected' : ''}>${TIPOS[t].rotulo}</option>`).join('')}</select>
    <small class="ajuda">Rotina: itens voltam toda Segunda. Ideias: lista estacionada, sem pressa. Projetos: cada projeto é um card, e as atividades dentro dele são as tarefas.</small></label>
    <div class="erro" hidden></div>
    <div class="dlg-foot dir"><button type="submit" class="btn primary">${mi('check')}${s ? 'Salvar' : 'Criar seção'}</button></div>`;
  abrirDialogo(s ? 'Editar seção' : 'Nova seção', s ? 'edit' : 'create_new_folder', corpo, (f) => {
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const erro = f.querySelector('.erro');
      const nome = f.elements.nome.value.trim();
      const desc = f.elements.desc.value.trim() || null;
      const tipo = f.elements.tipo.value;
      const mostrar = (m) => { erro.hidden = false; erro.textContent = m; };
      if (!nome) return mostrar('Dê um nome à seção.');
      const igual = S.secoes.find((x) => x.nome === nome && x !== s);
      if (igual) return mostrar(secaoVisivel(igual) ? 'Já existe uma seção com esse nome.' : 'Esse nome é do card Ativos agora, no Início. Escolha outro.');
      if (s) {
        Object.assign(s, { nome, descricao: desc, tipo });
        gravar(() => sb.from('secoes').update({ nome, descricao: desc, tipo }).eq('id', s.id));
        achatar(s.id);
        limparFoco();
        fecharDialogo(); toast('Seção atualizada.'); desenhar();
        return;
      }
      // seção nova: espera o banco devolver o id (é raro e rápido)
      const btn = f.querySelector('[type=submit]');
      btn.disabled = true; btn.lastChild.textContent = 'Criando…';
      const ordem = S.secoes.reduce((m, x) => Math.max(m, x.ordem || 0), 0) + 1;
      let nova = null;
      await gravar(async () => {
        const r = await sb.from('secoes').insert({ nome, descricao: desc, tipo, ordem }).select().single();
        if (r.error) { nova = r.error; return null; }
        nova = r.data; return null;
      });
      if (!nova || nova instanceof Error || nova.message) {
        btn.disabled = false; btn.lastChild.textContent = 'Criar seção';
        return mostrar(nova && /duplicate|unique/i.test(nova.message || '') ? 'Já existe uma seção com esse nome.' : 'Não consegui criar a seção. Confira a internet e tente de novo.');
      }
      S.secoes.push(Object.assign({}, nova));
      S.secoes.sort((a, b) => (a.ordem - b.ordem) || (a.id - b.id));
      fecharDialogo(); toast('Seção criada.');
      location.hash = '#/' + nova.id;
      desenhar();
    });
  });
}

function dialogoEtiqueta(nome) {
  const k0 = chaveEtq(nome);
  const itens = S.itens.filter((i) => temEtq(i, nome));
  const semEsta = (i) => etqsDe(i).filter((x) => chaveEtq(x) !== k0);
  const atual = corEtq(nome);
  const cores = ETQ_PALETAS.map((p) => `<label class="paleta"><input type="radio" name="cor" value="${p.c}"${p.c === atual ? ' checked' : ''}><i class="borda" aria-hidden="true"></i><span class="pill p-etq" style="${estiloEtq(null, p.c)}"><span class="pt">${esc(nome)}</span></span><small>${p.nome}</small></label>`).join('');
  const corpo = `<label class="campo"><span>Nome</span><input type="text" name="nome" value="${esc(nome)}" autocomplete="off" data-foco-pc></label>
    <fieldset class="campo campo-paletas"><legend>Cor</legend><div class="paletas">${cores}</div></fieldset>
    <div class="erro" hidden></div>
    <div class="confirma" hidden></div>
    <div class="dlg-foot"><button type="button" class="btn perigo-t" data-r="remover">${mi('delete')}Remover</button><button type="submit" class="btn primary">${mi('check')}Salvar</button></div>`;
  abrirDialogo('Etiqueta', 'sell', corpo, (f) => {
    const salvarCores = (fn) => { const m = coresEtq(); fn(m); metaSet(ETQ_META, JSON.stringify(m)); };
    // o nome digitado aparece em todas as amostras
    f.elements.nome.addEventListener('input', () => { const t = f.elements.nome.value.trim() || nome; f.querySelectorAll('.paleta .pt').forEach((x) => { x.textContent = t; }); });
    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      const box = f.querySelector('.confirma');
      if (b.dataset.r === 'remover') {
        box.hidden = false;
        box.innerHTML = `<div class="dlg-danger">${mi('warning')}<div><b>Remover a etiqueta ${esc(nome)}?</b><span>Ela sai de ${plural(itens.length, 'item', 'itens')}. Os itens continuam no painel.</span></div></div>`
          + `<div class="dlg-foot dir"><button type="button" class="btn" data-r="cancelar">Cancelar</button><button type="button" class="btn primary perigo" data-r="remover-sim">${mi('delete')}Sim, remover</button></div>`;
      } else if (b.dataset.r === 'cancelar') { box.hidden = true; box.innerHTML = ''; }
      else if (b.dataset.r === 'remover-sim') {
        for (const it of itens) atualizarItem(it, { etiqueta: juntarEtqs(semEsta(it)) });
        salvarCores((m) => { delete m[k0]; });
        if (S.filtroEtq && chaveEtq(S.filtroEtq) === k0) S.filtroEtq = null;
        fecharDialogo(); toast('Etiqueta removida.', 'delete'); desenhar();
      }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const erro = f.querySelector('.erro');
      let novo = String(f.elements.nome.value || '').trim().replace(/^#+/, '').replace(/[_,]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!novo) { erro.hidden = false; erro.textContent = 'Dê um nome à etiqueta.'; return; }
      novo = novo[0].toUpperCase() + novo.slice(1);
      const k1 = chaveEtq(novo);
      const outra = todasEtiquetas().find((x) => chaveEtq(x.nome) === k1 && k1 !== k0);
      const final = outra ? outra.nome : novo; // mesmo nome de outra: junta as duas
      const cor = (f.querySelector('input[name=cor]:checked') || {}).value || atual;
      if (final !== nome) for (const it of itens) atualizarItem(it, { etiqueta: juntarEtqs(semEsta(it).concat(final)) });
      salvarCores((m) => { delete m[k0]; if (!(outra && cor === atual)) m[k1] = cor; }); // ao juntar sem escolher cor, fica a da outra
      if (S.filtroEtq && chaveEtq(S.filtroEtq) === k0) S.filtroEtq = final;
      fecharDialogo(); toast(outra ? `Juntou com a etiqueta ${final}.` : 'Etiqueta atualizada.', 'sell'); desenhar();
    });
  });
}

function dialogoExcluirSecao(secId) {
  const s = secao(secId);
  if (!s) return;
  const n = S.itens.filter((i) => i.secao_id === secId).length;
  const corpo = `<div class="dlg-danger">${mi('warning')}<div><b>Excluir “${esc(s.nome)}”?</b><span>Isso apaga a seção${n ? ` e os ${esc(plural(n, 'item', 'itens'))} dela` : ''}. Não dá para desfazer.</span></div></div>
    <div class="dlg-foot dir"><button type="button" class="btn" data-fechar2>Cancelar</button><button type="submit" class="btn primary perigo">${mi('delete')}Sim, excluir</button></div>`;
  abrirDialogo('Excluir seção', 'delete', corpo, (f) => {
    f.querySelector('[data-fechar2]').addEventListener('click', fecharDialogo);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      S.secoes = S.secoes.filter((x) => x !== s);
      S.itens = S.itens.filter((i) => i.secao_id !== secId);
      gravar(() => sb.from('secoes').delete().eq('id', secId));
      limparFoco();
      fecharDialogo(); toast('Seção excluída.', 'delete');
      if (S.pagina === String(secId)) location.hash = '#/secoes';
      desenhar();
    });
  });
}

/** A seção do tipo Ativos agora não aparece mais como seção: o que ela tinha vive só no card do Início.
    Ela continua no banco (nada é apagado), só não aparece no menu, no Gerenciar seções nem nas escolhas de seção. */
function secaoVisivel(s) { return s.tipo !== 'ativos'; }
function moverSecao(secId, direcao) {
  const lst = S.secoes.slice();
  const i = lst.findIndex((s) => s.id === secId);
  let j = i + direcao;
  while (j >= 0 && j < lst.length && !secaoVisivel(lst[j])) j += direcao; // pula a seção escondida
  if (i < 0 || j < 0 || j >= lst.length) return;
  [lst[i], lst[j]] = [lst[j], lst[i]];
  lst.forEach((s, pos) => { if (s.ordem !== pos + 1) { s.ordem = pos + 1; gravar(() => sb.from('secoes').update({ ordem: s.ordem }).eq('id', s.id)); } });
  S.secoes = lst;
}
/** Põe a seção antes ou depois de outra (arrastar no PC) e renumera a ordem. */
function moverSecaoPara(secId, alvoId, depois) {
  const lst = S.secoes.filter((s) => s.id !== secId);
  const sec = S.secoes.find((s) => s.id === secId);
  const j = lst.findIndex((s) => s.id === alvoId);
  if (!sec || j < 0) return false;
  lst.splice(depois ? j + 1 : j, 0, sec);
  if (lst.every((s, pos) => s === S.secoes[pos])) return false;
  lst.forEach((s, pos) => { if (s.ordem !== pos + 1) { s.ordem = pos + 1; gravar(() => sb.from('secoes').update({ ordem: s.ordem }).eq('id', s.id)); } });
  S.secoes = lst;
  return true;
}

// ------------------------------------------------------------------ cliques e teclas
let eventosLigados = false;
let timerRecolher = 0;
// campos da moldura (recriada a cada entrada)
function ligarMoldura() {
  const busca = document.getElementById('busca');
  busca.addEventListener('input', () => { S.busca = busca.value; desenhar(); });
  busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fecharLateral(); busca.blur(); } });
  document.getElementById('ocultar').addEventListener('change', (e) => {
    S.ocultar = e.target.checked; gravarLocal('painel_ocultar', S.ocultar ? '1' : '0'); desenhar();
  });
}
function ligarEventos() {
  const app = document.getElementById('app');
  app.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav && document.body.classList.contains('lat-aberta') && history.state && history.state.painel === 'lat') {
      e.preventDefault();
      const alvo = '#/' + (nav.dataset.nav === 'visao' ? '' : nav.dataset.nav);
      const mesma = location.hash === alvo || (alvo === '#/' && (location.hash === '' || location.hash === '#/'));
      if (mesma) { fecharLateral(); S.busca = ''; document.getElementById('busca').value = ''; desenhar(); return; }
      document.body.classList.remove('lat-aberta');
      location.replace(alvo);
      return;
    }
    if (nav) {
      // mesmo endereço: o hashchange não dispara, então desenha aqui
      const alvo = '#/' + (nav.dataset.nav === 'visao' ? '' : nav.dataset.nav);
      if (location.hash === alvo || (alvo === '#/' && !location.hash)) {
        e.preventDefault(); S.busca = ''; document.getElementById('busca').value = ''; fecharLateral(); desenhar();
      }
      return;
    }
    const b = e.target.closest('[data-act], button[data-tema]'); // o <html> também tem data-tema: não pode contar como clique
    if (!b) return;
    if (b.dataset.tema && !b.dataset.act) { trocarTema(b.dataset.tema); return; }
    const act = b.dataset.act;
    const row = b.closest('[data-k]');
    const it = row ? porK.get(+row.dataset.k) : null;
    if (act === 'editar' && e.target.closest('a, button:not([data-act])')) return;
    switch (act) {
      case 'check': {
        const desfazer = alternarFeito(it, !it.feito);
        if (it.feito) {
          acabouDeMarcar = it._k;
          recemMarcados.add(it._k);
          try { if (navigator.vibrate) navigator.vibrate(8); } catch (er) { /* sem vibração */ }
          const nf = desfazer.filhos;
          toast(nf ? `Concluído, com ${plural(nf, 'subtópico', 'subtópicos')}. Boa!` : 'Concluído. Boa!', 'check_circle', 4000, { rotulo: 'Desfazer', fn: () => { desfazer(); desenhar(); } });
        }
        // na seção, o item concluído desce para a lista de concluídos depois da animação
        if (it.feito && (/^\d+$/.test(S.pagina) || S.pagina === 'meses') && !S.busca.trim()) { clearTimeout(timerRecolher); timerRecolher = setTimeout(() => { recemMarcados.clear(); if (!dlg().open) desenhar(); }, 900); }
        else recemMarcados.clear();
        desenhar(); break;
      }
      case 'dobrar': {
        const ch = b.dataset.dobra;
        if (fechados.has(ch)) fechados.delete(ch); else fechados.add(ch);
        gravarLocal('painel_fechados', JSON.stringify([...fechados]));
        desenhar(); break;
      }
      case 'editar': if (it) { blocoDoDialogo = row.closest('.bloco-at, .card, .pagina') || null; dialogoItem({ it }); } break;
      case 'sub': if (podeTerSub(it)) dialogoItem({ pai: it }); break;
      case 'subir': case 'descer': if (moverNoBloco(it, act === 'subir' ? -1 : 1, row.closest('.bloco-at, .card, .pagina'))) desenhar(); break;
      case 'novo-projeto': dialogoProjeto(+b.dataset.sec, null); break;
      case 'editar-projeto': dialogoProjeto(+b.dataset.sec, b.dataset.proj); break;
      case 'novo': dialogoItem({ secaoId: b.dataset.sec ? +b.dataset.sec : (/^\d+$/.test(S.pagina) ? +S.pagina : null), subsecao: b.dataset.sub || null }); break;
      case 'foco': dialogoFoco(); break;
      case 'semana-fechar': metaSet(REVISAO, iso(segundaDaSemana(hoje()))); desenhar(); break;
      case 'editar-secao': dialogoSecao(+b.dataset.sec); break;
      case 'nova-secao': dialogoSecao(null); break;
      case 'excluir-secao': dialogoExcluirSecao(+b.dataset.sec); break;
      case 'sec-subir': case 'sec-descer': moverSecao(+b.closest('[data-sec]').dataset.sec, act === 'sec-subir' ? -1 : 1); desenhar(); break;
      case 'tema': trocarTema(S.tema === 'claro' ? 'escuro' : 'claro'); break;
      case 'g-sync': tocarSync(); break;
      case 'filtro-etq': S.filtroEtq = b.dataset.etq || null; desenhar(); break;
      case 'editar-etq': dialogoEtiqueta(b.dataset.etq); break;
      case 'abrir-lateral': abrirLateral(); break;
      case 'fechar-lateral': fecharLateral(); break;
      case 'sair': sair(); break;
      default: break;
    }
  });

  // arrastar para ordenar: só com mouse, pela alça; solta antes ou depois de um irmão do mesmo bloco
  let arr = null;
  const limparArr = () => {
    if (!arr) return;
    arr.row.classList.remove('arrastando');
    app.querySelectorAll('.drop-antes, .drop-depois').forEach((r) => r.classList.remove('drop-antes', 'drop-depois'));
    document.body.classList.remove('arrastando-lista');
    arr = null;
  };
  app.addEventListener('pointerdown', (e) => {
    const als = e.target.closest('[data-alca-sec]');
    if (als && e.pointerType !== 'touch' && e.button === 0) {
      const row = als.closest('.srow[data-sec]');
      const alvos = [...app.querySelectorAll('.srow[data-sec]')].filter((r) => r !== row);
      if (!row || !alvos.length) return;
      e.preventDefault();
      arr = { sec: +row.dataset.sec, row, alvos, alvo: null, depois: false };
      row.classList.add('arrastando');
      document.body.classList.add('arrastando-lista');
      try { als.setPointerCapture(e.pointerId); } catch (er) { /* sem captura */ }
      return;
    }
    const al = e.target.closest('[data-alca]');
    if (!al || e.pointerType === 'touch' || e.button !== 0) return;
    const row = al.closest('.row[data-k]'), it = row && porK.get(+row.dataset.k);
    const bloco = row && row.closest('.bloco-at, .card, .pagina');
    if (!it || !bloco) return;
    e.preventDefault();
    const alvos = [...bloco.querySelectorAll('.row[data-k]')].filter((r) => { const x = porK.get(+r.dataset.k); return x && x !== it && mesmoLugar(x, it); });
    if (!alvos.length) return;
    arr = { it, row, alvos, alvo: null, depois: false };
    row.classList.add('arrastando');
    document.body.classList.add('arrastando-lista');
    try { al.setPointerCapture(e.pointerId); } catch (er) { /* sem captura */ }
  });
  // a linha de "soltar depois" vai abaixo dos subtópicos do alvo, onde o item cai de verdade
  const ultimoDoAlvo = (r) => { if (!r.classList.contains('row')) return r; const n = +r.dataset.n || 0; let u = r; while (u.nextElementSibling && u.nextElementSibling.classList.contains('row') && (+u.nextElementSibling.dataset.n || 0) > n) u = u.nextElementSibling; return u; };
  app.addEventListener('pointermove', (e) => {
    if (!arr) return;
    if (!arr.row.isConnected) { limparArr(); return; }
    let melhor = null, depois = false, dist = Infinity;
    for (const r of arr.alvos) {
      const b1 = r.getBoundingClientRect(), b2 = ultimoDoAlvo(r).getBoundingClientRect();
      const meio = (b1.top + b2.bottom) / 2, d = Math.abs(e.clientY - meio);
      if (d < dist) { dist = d; melhor = r; depois = e.clientY > meio; }
    }
    app.querySelectorAll('.drop-antes, .drop-depois').forEach((r) => r.classList.remove('drop-antes', 'drop-depois'));
    if (melhor) (depois ? ultimoDoAlvo(melhor) : melhor).classList.add(depois ? 'drop-depois' : 'drop-antes');
    arr.alvo = melhor; arr.depois = depois;
  });
  app.addEventListener('lostpointercapture', () => { if (arr && !arr.row.isConnected) limparArr(); });
  app.addEventListener('pointerup', () => {
    if (!arr) return;
    if (!arr.row.isConnected) { limparArr(); return; }
    const { it, sec, alvo, depois } = arr;
    limparArr();
    if (sec) { if (alvo && moverSecaoPara(sec, +alvo.dataset.sec, depois)) desenhar(); return; }
    if (alvo && reordenar(it, porK.get(+alvo.dataset.k), depois)) { destaque = it._k; desenhar(); }
  });
  app.addEventListener('pointercancel', limparArr);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && arr) limparArr(); });

  app.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.classList && d.classList.contains('mbloco')) { S_MESES.set(d.dataset.mes, d.open); return; }
    if (d.classList && d.classList.contains('cbloco')) { if (d.open) S.blocos.add(d.dataset.bloco); else S.blocos.delete(d.dataset.bloco); return; }
    if (!d.classList || !d.classList.contains('feitos')) return;
    if (d.open) S.abertos.add(d.dataset.grupo); else S.abertos.delete(d.dataset.grupo);
  }, true);

  app.addEventListener('keydown', (e) => {
    const inp = e.target.closest('[data-qa]');
    if (!inp || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    let [texto, etq] = S.colEtq ? extrairEtiqueta(inp.value) : [inp.value, null];
    let [t, d, mes] = extrairData(texto, hoje());
    if (!t) { if (etq || d || mes) toast('Escreva o que é o item.', 'info'); return; }
    if (!d && !mes && inp.dataset.hoje) d = hoje(); // na Agenda do Início, sem data no texto vale hoje
    const sub = inp.dataset.sub || null;
    criarItem(+inp.dataset.sec, t, { subsecao: sub, data: d ? iso(d) : mes || null, etiqueta: etq });
    inp.value = '';
    toast(`Adicionado: ${t}${d ? ' · ' + dataCurta(d) : mes ? ' · ' + mesCurto(paraMes(mes)) : ''}${etq ? ' · ' + etq : ''}`, 'add_task');
    desenhar();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('lat-aberta')) { fecharLateral(); return; }
    if (!S.pronto || dlg().open || e.ctrlKey || e.metaKey || e.altKey) return;
    const alvo = e.target;
    if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); dialogoItem({ secaoId: /^\d+$/.test(S.pagina) ? +S.pagina : null }); }
    else if (e.key === '/') { e.preventDefault(); const b = document.getElementById('busca'); if (window.innerWidth <= 768) abrirLateral(); b.focus(); }
  });
  // celular: o + flutuante some ao rolar para baixo e volta ao rolar para cima
  let ultimoY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, fab = document.querySelector('.fab');
    if (!fab) return;
    if (y > ultimoY + 6 && y > 80) fab.classList.add('some');
    else if (y < ultimoY - 6 || y < 80) fab.classList.remove('some');
    ultimoY = y;
  }, { passive: true });

  // voltou para a aba depois de um tempo: busca o que mudou em outro aparelho
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !S.pronto) return;
    if (Date.now() - S.carregadoEm < 60000 || pendentes > 0 || dlg().open) return;
    try { await fila; if (pendentes === 0 && !dlg().open) { const v = mudancas; if (await carregar(v) !== false) desenhar(); } } catch (e) { console.warn(e); }
  });
}

let diaVisto = iso(hoje());
setInterval(() => {
  if (!S.pronto || iso(hoje()) === diaVisto) return;
  // busca de novo (meta e itens frescos) antes de qualquer reset da rotina; se não der agora, tenta no próximo minuto
  if (dlg().open || pendentes > 0) return;
  const dia = iso(hoje());
  carregar(mudancas).then((r) => { if (r !== false) { diaVisto = dia; desenhar(); } }).catch((e) => console.warn(e));
}, 60000);

function trocarTema(t) {
  aplicarTema(t);
  metaSet('tema', S.tema);
  desenhar();
}

const ESQUELETO = '<div class="esqueleto" aria-label="Carregando"><div class="sk sk-t"></div><div class="sk sk-h"></div><div class="sk sk-c"></div><div class="sk sk-c"></div></div>';

// ------------------------------------------------------------------ entrar / sair
function telaEntrada(msg) {
  document.getElementById('app').innerHTML = `<div class="entrada"><div class="entrada-logo">${mi('dashboard')}</div><h1>Painel</h1><p>Entre com o seu e-mail e senha</p>
    <form class="entrada-card" id="form-entrar">
      <label class="campo"><span>E-mail</span><input type="email" name="email" autocomplete="username" required></label>
      <label class="campo"><span>Senha</span><input type="password" name="senha" autocomplete="current-password" required></label>
      <div class="erro"${msg ? '' : ' hidden'}>${esc(msg || '')}</div>
      <button type="submit" class="btn primary largo">Entrar</button>
    </form></div>`;
  const f = document.getElementById('form-entrar');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button');
    btn.disabled = true; btn.textContent = 'Entrando…';
    const { data, error } = await sb.auth.signInWithPassword({ email: f.elements.email.value.trim(), password: f.elements.senha.value });
    if (error || !data || !data.session) {
      btn.disabled = false; btn.textContent = 'Entrar';
      const box = f.querySelector('.erro');
      box.hidden = false;
      box.textContent = error && /invalid/i.test(error.message || '') ? 'E-mail ou senha errados.' : 'Não consegui entrar. ' + ((error && error.message) || '');
      return;
    }
    iniciarPainel();
  });
}

async function sair() {
  if (pendentes > 0) { toast('Espere terminar de salvar.', 'sync'); return; }
  fecharLateral();
  S.pronto = false;
  await sb.auth.signOut();
  telaEntrada();
}

async function iniciarPainel() {
  document.getElementById('app').innerHTML = ESQUELETO;
  try { await carregar(); } catch (e) {
    console.error(e);
    const app = document.getElementById('app');
    app.innerHTML = `<div class="entrada"><div class="entrada-logo erro-logo">${mi('cloud_off')}</div><h1>Não consegui abrir</h1><p>${esc(/permission|denied|42501|JWT/i.test(e.message || '') ? 'O banco recusou o acesso. Confira se rodou o arquivo supabase_permissoes.sql.' : 'Confira a internet e tente de novo.')}</p><button class="btn primary" onclick="location.reload()">Tentar de novo</button> <button class="btn" id="sair-erro">Sair</button></div>`;
    document.getElementById('sair-erro').addEventListener('click', sair);
    return;
  }
  const temaLocal = lerLocal('painel_tema', null);
  aplicarTema(temaLocal || metaGet('tema') || 'claro');
  S.ocultar = lerLocal('painel_ocultar', '0') === '1';
  lerRota();
  document.getElementById('app').innerHTML = moldura();
  if (!eventosLigados) { eventosLigados = true; ligarEventos(); }
  ligarMoldura();
  S.pronto = true;
  desenhar();
}

async function iniciar() {
  const cfg = window.PAINEL_CONFIG || {};
  const demo = window.PAINEL_DEMO === true || /[?&]demo\b/.test(location.search);
  if (demo && window.PainelDemo) { sb = window.PainelDemo.cliente(); DEMO_ATIVO = true; }
  else {
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || /COLE_AQUI/.test(cfg.SUPABASE_KEY)) {
      document.getElementById('app').innerHTML = `<div class="entrada"><div class="entrada-logo erro-logo">${mi('settings')}</div><h1>Falta configurar</h1><p>Abra o arquivo <b>config.js</b> e cole a chave pública do Supabase.</p></div>`;
      return;
    }
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'painel-sessao' },
    });
  }
  const { data } = await sb.auth.getSession();
  if (sb.auth.onAuthStateChange) sb.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_OUT' && S.pronto) { S.pronto = false; fecharDialogo(); telaEntrada('Sua sessão terminou. Entre de novo.'); }
  });
  if (data && data.session) iniciarPainel();
  else telaEntrada();
}

// para os testes
window.__painel = { S, porK, extrairData, extrairEtiqueta, nomeEtq, iniciar, reordenar, get pendentes() { return pendentes; }, get fila() { return fila; } };

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();

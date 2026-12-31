/* Modo demonstração: abra o site com ?demo no fim do endereço.
   Usa dados de exemplo inventados, só na memória deste navegador.
   Nada é lido nem gravado no Supabase. */
'use strict';
(function () {
  function dataRel(dias) {
    const d = new Date(); d.setDate(d.getDate() + dias);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const T = '2026-01-01 10:00:00';
  function base() {
    const secoes = [
      { id: 1, nome: 'Ativos agora', descricao: 'o que está na mão esta semana', tipo: 'ativos', ordem: 1 },
      { id: 2, nome: 'Rotina', descricao: 'toda semana', tipo: 'rotina', ordem: 2 },
      { id: 3, nome: 'Análises', descricao: 'decidir antes de agir', tipo: 'analise', ordem: 3 },
      { id: 4, nome: 'Objetivo 1: Terminar o curso', descricao: null, tipo: 'normal', ordem: 4 },
      { id: 5, nome: 'Objetivo 2: Ganhar mais', descricao: null, tipo: 'normal', ordem: 5 },
      { id: 6, nome: 'Agenda', descricao: 'provas e consultas', tipo: 'agenda', ordem: 6 },
      { id: 7, nome: 'Futuro', descricao: 'ideias para depois', tipo: 'ideias', ordem: 7 },
    ];
    let id = 0;
    const it = (secao_id, titulo, o) => Object.assign({ id: ++id, secao_id, subsecao: null, titulo, notas: null, data: null, etiqueta: null, feito: 0,
      feito_em: null, repete_semanal: secao_id === 2 ? 1 : 0, parent_id: null, ordem: id, criado_em: T, atualizado_em: T }, o || {});
    const itens = [
      it(1, 'Mandar o pedido de início do estágio'),
      it(1, 'Ir à secretaria tirar as dúvidas', { data: dataRel(3) }),
      it(2, 'Fazer a coleta das vagas da semana'),
      it(2, 'Postar 1 vez no LinkedIn', { feito: 1, feito_em: T }),
      it(2, 'Revisar o painel e escolher os ativos'),
      it(3, 'Candidatar agora ou esperar a efetivação?', { notas: 'Comparar salário e prazo das duas opções.' }),
      it(3, 'O curso de NR-10 vale a pena?'),
      it(4, 'Juntar os documentos do semestre passado', { subsecao: 'Estágio' }),
      it(4, 'Pegar a assinatura do supervisor', { subsecao: 'Estágio', data: dataRel(9), etiqueta: 'UNIP' }),
      it(4, 'Escrever o relatório final', { subsecao: 'Estágio' }),
      it(4, 'Listar as atividades possíveis', { subsecao: 'Extensão (326h)', feito: 1, feito_em: T }),
      it(4, 'Apresentar as atividades', { subsecao: 'Extensão (326h)', data: dataRel(-1) }),
      it(5, 'Atualizar o currículo', { etiqueta: 'EDP' }),
      it(5, 'Ver cursos do SENAI', { notas: 'Escolher um que apareça nas vagas.' }),
      it(6, 'Prova de circuitos', { data: dataRel(5), etiqueta: 'IFSP' }),
      it(6, 'Consulta no dentista', { data: dataRel(20) }),
      it(7, 'Montar um serviço de formatação de PC'),
      it(7, 'Aprender inglês por diversão'),
    ];
    itens.push(it(4, 'Revisar o modelo do relatório', { subsecao: 'Estágio', parent_id: 10 }));
    itens.push(it(4, 'Pedir exemplo a um colega', { subsecao: 'Estágio', parent_id: 10, feito: 1, feito_em: T }));
    return { secoes, itens, meta: [{ chave: 'nome', valor: 'Joseph' }] };
  }

  /** Dados da vitrine: tudo inventado, para quem abre o site com ?demo e para os prints do README. */
  /** 'AAAA-MM' daqui a n meses (data só com o mês). */
  function mesRel(n) { const x = new Date(); const d = new Date(x.getFullYear(), x.getMonth() + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
  function vitrine() {
    const secoes = [
      { id: 1, nome: 'Ativos agora', descricao: 'o que está na mão esta semana', tipo: 'ativos', ordem: 1 },
      { id: 2, nome: 'Rotina', descricao: 'toda semana', tipo: 'rotina', ordem: 2 },
      { id: 3, nome: 'Decisões', descricao: 'pensar antes de agir', tipo: 'analise', ordem: 3 },
      { id: 4, nome: 'Projeto: Lançar o portfólio', descricao: null, tipo: 'normal', ordem: 4 },
      { id: 5, nome: 'Estudos: Inglês', descricao: null, tipo: 'normal', ordem: 5 },
      { id: 6, nome: 'Agenda', descricao: 'compromissos com data', tipo: 'agenda', ordem: 6 },
      { id: 7, nome: 'Ideias', descricao: 'para um dia', tipo: 'ideias', ordem: 7 },
      { id: 8, nome: 'Projetos', descricao: 'cada projeto com as suas atividades', tipo: 'projetos', ordem: 8 },
    ];
    let id = 0;
    const it = (secao_id, titulo, o) => Object.assign({ id: ++id, secao_id, subsecao: null, titulo, notas: null, data: null, etiqueta: null, feito: 0,
      feito_em: null, repete_semanal: secao_id === 2 ? 1 : 0, parent_id: null, ordem: id, criado_em: T, atualizado_em: T }, o || {});
    const agoraTxt = (() => { const x = new Date(); return `${dataRel(0)} ${String(x.getHours()).padStart(2, '0')}:00:00`; })();
    const itens = [
      it(1, 'Enviar a proposta para o cliente', { data: dataRel(1), etiqueta: 'Trabalho' }),
      it(1, 'Revisar o orçamento do mês', { etiqueta: 'Casa' }),
      it(1, 'Marcar a revisão do carro', { data: dataRel(3), etiqueta: 'Casa' }),
      it(2, 'Ir à academia 3 vezes'),
      it(2, 'Planejar o cardápio da semana', { feito: 1, feito_em: agoraTxt }),
      it(2, 'Ler 30 páginas do livro'),
      it(2, 'Revisar o painel e escolher os ativos'),
      it(3, 'Trocar de celular agora ou esperar a promoção?', { notas: 'Comparar preço à vista e parcelado.' }),
      it(3, 'Curso online ou estudar sozinho?'),
      it(4, 'Escolher o modelo do site', { subsecao: 'Site', feito: 1, feito_em: T }),
      it(4, 'Escrever a página Sobre', { subsecao: 'Site' }),
      it(4, 'Publicar no domínio próprio', { subsecao: 'Site', data: dataRel(6) }),
      it(4, 'Post de lançamento', { subsecao: 'Divulgação', data: dataRel(8), etiqueta: 'Trabalho' }),
      it(4, 'Pedir opinião a três amigos', { subsecao: 'Divulgação' }),
      it(5, 'Terminar o módulo 4', { data: dataRel(-1), etiqueta: 'Inglês' }),
      it(5, 'Ver um episódio sem legenda'),
      it(5, 'Marcar uma conversa com um nativo'),
      it(6, 'Consulta no dentista', { data: dataRel(5), etiqueta: 'Saúde' }),
      it(6, 'Aniversário da Marina', { data: dataRel(12) }),
      it(7, 'Viagem para a serra no feriado'),
      it(7, 'Aprender a fazer pão'),
      it(5, 'Fazer a prova de nivelamento', { data: mesRel(1), etiqueta: 'Inglês' }),
      it(4, 'Renovar o domínio do site', { subsecao: 'Site', data: mesRel(3), etiqueta: 'Trabalho' }),
      it(3, 'Decidir sobre a troca de plano de celular', { data: mesRel(0) }),
      it(5, 'Terminar o curso de inglês', { data: `${new Date().getFullYear() + 1}-S1`, etiqueta: 'Inglês' }),
      it(4, 'Ter 3 clientes pelo portfólio', { data: `${new Date().getFullYear() + 1}`, etiqueta: 'Trabalho' }),
      it(5, 'Ler 6 livros em inglês', { data: `${new Date().getFullYear()}`, etiqueta: 'Inglês' }),
      it(4, 'Revisar o orçamento do site', { data: dataRel(16) }),
      it(4, 'Gravar o vídeo de apresentação', { data: dataRel(11), etiqueta: 'Trabalho' }),
      it(4, 'Pedir depoimentos a dois clientes', { data: dataRel(19) }),
      it(4, 'Atualizar as fotos do portfólio', { data: dataRel(24) }),
      it(5, 'Assistir a um filme sem legenda', { data: dataRel(13), etiqueta: 'Inglês' }),
      it(5, 'Revisar os verbos irregulares', { data: dataRel(21), etiqueta: 'Inglês' }),
      it(6, 'Exame de vista', { data: dataRel(17), etiqueta: 'Saúde' }),
      it(6, 'Renovar a carteira de motorista', { data: dataRel(26) }),
      it(3, 'Decidir a operadora de internet', { data: dataRel(14) }),
      it(5, 'Prova de proficiência', { data: dataRel(75), etiqueta: 'Inglês' }),
      it(4, 'Pagar a hospedagem do site', { data: dataRel(140) }),
    ];
    itens.push(it(4, 'Rascunho do texto', { subsecao: 'Site', parent_id: 11, feito: 1, feito_em: T }));
    itens.push(it(4, 'Escolher a foto', { subsecao: 'Site', parent_id: 11 }));
    // seção de Projetos: o projeto é o card, as atividades são as tarefas (com subtópicos em vários níveis)
    const p = (titulo, sub, o) => { const x = it(8, titulo, Object.assign({ subsecao: sub }, o || {})); itens.push(x); return x.id; };
    const mud = 'Mudança de apartamento', app = 'App de receitas';
    const transp = p('Pesquisar transportadoras', mud);
    const orc = p('Pedir três orçamentos', mud, { parent_id: transp });
    p('Comparar os preços', mud, { parent_id: orc });
    p('Separar o que doar', mud, { etiqueta: 'Casa, Família' });
    p('Desenhar as telas', app, { etiqueta: 'Estudo' });
    p('Montar o banco de dados', app);
    return { secoes, itens, meta: [{ chave: 'nome', valor: 'Alex' }, { chave: 'projetos', valor: JSON.stringify({ 8: [mud, app, 'Viagem de julho'] }) }] };
  }

  /** Um cliente falso com a mesma cara do supabase-js (só o que o painel usa). */
  function cliente(dadosIniciais, opcoes) {
    const op = opcoes || {};
    const d = dadosIniciais || vitrine();
    const db = { secoes: d.secoes.map((x) => Object.assign({}, x)), itens: d.itens.map((x) => Object.assign({}, x)), meta: d.meta.map((x) => Object.assign({}, x)) };
    const seq = { secoes: Math.max(0, ...db.secoes.map((x) => x.id)), itens: Math.max(0, ...db.itens.map((x) => x.id)) };
    const log = [];
    let sessao = op.semSessao ? null : { user: { id: 'demo' } };
    const chave = { secoes: 'id', itens: 'id', meta: 'chave' };

    function consulta(tabela) {
      const q = { tabela, op: 'select', filtros: [], ordem: [], linha: null, retornar: false, unico: false };
      const b = {
        select() { if (q.op !== 'select') q.retornar = true; return b; },
        order(col) { q.ordem.push(col); return b; },
        eq(col, v) { q.filtros.push([col, v]); return b; },
        lt(col, v) { q.filtros.push([col, v, 'lt']); return b; },
        is(col, v) { q.filtros.push([col, v, 'is']); return b; },
        insert(l) { q.op = 'insert'; q.linha = l; return b; },
        update(l) { q.op = 'update'; q.linha = l; return b; },
        upsert(l) { q.op = 'upsert'; q.linha = l; return b; },
        delete() { q.op = 'delete'; return b; },
        single() { q.unico = true; return b; },
        then(ok, erro) { return new Promise((res) => setTimeout(() => res(executar(q)), op.atraso || 0)).then(ok, erro); },
      };
      return b;
    }
    const casa = (r, f) => f.every(([c, v, o]) => o === 'lt' ? (r[c] != null && r[c] < v) : o === 'is' ? (r[c] == null) === (v == null) : r[c] === v);
    function executar(q) {
      log.push(JSON.parse(JSON.stringify({ tabela: q.tabela, op: q.op, filtros: q.filtros, linha: q.linha })));
      if (op.falhar && op.falhar(q)) return { data: null, error: { message: 'falha simulada' } };
      const t = db[q.tabela];
      if (q.op === 'select') {
        let r = t.filter((x) => casa(x, q.filtros)).map((x) => Object.assign({}, x));
        r.sort((a, b) => { for (const c of q.ordem) { if (a[c] < b[c]) return -1; if (a[c] > b[c]) return 1; } return 0; });
        return { data: r, error: null };
      }
      if (q.op === 'insert') {
        const l = Object.assign({}, q.linha);
        if (q.tabela === 'secoes' && t.some((x) => x.nome === l.nome)) return { data: null, error: { message: 'duplicate key value violates unique constraint "secoes_nome_key"' } };
        for (const c of ['titulo', 'secao_id', 'criado_em', 'atualizado_em']) if (q.tabela === 'itens' && (l[c] == null)) return { data: null, error: { message: `null value in column "${c}"` } };
        if (q.tabela === 'itens' && l.parent_id && !t.some((x) => x.id === l.parent_id)) return { data: null, error: { message: 'fk parent' } };
        if (q.tabela === 'itens' && !db.secoes.some((x) => x.id === l.secao_id)) return { data: null, error: { message: 'fk secao' } };
        l.id = ++seq[q.tabela];
        t.push(l);
        return { data: q.unico ? Object.assign({}, l) : [Object.assign({}, l)], error: null };
      }
      if (q.op === 'update') {
        const mudou = [];
        for (const x of t) if (casa(x, q.filtros)) { Object.assign(x, q.linha); mudou.push({ id: x.id }); }
        return { data: q.retornar ? mudou : null, error: null };
      }
      if (q.op === 'upsert') {
        const k = chave[q.tabela];
        const ex = t.find((x) => x[k] === q.linha[k]);
        if (ex) Object.assign(ex, q.linha); else t.push(Object.assign({}, q.linha));
        return { data: null, error: null };
      }
      if (q.op === 'delete') {
        const apagar = new Set(t.filter((x) => casa(x, q.filtros)).map((x) => x.id));
        // ON DELETE CASCADE
        db[q.tabela] = t.filter((x) => !apagar.has(x.id));
        if (q.tabela === 'secoes') db.itens = db.itens.filter((x) => !apagar.has(x.secao_id));
        let mudou = true;
        while (mudou) {
          const ids = new Set(db.itens.map((x) => x.id));
          const antes = db.itens.length;
          db.itens = db.itens.filter((x) => !x.parent_id || ids.has(x.parent_id));
          mudou = db.itens.length !== antes;
        }
        return { data: null, error: null };
      }
      return { data: null, error: { message: 'op?' } };
    }
    return {
      _db: db, _log: log,
      from: consulta,
      auth: {
        async getSession() { return { data: { session: sessao }, error: null }; },
        async signInWithPassword({ email, password }) {
          if (op.senha && password !== op.senha) return { data: { session: null }, error: { message: 'Invalid login credentials' } };
          sessao = { user: { id: 'demo', email } }; return { data: { session: sessao }, error: null };
        },
        async signOut() { sessao = null; return { error: null }; },
      },
    };
  }
  function eventosGoogle() {
    const em = (dias, h, m) => { const x = new Date(); x.setDate(x.getDate() + dias); x.setHours(h, m, 0, 0); return x.toISOString(); };
    return [
      { id: 'demo|1', titulo: 'Reunião da equipe', inicio: em(0, 9, 0), fim: em(0, 10, 0), diaInteiro: false, agenda: 'Trabalho', cor: '#039BE5' },
      { id: 'demo|2', titulo: 'Aula de violão', inicio: em(1, 19, 0), fim: em(1, 20, 30), diaInteiro: false, agenda: 'Estudos', cor: '#8E24AA' },
      { id: 'pt-br.brazilian#holiday@group.v.calendar.google.com|3', titulo: 'Feriado', inicio: dataRel(3), fim: dataRel(4), diaInteiro: true, agenda: 'Feriados no Brasil', cor: '#0B8043' },
      { id: 'demo|5', titulo: 'Mutirão no bairro', inicio: dataRel(2), fim: dataRel(3), diaInteiro: true, agenda: 'Pessoal', cor: '#0B8043' },
      { id: 'demo|4', titulo: 'Almoço com a família', inicio: em(5, 12, 30), fim: em(5, 14, 0), diaInteiro: false, agenda: 'Pessoal', cor: '#F4511E' },
      { id: 'demo|6', titulo: 'Entrega do trabalho final', inicio: em(20, 18, 0), fim: em(20, 19, 0), diaInteiro: false, agenda: 'Estudos', cor: '#8E24AA' },
      { id: 'demo|7', titulo: 'Viagem longe', inicio: dataRel(40), fim: dataRel(41), diaInteiro: true, agenda: 'Pessoal', cor: '#0B8043' },
    ];
  }
  window.PainelDemo = { cliente, base, vitrine, eventosGoogle };
})();

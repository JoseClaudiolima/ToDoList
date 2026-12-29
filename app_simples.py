"""Painel (versão simples) — mesma base do app.py, com a tela inicial enxuta.

Usa o mesmo painel.db e o db.py. A tela inicial mostra só Ativos agora,
Rotina da semana e Próximos 7 dias, cada item uma vez só.

Como rodar (Windows ou qualquer sistema):
    pip install -r requirements.txt
    streamlit run app_simples.py

Variáveis úteis:
    PAINEL_DB=caminho/para/outro.db   usa outro banco (ex.: testes)
Parâmetros de URL:
    ?tema=escuro | ?tema=claro         força o tema
    ?pagina=visao | secoes | <id>      abre direto numa página
"""
from __future__ import annotations

import hashlib
import html
import math
import os
import re
import sqlite3
import unicodedata
from datetime import date, datetime, timedelta
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

import db

DB_PATH = Path(os.environ.get("PAINEL_DB") or db.DB_PADRAO)
NOME_PADRAO = "Joseph"

# Só configura a página quando este arquivo é o app que está rodando
# (o app_simples.py importa as funções daqui sem abrir esta página).
if __name__ == "__main__":
    st.set_page_config(
        page_title="Painel",
        page_icon="✦",
        layout="wide",
        initial_sidebar_state="auto",
    )

# ---------------------------------------------------------------- textos/datas

DIAS = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira",
        "sexta-feira", "sábado", "domingo"]
DIAS_CURTOS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
         "agosto", "setembro", "outubro", "novembro", "dezembro"]
MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set",
                "out", "nov", "dez"]

TIPOS = {
    "ativos": {"rotulo": "Ativos agora", "icone": "bolt", "cor": "#F59E0B"},
    "rotina": {"rotulo": "Rotina semanal", "icone": "autorenew", "cor": "#14B8A6"},
    "analise": {"rotulo": "Análise (decidir)", "icone": "balance", "cor": "#8B5CF6"},
    "normal": {"rotulo": "Objetivo / lista", "icone": "flag", "cor": "#3B82F6"},
    "agenda": {"rotulo": "Agenda (datas)", "icone": "event", "cor": "#F43F5E"},
    "ideias": {"rotulo": "Ideias (estacionado)", "icone": "lightbulb", "cor": "#EAB308"},
}
CORES_NORMAIS = ["#3B82F6", "#10B981", "#EC4899", "#0EA5E9", "#F97316", "#6366F1"]

SEM_GRUPO = "— Sem grupo —"
NOVO_GRUPO = "＋ Novo grupo…"

esc = html.escape


def sem_acento(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", t or "")
                   if unicodedata.category(c) != "Mn").lower()


def para_data(s: str | None) -> date | None:
    if not s:
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def rotulo_curto(nome: str) -> str:
    """Nome compacto para as pílulas de navegação do celular."""
    n = re.sub(r"\s*\([^)]*\)\s*$", "", nome or "").strip()
    return re.sub(r"^Objetivo\s+", "Obj. ", n, flags=re.I)


def data_curta(d: date) -> str:
    return f"{d:%d/%m} · {DIAS_CURTOS[d.weekday()]}"


def data_longa(d: date) -> str:
    return f"{DIAS[d.weekday()]}, {d.day} de {MESES[d.month - 1]} de {d.year}"


def data_media(d: date) -> str:
    return f"{DIAS[d.weekday()].split('-')[0]}, {d.day} de {MESES[d.month - 1]}"


def relativo(d: date, hoje: date) -> str:
    n = (d - hoje).days
    if n == 0:
        return "hoje"
    if n == 1:
        return "amanhã"
    if n == -1:
        return "atrasado 1 dia"
    if n < 0:
        return f"atrasado {-n} dias"
    if n < 14:
        return f"em {n} dias"
    if n < 60:
        return f"em {round(n / 7)} semanas"
    return f"em {round(n / 30)} meses"


def classe_data(d: date, hoje: date, feito: bool) -> str:
    if feito:
        return "p-neutral"
    n = (d - hoje).days
    if n < 0:
        return "p-danger"
    if n == 0:
        return "p-warn"
    if n <= 7:
        return "p-accent"
    return "p-neutral"


def saudacao() -> str:
    h = datetime.now().hour
    if 5 <= h < 12:
        return "Bom dia"
    if 12 <= h < 18:
        return "Boa tarde"
    return "Boa noite"


def plural(n: int, um: str, varios: str) -> str:
    return f"{n} {um if n == 1 else varios}"


# ---------------------------------------------------------------- banco

def con() -> sqlite3.Connection:
    return db.conectar(DB_PATH)


def meta_get(conn, chave):
    r = conn.execute("SELECT valor FROM meta WHERE chave=?", (chave,)).fetchone()
    return r["valor"] if r else None


def meta_set(conn, chave, valor):
    conn.execute("INSERT INTO meta(chave, valor) VALUES(?, ?) "
                 "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor", (chave, valor))
    conn.commit()


def obter_item(conn, item_id):
    return conn.execute("SELECT * FROM itens WHERE id=?", (item_id,)).fetchone()


def grupos_da_secao(conn, secao_id) -> list[str]:
    rows = conn.execute(
        "SELECT subsecao FROM itens WHERE secao_id=? AND subsecao IS NOT NULL "
        "GROUP BY subsecao ORDER BY MIN(id)", (secao_id,)).fetchall()
    return [r["subsecao"] for r in rows]


def proxima_ordem(conn, secao_id, subsecao) -> int:
    return conn.execute(
        "SELECT COALESCE(MAX(ordem),0)+1 FROM itens WHERE secao_id=? "
        "AND COALESCE(subsecao,'')=COALESCE(?,'')", (secao_id, subsecao)).fetchone()[0]


# ---------------------------------------------------------------- aparência das seções

def info_secoes(secoes) -> dict[int, dict]:
    """id da seção -> {icone, cor, rotulo}"""
    out = {}
    i_normal = 0
    for s in secoes:
        t = TIPOS.get(s["tipo"], TIPOS["normal"])
        cor, icone = t["cor"], t["icone"]
        if s["tipo"] == "normal" or s["tipo"] not in TIPOS:
            cor = CORES_NORMAIS[i_normal % len(CORES_NORMAIS)]
            i_normal += 1
            n = sem_acento(s["nome"])
            for chaves, ic in (
                (("unip", "formar", "faculdade", "curso", "estud", "escola"), "school"),
                (("ganhar", "dinheiro", "carreira", "renda", "trabalho", "emprego"), "trending_up"),
                (("pessoal", "saude", "vida", "habito"), "self_improvement"),
                (("casa", "familia"), "home"),
            ):
                if any(c in n for c in chaves):
                    icone = ic
                    break
        out[s["id"]] = {"icone": icone, "cor": cor, "rotulo": t["rotulo"], "tipo": s["tipo"]}
    return out


def mi(nome: str, cls: str = "") -> str:
    return f'<span class="mi {cls}">{nome}</span>'


def anel(pct: float, tam: int = 56, traco: int = 6, cor: str = "var(--accent)",
         texto: str | None = None, sub: str | None = None) -> str:
    p = max(0.0, min(1.0, pct)) * 100
    centro = ""
    if texto is not None:
        centro = (f'<div class="ring-c"><b>{esc(texto)}</b>'
                  + (f"<small>{esc(sub)}</small>" if sub else "") + "</div>")
    return (f'<div class="ring" style="--s:{tam}px;--w:{traco}px;--p:{p:.1f};--rc:{cor}">'
            f'{centro}</div>')


def barra(pct: float, cor: str = "var(--accent)") -> str:
    w = max(0.0, min(1.0, pct)) * 100
    return f'<div class="bar"><span style="width:{w:.1f}%;background:{cor}"></span></div>'


# ---------------------------------------------------------------- callbacks

# ---------------------------------------------------------------- foco da semana
# Itens de outras seções que você escolhe para a semana aparecem em "Ativos agora"
# sem sair da seção deles. A lista fica na tabela meta (sem mudar o banco).
FOCO = "foco_ids"
REVISAO = "foco_semana"  # segunda-feira da última vez que você escolheu o foco


def foco_get(conn) -> list[int]:
    v = meta_get(conn, FOCO) or ""
    return [int(x) for x in v.split(",") if x.strip().isdigit()]


def foco_set(conn, ids):
    meta_set(conn, FOCO, ",".join(str(i) for i in dict.fromkeys(ids)))


def proxima_segunda(hoje: date) -> date:
    return hoje + timedelta(days=7 - hoje.weekday())


DIAS_FALADOS = {"segunda": 0, "terca": 1, "quarta": 2, "quinta": 3, "sexta": 4,
                "sabado": 5, "domingo": 6}


def extrair_data(texto: str, hoje: date) -> tuple[str, date | None]:
    """Tira uma data do fim do texto: "hoje", "amanhã", "sexta", "15/01" ou "15/01/2027"."""
    t = texto.strip()
    base = sem_acento(t)
    m = re.search(r"\s+(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?$", t)
    if m:
        dia, mes, ano = int(m[1]), int(m[2]), m[3]
        a = (2000 + int(ano) if ano and len(ano) == 2 else int(ano)) if ano else hoje.year
        try:
            d = date(a, mes, dia)
        except ValueError:
            return t, None
        if not ano and d < hoje:
            d = date(a + 1, mes, dia)
        return t[:m.start()].strip(" -,"), d
    m = re.search(r"\s+(hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?$", base)
    if m:
        w = m[1]
        if w == "hoje":
            d = hoje
        elif w == "amanha":
            d = hoje + timedelta(days=1)
        else:
            d = hoje + timedelta(days=(DIAS_FALADOS[w] - hoje.weekday()) % 7 or 7)
        return t[:m.start()].strip(" -,"), d
    return t, None


def cb_feito(item_id: int, chave: str):
    feito = bool(st.session_state.get(chave))
    c = con()
    db.marcar_feito(c, item_id, feito)
    c.close()
    if feito:
        avisar_depois("Concluído. Boa!")


def cb_mover(item_id: int, direcao: int):
    c = con()
    db.mover_item(c, item_id, direcao)
    c.close()


def url_online() -> str | None:
    """No PC (banco local), o endereço do Supabase para o botão "Puxar do online"."""
    if db.usando_postgres():
        return None
    try:
        return os.environ.get("DATABASE_URL_ONLINE") or st.secrets.get("DATABASE_URL_ONLINE")
    except Exception:
        return None


def cb_puxar_online(url: str):
    c = con()
    _, ni = db.puxar_do_postgres(url, c)
    c.close()
    avisar_depois(f"Copiado do online: {ni} itens.", ":material/cloud_download:")


def cb_mover_secao(secao_id: int, direcao: int):
    c = con()
    ids = [s["id"] for s in db.listar_secoes(c)]
    i = ids.index(secao_id)
    j = i + direcao
    if 0 <= j < len(ids):
        ids[i], ids[j] = ids[j], ids[i]
        for pos, sid in enumerate(ids, start=1):
            db.atualizar_secao(c, sid, ordem=pos)
    c.close()


def cb_adicionar_rapido(secao_id: int, subsecao: str | None, chave: str):
    titulo = (st.session_state.get(chave) or "").strip()
    if not titulo:
        return
    titulo, d = extrair_data(titulo, date.today())
    if not titulo:
        return
    c = con()
    db.criar_item(c, secao_id, titulo, subsecao=subsecao, data=d.isoformat() if d else None)
    c.close()
    st.session_state[chave] = ""
    avisar_depois(f"Adicionado: {titulo}" + (f" · {data_curta(d)}" if d else ""), ":material/add_task:")


def ir_para(pagina):
    st.session_state.pagina = str(pagina)
    st.session_state.busca = ""
    st.query_params["pagina"] = str(pagina)


def cb_tema():
    tema = st.session_state.get("tema") or "claro"
    st.query_params["tema"] = tema
    c = con()
    meta_set(c, "tema", tema)
    c.close()


def cb_alternar_tema():
    st.session_state.tema = "escuro" if st.session_state.get("tema") == "claro" else "claro"
    cb_tema()


def avisar_depois(msg: str, icone: str = ":material/check_circle:"):
    st.session_state["_toast"] = (msg, icone)


# ---------------------------------------------------------------- diálogos

def _form_item(item_id: int | None = None, secao_id: int | None = None,
               subsecao: str | None = None, parent_id: int | None = None):
    conn = con()
    secoes = db.listar_secoes(conn)
    if not secoes:
        st.info("Crie uma seção primeiro, em Gerenciar seções.")
        return
    nomes = {s["id"]: s["nome"] for s in secoes}
    tipos = {s["id"]: s["tipo"] for s in secoes}
    it = obter_item(conn, item_id) if item_id else None
    if item_id and not it:
        st.warning("Este item não existe mais.")
        return
    if it:
        parent_id = it["parent_id"]
        secao_id, subsecao = it["secao_id"], it["subsecao"]
    elif parent_id:
        pai = obter_item(conn, parent_id)
        secao_id, subsecao = pai["secao_id"], pai["subsecao"]
        st.html(f'<div class="dlg-ctx">{mi("subdirectory_arrow_right")}'
                f'Subtópico de <b>{esc(pai["titulo"])}</b></div>')
    if secao_id not in nomes:
        secao_id = secoes[0]["id"]

    p = f"dlg_{item_id or 'novo'}_{parent_id or 0}_"
    conf = p + "confirmar"
    if it and not st.session_state.get(conf):
        _acoes_rapidas(conn, it, tipos.get(it["secao_id"]))
        # no celular não há "passar o mouse": mover e criar subtópico ficam aqui
        with st.container(key="dlg_quick", horizontal=True, gap="small"):
            if st.button("Subir", key=p + "qup", icon=":material/arrow_upward:"):
                db.mover_item(conn, item_id, -1)
                avisar_depois("Item movido para cima.", ":material/arrow_upward:")
                st.rerun()
            if st.button("Descer", key=p + "qdn", icon=":material/arrow_downward:"):
                db.mover_item(conn, item_id, 1)
                avisar_depois("Item movido para baixo.", ":material/arrow_downward:")
                st.rerun()
            if not parent_id and st.button("Subtópico", key=p + "qsub",
                                           icon=":material/subdirectory_arrow_right:"):
                st.session_state["_abrir_sub"] = item_id
                st.rerun()
    titulo = st.text_input("Título", value=it["titulo"] if it else "", key=p + "titulo",
                           placeholder="O que precisa ser feito?")

    ids = list(nomes)
    novo_simples = not it and not parent_id
    if novo_simples:
        # novo item: só título e seção à vista; o resto fica em "Mais detalhes"
        sec_sel = st.selectbox("Seção", ids, index=ids.index(secao_id), key=p + "sec",
                               format_func=lambda i: nomes[i])
        det = st.expander("Data, grupo e notas", icon=":material/tune:")
    else:
        det = st.container()
    with det:
        if novo_simples:
            c2 = st
        else:
            c1, c2 = st.columns(2)
            sec_sel = c1.selectbox("Seção", ids, index=ids.index(secao_id), key=p + "sec",
                                   format_func=lambda i: nomes[i], disabled=bool(parent_id),
                                   help="Subtópicos ficam sempre na seção do item pai." if parent_id else None)
        grupos = grupos_da_secao(conn, sec_sel)
        opcoes = [SEM_GRUPO] + grupos + [NOVO_GRUPO]
        idx = opcoes.index(subsecao) if (sec_sel == secao_id and subsecao in grupos) else 0
        g = c2.selectbox("Grupo", opcoes, index=idx, key=p + f"grp_{sec_sel}",
                         disabled=bool(parent_id))
        novo_grupo = ""
        if g == NOVO_GRUPO:
            novo_grupo = st.text_input("Nome do novo grupo", key=p + "novogrp",
                                       placeholder="Ex.: Estágio UNIP")

        c3, c4 = st.columns(2)
        data_atual = para_data(it["data"]) if it else None
        tem_data = c3.toggle("Tem data", value=bool(data_atual), key=p + "temdata")
        d = None
        if tem_data:
            d = c3.date_input("Data", value=data_atual or date.today(), format="DD/MM/YYYY",
                              key=p + "data", label_visibility="collapsed")
        rep_padrao = bool(it["repete_semanal"]) if it else tipos.get(sec_sel) == "rotina"
        rep = c4.toggle("Repete toda semana", value=rep_padrao, key=p + "rep",
                        help="Volta a ficar pendente toda segunda-feira.")
        notas = st.text_area("Notas", value=(it["notas"] or "") if it else "", key=p + "notas",
                             height=96, placeholder="Detalhes, links, próximos passos…")

    if st.session_state.get(conf) and it:
        n_filhos = conn.execute("SELECT COUNT(*) FROM itens WHERE parent_id=?",
                                (item_id,)).fetchone()[0]
        extra = (f" {plural(n_filhos, 'subtópico também será apagado', 'subtópicos também serão apagados')}."
                 if n_filhos else "")
        st.html(f'<div class="dlg-danger">{mi("warning")}<div><b>Excluir este item?</b>'
                f'<span>{esc(it["titulo"])}.{esc(extra)} Não dá para desfazer.</span></div></div>')
        with st.container(horizontal=True, horizontal_alignment="right", key="dlg_foot_del"):
            if st.button("Cancelar", key=p + "canc"):
                st.session_state[conf] = False
                st.rerun(scope="fragment")
            if st.button("Sim, excluir", type="primary", key=p + "del2",
                         icon=":material/delete:"):
                db.excluir_item(conn, item_id)
                st.session_state[conf] = False
                avisar_depois("Item excluído.", ":material/delete:")
                st.rerun()
        return

    with st.container(horizontal=True, horizontal_alignment="distribute", key="dlg_foot",
                      vertical_alignment="center"):
        if it:
            if st.button("Excluir", key=p + "del", icon=":material/delete:", type="tertiary"):
                st.session_state[conf] = True
                st.rerun(scope="fragment")
        else:
            st.html('<div class="dlg-hint">Dica: escreva a data no fim, como '
                    '<kbd>sexta</kbd> ou <kbd>15/01</kbd>.</div>')
        salvar = st.button("Salvar" if it else "Adicionar", type="primary", key=p + "salvar",
                           icon=":material/check:")
    if salvar:
        t = (titulo or "").strip()
        if not t:
            st.error("Dê um título ao item.")
            return
        if g == NOVO_GRUPO:
            sub_final = novo_grupo.strip() or None
        elif g == SEM_GRUPO:
            sub_final = None
        else:
            sub_final = g
        data_str = d.isoformat() if (tem_data and d) else None
        if not it and not data_str:
            t, d_txt = extrair_data(t, date.today())
            data_str = d_txt.isoformat() if d_txt else None
        notas_f = (notas or "").strip() or None
        if it:
            campos = dict(titulo=t, notas=notas_f, data=data_str, repete_semanal=int(rep))
            if not parent_id:
                mudou = (sec_sel != it["secao_id"]) or (sub_final != it["subsecao"])
                campos.update(secao_id=sec_sel, subsecao=sub_final)
                if mudou:
                    campos["ordem"] = proxima_ordem(conn, sec_sel, sub_final)
            db.atualizar_item(conn, item_id, **campos)
            if not parent_id:  # subtópicos acompanham o pai
                for f in conn.execute("SELECT id FROM itens WHERE parent_id=?", (item_id,)).fetchall():
                    db.atualizar_item(conn, f["id"], secao_id=sec_sel, subsecao=sub_final)
            avisar_depois("Alterações salvas.")
        else:
            db.criar_item(conn, sec_sel, t, subsecao=sub_final, data=data_str, notas=notas_f,
                          repete_semanal=int(rep), parent_id=parent_id)
            avisar_depois("Subtópico adicionado." if parent_id else "Item adicionado.",
                          ":material/add_task:")
        st.rerun()


def _acoes_rapidas(conn, it, tipo_secao):
    """Uma linha de botões que já salvam: concluir, foco e data."""
    iid = it["id"]
    hoje = date.today()
    st.html('<div class="dlg-rap-h">Ações rápidas</div>')
    with st.container(key="dlg_rapido", horizontal=True, gap="small"):
        if st.button("Reabrir" if it["feito"] else "Concluir", key=f"rp_ok_{iid}",
                     icon=":material/undo:" if it["feito"] else ":material/check_circle:"):
            db.marcar_feito(conn, iid, not it["feito"])
            avisar_depois("Reaberto." if it["feito"] else "Concluído. Boa!")
            st.rerun()
        if tipo_secao not in ("ativos", "rotina") and not it["parent_id"]:
            no_foco = iid in foco_get(conn)
            if st.button("Tirar do foco" if no_foco else "Pôr no foco", key=f"rp_foco_{iid}",
                         icon=":material/bolt:"):
                ids = foco_get(conn)
                foco_set(conn, [i for i in ids if i != iid] if no_foco else ids + [iid])
                avisar_depois("Saiu do foco da semana." if no_foco else "Está no foco da semana.",
                              ":material/bolt:")
                st.rerun()
        datas = [("Hoje", hoje), ("Amanhã", hoje + timedelta(days=1)),
                 ("Segunda", proxima_segunda(hoje))]
        for rot, d in datas:
            if st.button(rot, key=f"rp_d{rot}_{iid}", icon=":material/event:"):
                db.atualizar_item(conn, iid, data=d.isoformat())
                avisar_depois(f"Data: {data_curta(d)}", ":material/event:")
                st.rerun()
        if it["data"] and st.button("Sem data", key=f"rp_sd_{iid}", icon=":material/event_busy:"):
            db.atualizar_item(conn, iid, data=None)
            avisar_depois("Data removida.", ":material/event_busy:")
            st.rerun()


@st.dialog("Foco da semana", width="medium", icon=":material/bolt:")
def dlg_foco():
    conn = con()
    hoje = date.today()
    secoes = db.listar_secoes(conn)
    atuais = set(foco_get(conn))
    st.html('<div class="dlg-intro">Marque o que vai ter a sua atenção nesta semana. '
            'Os itens continuam na seção deles e aparecem em <b>Ativos agora</b>.</div>')
    marcados = []
    for s in secoes:
        if s["tipo"] in ("ativos", "rotina"):
            continue
        itens = [i for i in db.listar_itens(conn, s["id"]) if not i["feito"] and not i["parent_id"]]
        if not itens:
            continue
        n_sel = sum(1 for i in itens if i["id"] in atuais)
        rotulo = f"{s['nome']}" + (f"  ·  {n_sel} no foco" if n_sel else "")
        with st.expander(rotulo, expanded=bool(n_sel) or s["tipo"] == "analise"):
            for i in itens:
                d = para_data(i["data"])
                extra = f"  ·  {data_curta(d)}" if d else ""
                if st.checkbox(i["titulo"] + extra, value=i["id"] in atuais, key=f"fc_{i['id']}"):
                    marcados.append(i["id"])
    with st.container(horizontal=True, horizontal_alignment="right", key="dlg_foot"):
        if st.button("Salvar o foco", type="primary", key="fc_salvar", icon=":material/check:"):
            foco_set(conn, marcados)
            meta_set(conn, REVISAO, db.segunda_da_semana(hoje).isoformat())
            avisar_depois(f"Foco da semana: {plural(len(marcados), 'item', 'itens')}.",
                          ":material/bolt:")
            st.rerun()


@st.dialog("Editar item", width="medium", icon=":material/edit_note:")
def dlg_editar(item_id: int):
    _form_item(item_id=item_id)


@st.dialog("Novo item", width="medium", icon=":material/add_task:")
def dlg_novo(secao_id: int | None = None, subsecao: str | None = None):
    _form_item(secao_id=secao_id, subsecao=subsecao)


@st.dialog("Novo subtópico", width="medium", icon=":material/subdirectory_arrow_right:")
def dlg_subtopico(parent_id: int):
    _form_item(parent_id=parent_id)


def _form_secao(secao_id: int | None):
    conn = con()
    s = conn.execute("SELECT * FROM secoes WHERE id=?", (secao_id,)).fetchone() if secao_id else None
    p = f"dsec_{secao_id or 'nova'}_"
    nome = st.text_input("Nome", value=s["nome"] if s else "", key=p + "nome",
                         placeholder="Ex.: Objetivo 3: Saúde")
    desc = st.text_input("Descrição (opcional)", value=(s["descricao"] or "") if s else "",
                         key=p + "desc", placeholder="Uma linha sobre esta seção")
    tipos = list(TIPOS)
    tipo = st.selectbox("Tipo", tipos, index=tipos.index(s["tipo"]) if s and s["tipo"] in TIPOS else 3,
                        format_func=lambda t: TIPOS[t]["rotulo"], key=p + "tipo",
                        help="Rotina: itens voltam toda segunda. Ideias: lista estacionada, sem pressa.")
    with st.container(horizontal=True, horizontal_alignment="right", key="dsec_foot"):
        ok = st.button("Salvar" if s else "Criar seção", type="primary", key=p + "ok",
                       icon=":material/check:")
    if ok:
        n = (nome or "").strip()
        if not n:
            st.error("Dê um nome à seção.")
            return
        try:
            if s:
                db.atualizar_secao(conn, secao_id, nome=n, descricao=(desc or "").strip() or None,
                                   tipo=tipo)
                avisar_depois("Seção atualizada.")
            else:
                novo = db.criar_secao(conn, n, tipo, (desc or "").strip() or None)
                st.session_state.pagina = str(novo)
                st.query_params["pagina"] = str(novo)
                avisar_depois("Seção criada.")
        except sqlite3.IntegrityError:
            st.error("Já existe uma seção com esse nome.")
            return
        st.rerun()


@st.dialog("Editar seção", icon=":material/tune:")
def dlg_editar_secao(secao_id: int):
    _form_secao(secao_id)


@st.dialog("Nova seção", icon=":material/create_new_folder:")
def dlg_nova_secao():
    _form_secao(None)


@st.dialog("Excluir seção", icon=":material/delete:")
def dlg_excluir_secao(secao_id: int):
    conn = con()
    s = conn.execute("SELECT * FROM secoes WHERE id=?", (secao_id,)).fetchone()
    if not s:
        st.warning("Esta seção não existe mais.")
        return
    n = conn.execute("SELECT COUNT(*) FROM itens WHERE secao_id=?", (secao_id,)).fetchone()[0]
    extra = f" e os {plural(n, 'item', 'itens')} dela" if n else ""
    st.html(f'<div class="dlg-danger">{mi("warning")}<div><b>Excluir “{esc(s["nome"])}”?</b>'
            f'<span>Isso apaga a seção{esc(extra)}. Não dá para desfazer.</span></div></div>')
    with st.container(horizontal=True, horizontal_alignment="right", key="dexc_foot"):
        if st.button("Cancelar", key=f"exs_canc_{secao_id}"):
            st.rerun()
        if st.button("Sim, excluir", type="primary", key=f"exs_ok_{secao_id}",
                     icon=":material/delete:"):
            db.excluir_secao(conn, secao_id)
            if st.session_state.get("pagina") == str(secao_id):
                st.session_state.pagina = "secoes"
                st.query_params["pagina"] = "secoes"
            avisar_depois("Seção excluída.", ":material/delete:")
            st.rerun()


# ---------------------------------------------------------------- itens (linhas)

def html_item(it, hoje: date, *, info=None, nome_secao: str | None = None,
              n_filhos: int = 0, n_filhos_feitos: int = 0, mostrar_semanal: bool = True) -> str:
    feito = bool(it["feito"])
    partes = []
    d = para_data(it["data"])
    if d:
        cls = classe_data(d, hoje, feito)
        partes.append(f'<span class="pill {cls}">{mi("calendar_today")}{data_curta(d)}'
                      f'<i>{relativo(d, hoje)}</i></span>')
    if it["repete_semanal"] and mostrar_semanal:
        partes.append(f'<span class="pill p-teal">{mi("autorenew")}semanal</span>')
    if nome_secao and info:
        partes.append(f'<span class="pill p-sec" style="--c:{info["cor"]}">'
                      f'<b class="dot"></b>{esc(nome_secao)}</span>')
    if it["notas"]:
        nota = it["notas"].strip().replace("\n", " ")
        partes.append(f'<span class="note">{mi("notes")}{esc(nota[:90])}{"…" if len(nota) > 90 else ""}</span>')
    meta = f'<div class="it-m">{"".join(partes)}</div>' if partes else ""
    return (f'<div class="it{" done" if feito else ""}">'
            f'<div class="it-t">{esc(it["titulo"])}</div>{meta}</div>')


def linha_item(it, ctx: str, hoje: date, *, filho: bool = False, mover: bool = True,
               sub: bool = True, info=None, nome_secao=None, n_filhos=0, n_filhos_feitos=0):
    iid = it["id"]
    k = f"{ctx}_{iid}"
    chave_row = f"{'rowf' if filho else 'row'}_{k}"
    with st.container(key=chave_row, horizontal=True, vertical_alignment="top", gap="small",
                      wrap=False):
        ck = f"chk_{k}"
        st.session_state[ck] = bool(it["feito"])
        st.checkbox(it["titulo"], key=ck, label_visibility="collapsed",
                    on_change=cb_feito, args=(iid, ck))
        st.html(html_item(it, hoje, info=info, nome_secao=nome_secao, n_filhos=n_filhos,
                          n_filhos_feitos=n_filhos_feitos,
                          mostrar_semanal=not (info and info.get("tipo") == "rotina")),
                width="stretch")
        with st.container(key=f"acts_{k}", horizontal=True, gap=None, width="content",
                          vertical_alignment="center"):
            if mover:
                st.button("", icon=":material/keyboard_arrow_up:", key=f"up_{k}", type="tertiary",
                          help="Subir", on_click=cb_mover, args=(iid, -1))
                st.button("", icon=":material/keyboard_arrow_down:", key=f"dn_{k}", type="tertiary",
                          help="Descer", on_click=cb_mover, args=(iid, 1))
            if sub and not filho:
                if st.button("", icon=":material/subdirectory_arrow_right:", key=f"sb_{k}",
                             type="tertiary", help="Adicionar subtópico"):
                    dlg_subtopico(iid)
            if st.button("", icon=":material/more_horiz:", key=f"ed_{k}", type="tertiary",
                         help="Editar, mover ou excluir"):
                dlg_editar(iid)


def montar_arvore(itens):
    """Separa itens de primeiro nível e filhos (parent_id)."""
    filhos: dict[int, list] = {}
    topo = []
    ids = {i["id"] for i in itens}
    for i in itens:
        if i["parent_id"] and i["parent_id"] in ids:
            filhos.setdefault(i["parent_id"], []).append(i)
        else:
            topo.append(i)
    for lst in filhos.values():
        lst.sort(key=lambda r: (r["ordem"], r["id"]))
    return topo, filhos


def lista_itens(itens, ctx: str, hoje: date, ocultar: bool, *, mover=True, info=None,
                nomes_secoes=None, mostrar_secao=False):
    topo, filhos = montar_arvore(itens)
    mostrados = 0
    for it in topo:
        fs = filhos.get(it["id"], [])
        if ocultar and it["feito"]:
            continue
        sec_info = info.get(it["secao_id"]) if info else None
        linha_item(it, ctx, hoje, mover=mover, info=sec_info,
                   nome_secao=nomes_secoes.get(it["secao_id"]) if (mostrar_secao and nomes_secoes) else None,
                   n_filhos=len(fs), n_filhos_feitos=sum(1 for f in fs if f["feito"]))
        mostrados += 1
        for f in fs:
            if ocultar and f["feito"]:
                continue
            linha_item(f, ctx, hoje, filho=True, mover=mover, info=sec_info)
    return mostrados


def cabecalho_card(titulo: str, icone: str, cor: str, direita: str = "", sub: str = "") -> str:
    return (f'<div class="ch"><div class="ch-l"><span class="ch-ic" style="--c:{cor}">{mi(icone)}</span>'
            f'<div><div class="ch-t">{esc(titulo)}</div>'
            + (f'<div class="ch-s">{sub}</div>' if sub else "")
            + f'</div></div><div class="ch-r">{direita}</div></div>')


def vazio(texto: str, icone: str = "check_circle", sub: str = "") -> str:
    return (f'<div class="empty">{mi(icone)}<div><b>{esc(texto)}</b>'
            + (f"<span>{sub}</span>" if sub else "") + "</div></div>")


# ---------------------------------------------------------------- páginas

def _palavras(texto: str) -> set[str]:
    """Palavras com 5 letras ou mais, sem acento, para achar itens repetidos."""
    return {p for p in re.findall(r"[a-z0-9]+", sem_acento(texto or "").lower()) if len(p) >= 5}


def _repetido(it, mostrados) -> bool:
    """O item já aparece na tela? Mesmo id, ou mesma data com palavras em comum
    (ex.: "Ir à secretaria" em Ativos e em Extensão no mesmo dia)."""
    for m in mostrados:
        if it["id"] == m["id"]:
            return True
        if it["data"] and it["data"] == m["data"] and _palavras(it["titulo"]) & _palavras(m["titulo"]):
            return True
    return False


def pagina_visao(conn, secoes, info, hoje: date, ocultar: bool):
    """Tela inicial simples: só Ativos agora, Rotina da semana e Próximos 7 dias.
    Cada item aparece uma vez só; o resto fica nas seções da barra lateral."""
    nome = meta_get(conn, "nome") or NOME_PADRAO
    ativos = list(db.itens_por_tipo(conn, "ativos", so_pendentes=False))
    rotina = db.itens_por_tipo(conn, "rotina", so_pendentes=False)
    fim7 = hoje + timedelta(days=7)
    seg = db.segunda_da_semana(hoje)
    sec_ativos = next((s for s in secoes if s["tipo"] == "ativos"), None)

    # foco da semana: itens de outras seções que você escolheu (somem se forem apagados)
    ids_foco = foco_get(conn)
    foco = []
    if ids_foco:
        marc = ",".join("?" * len(ids_foco))
        achados = {r["id"]: r for r in conn.execute(
            f"SELECT i.*, s.nome AS secao_nome FROM itens i JOIN secoes s ON s.id=i.secao_id "
            f"WHERE i.id IN ({marc})", ids_foco).fetchall()}
        foco = [achados[i] for i in ids_foco if i in achados and achados[i]["id"] not in
                {a["id"] for a in ativos}]
        if len(foco) != len(ids_foco):
            foco_set(conn, [f["id"] for f in foco])
    revisou = meta_get(conn, REVISAO) == seg.isoformat()

    with st.container(key="simples"):
        st.html(
            f'<div class="home-h"><div class="home-d">{DIAS[hoje.weekday()].capitalize()}, '
            f'{hoje.day} de {MESES[hoje.month - 1]}</div>'
            f'<h1>{saudacao()}, {esc(nome)}</h1></div>')

        # ---- semana nova: a rotina recomeçou, hora de escolher o foco
        if not revisou:
            with st.container(key="semana", horizontal=True, vertical_alignment="center", gap="small"):
                st.html(f'<div class="sem"><span class="sem-ic">{mi("bolt")}</span><div>'
                        f'<b>Semana nova</b><span>A rotina recomeçou. Escolha o que fica no foco.</span>'
                        f'</div></div>', width="stretch")
                if st.button("Escolher", key="sem_escolher", type="primary", icon=":material/checklist:"):
                    dlg_foco()
                if st.button("", key="sem_fechar", type="tertiary", icon=":material/close:",
                             help="Agora não"):
                    meta_set(conn, REVISAO, seg.isoformat())
                    st.rerun()

        # ---- Ativos agora
        with st.container(key="card_ativos"):
            n_pa = sum(1 for a in ativos + foco if not a["feito"])
            st.html(cabecalho_card("Ativos agora", "bolt", TIPOS["ativos"]["cor"],
                                   f'<span class="count">{n_pa}</span>',
                                   "O que está na sua mão esta semana"))
            vis = [a for a in ativos if not (ocultar and a["feito"])]
            vis_foco = [f for f in foco if not (ocultar and f["feito"])]
            if vis or vis_foco:
                for it in vis:
                    linha_item(it, "ov_at", hoje, mover=False, sub=False,
                               info=info.get(it["secao_id"]))
                for it in vis_foco:  # vindos de outras seções: mostram de onde são
                    linha_item(it, "ov_fc", hoje, mover=False, sub=False,
                               info=info.get(it["secao_id"]), nome_secao=rotulo_curto(it["secao_nome"]))
            else:
                st.html(vazio("Nada ativo agora", "bolt",
                              "Escolha o que vai ter a sua atenção nesta semana."))
            if sec_ativos is not None:
                ch = "qa_ov_ativos"
                st.text_input("Adicionar aos ativos", key=ch, label_visibility="collapsed",
                              placeholder="Adicionar ativo · ex.: ligar na UNIP sexta",
                              icon=":material/add:", on_change=cb_adicionar_rapido,
                              args=(sec_ativos["id"], None, ch))
            if st.button("Escolher das outras seções", key="at_foco", type="tertiary",
                         icon=":material/checklist:"):
                dlg_foco()

        # ---- Rotina da semana
        with st.container(key="card_rotina"):
            feitos = sum(1 for r in rotina if r["feito"])
            total = len(rotina)
            st.html(cabecalho_card(
                "Rotina da semana", "autorenew", TIPOS["rotina"]["cor"],
                f'<span class="count{" c-ok" if total and feitos == total else ""}">{feitos} de {total}</span>',
                "Recomeça sozinha toda segunda"))
            vis = [r for r in rotina if not (ocultar and r["feito"])]
            if vis:
                for it in vis:
                    linha_item(it, "ov_ro", hoje, mover=False, sub=False,
                               info=info.get(it["secao_id"]))
            elif rotina:
                st.html(vazio("Rotina da semana completa", "celebration",
                              f"Ela recomeça na segunda, {data_curta(seg + timedelta(days=7))}."))
            else:
                st.html(vazio("Sem rotina ainda", "autorenew",
                              "Adicione na seção Rotina o que se repete toda semana."))

        # ---- Próximos 7 dias (com os atrasados no topo), sem repetir o que já está acima
        mostrados = list(ativos) + list(foco) + list(rotina)
        atrasados = [i for i in db.itens_atrasados(conn, hoje) if not _repetido(i, mostrados)]
        proximos = [i for i in db.itens_com_data_entre(conn, hoje, fim7) if not _repetido(i, mostrados)]
        unicos = []
        for i in atrasados + proximos:  # dois itens iguais entre si também aparecem uma vez
            if not _repetido(i, unicos):
                unicos.append(i)
        with st.container(key="card_proximos"):
            n_atr = sum(1 for i in unicos if para_data(i["data"]) < hoje)
            direita = (f'<span class="count c-danger">{n_atr} atrasado{"s" if n_atr > 1 else ""}</span>'
                       if n_atr else (f'<span class="count">{len(unicos)}</span>' if unicos else ""))
            st.html(cabecalho_card("Próximos 7 dias", "event_upcoming", "#0EA5E9", direita,
                                   f"Até {DIAS_CURTOS[fim7.weekday()]}, {fim7:%d/%m}"))
            if unicos:
                for it in unicos:
                    linha_item(it, "ov_px", hoje, mover=False, sub=False,
                               info=info.get(it["secao_id"]), nome_secao=rotulo_curto(it["secao_nome"]))
            else:
                st.html('<div class="home-livre">Nenhum outro prazo nesta semana.</div>')


def pagina_secao(conn, sec, secoes, info, hoje: date, ocultar: bool):
    inf = info[sec["id"]]
    itens = db.listar_itens(conn, sec["id"])
    topo = [i for i in itens if not i["parent_id"]]
    f = sum(1 for i in topo if i["feito"])
    t = len(topo)
    pct = f / t if t else 0
    ideia = sec["tipo"] == "ideias"
    chips = [f'<span class="pill p-sec" style="--c:{inf["cor"]}"><b class="dot"></b>{esc(inf["rotulo"])}</span>']
    if sec["tipo"] == "rotina":
        seg = db.segunda_da_semana(hoje)
        chips.append(f'<span class="pill p-teal">{mi("autorenew")}semana de {seg:%d/%m} a '
                     f'{seg + timedelta(days=6):%d/%m}</span>')
    direita = ("" if ideia else
               anel(pct, 72, 7, inf["cor"], f"{round(pct * 100)}%", f"{f} de {t}"))
    desc = sec["descricao"] or ""
    if not desc and ideia:
        desc = "estacionado"
    st.html(
        f'<div class="sh{" sh-ideia" if ideia else ""}" style="--c:{inf["cor"]}">'
        f'<div class="sh-l"><div class="sh-ic">{mi(inf["icone"])}</div><div>'
        f'<h1>{esc(sec["nome"])}</h1>'
        + (f'<p>{esc(desc[:1].upper() + desc[1:])}</p>' if desc else "")
        + f'<div class="chips">{"".join(chips)}<span class="pill p-neutral">'
        f'{plural(len(itens), "item", "itens")}</span></div></div></div>'
        f'<div class="sh-r">{direita}</div></div>'
    )
    with st.container(horizontal=True, key="sec_acts", gap="small"):
        if st.button("Novo item", type="primary", icon=":material/add:", key="btn_novo_sec"):
            dlg_novo(sec["id"])
        if st.button("Editar seção", icon=":material/tune:", key="btn_ed_sec"):
            dlg_editar_secao(sec["id"])

    if ideia:
        st.html(f'<div class="banner">{mi("lightbulb")}<div><b>Ideias estacionadas.</b> '
                'Sem prazo e sem pressa. Quando uma virar prioridade, abra o item '
                f'({mi("more_horiz", "inl")}) e mova para outra seção.</div></div>')
    if sec["tipo"] == "rotina":
        st.html(f'<div class="banner b-teal">{mi("autorenew")}<div><b>Rotina semanal.</b> '
                'Os itens voltam a ficar pendentes sozinhos toda segunda-feira.</div></div>')

    # grupos na ordem em que aparecem
    grupos: dict[str | None, list] = {}
    for i in itens:
        grupos.setdefault(i["subsecao"], []).append(i)
    if not grupos:
        grupos[None] = []
    so_um = len(grupos) == 1 and None in grupos
    for gi, (nome_g, lst) in enumerate(grupos.items()):
        with st.container(key=f"card_{'ideia' if ideia else 'grp'}_{sec['id']}_{gi}"):
            topo_g = [i for i in lst if not i["parent_id"]]
            fg = sum(1 for i in topo_g if i["feito"])
            if not so_um:
                titulo_g = nome_g or "Geral"
                direita_g = ("" if ideia else
                             f'<span class="count">{fg}/{len(topo_g)}</span>')
                st.html(f'<div class="gh"><div class="gh-t">{esc(titulo_g)}</div>{direita_g}</div>'
                        + ("" if ideia or not topo_g else barra(fg / len(topo_g), inf["cor"])))
            n = lista_itens(lst, f"s{sec['id']}g{gi}", hoje, ocultar, info=info)
            if lst and n == 0:
                st.html(vazio("Tudo concluído aqui", "task_alt",
                              f"{plural(len(topo_g), 'item concluído está oculto', 'itens concluídos estão ocultos')}."))
            elif not lst:
                st.html(vazio("Nada por aqui ainda", inf["icone"],
                              "Escreva abaixo e tecle Enter para adicionar o primeiro item."))
            ch = f"qa_{sec['id']}_{gi}"
            st.text_input("Adicionar item", key=ch, label_visibility="collapsed",
                          placeholder=("Anotar uma ideia e teclar Enter" if ideia
                                       else "Adicionar item e teclar Enter"),
                          icon=":material/add:", on_change=cb_adicionar_rapido,
                          args=(sec["id"], nome_g, ch))


def pagina_busca(conn, termo, secoes, info, hoje, ocultar):
    nomes = {s["id"]: s["nome"] for s in secoes}
    alvo = sem_acento(termo.strip())
    todos = db.listar_itens(conn)
    achados = [i for i in todos
               if alvo in sem_acento(i["titulo"]) or alvo in sem_acento(i["notas"] or "")
               or alvo in sem_acento(i["subsecao"] or "")]
    st.html(f'<div class="sh" style="--c:var(--accent)"><div class="sh-l"><div class="sh-ic">{mi("search")}</div>'
            f'<div><h1>Resultados para “{esc(termo.strip())}”</h1>'
            f'<p>{plural(len(achados), "item encontrado", "itens encontrados")} em todas as seções</p>'
            f'</div></div></div>')
    if not achados:
        with st.container(key="card_busca_vazia"):
            st.html(vazio("Nada encontrado", "search_off", "Tente outra palavra ou limpe a busca."))
        return
    por_secao: dict[int, list] = {}
    for i in achados:
        por_secao.setdefault(i["secao_id"], []).append(i)
    ordem = [s["id"] for s in secoes]
    for sid in sorted(por_secao, key=ordem.index):
        inf = info[sid]
        with st.container(key=f"card_busca_{sid}"):
            st.html(cabecalho_card(nomes[sid], inf["icone"], inf["cor"],
                                   f'<span class="count">{len(por_secao[sid])}</span>'))
            n = lista_itens(por_secao[sid], f"b{sid}", hoje, ocultar, mover=False, info=info)
            if n == 0:
                st.html(vazio("Só itens concluídos (ocultos)", "visibility_off"))


def pagina_gerenciar(conn, secoes, info):
    st.html(f'<div class="sh" style="--c:var(--accent)"><div class="sh-l"><div class="sh-ic">{mi("tune")}</div>'
            f'<div><h1>Gerenciar seções</h1><p>Crie, renomeie, reordene ou exclua as seções do painel.</p>'
            f'</div></div></div>')
    with st.container(horizontal=True, key="sec_acts_g"):
        if st.button("Nova seção", type="primary", icon=":material/add:", key="btn_nova_secao"):
            dlg_nova_secao()
    with st.container(key="card_secoes"):
        for idx, s in enumerate(secoes):
            inf = info[s["id"]]
            f, t = db.progresso(conn, s["id"])
            n_total = conn.execute("SELECT COUNT(*) FROM itens WHERE secao_id=?", (s["id"],)).fetchone()[0]
            with st.container(key=f"srow_{s['id']}", horizontal=True, vertical_alignment="center",
                              wrap=False):
                st.html(
                    f'<div class="sr"><span class="pr-ic lg" style="--c:{inf["cor"]}">{mi(inf["icone"])}</span>'
                    f'<div><div class="sr-t">{esc(s["nome"])}</div>'
                    f'<div class="sr-s"><span class="pill p-sec" style="--c:{inf["cor"]}"><b class="dot"></b>'
                    f'{esc(inf["rotulo"])}</span><span>{plural(n_total, "item", "itens")}'
                    + ("" if s["tipo"] == "ideias" else f" · {f}/{t} concluídos")
                    + "</span>"
                    + (f'<span class="sr-d">{esc(s["descricao"])}</span>' if s["descricao"] else "")
                    + "</div></div></div>", width="stretch")
                with st.container(key=f"sacts_{s['id']}", horizontal=True, gap=None, width="content",
                                  vertical_alignment="center"):
                    st.button("", icon=":material/keyboard_arrow_up:", key=f"sup_{s['id']}",
                              type="tertiary", help="Subir", disabled=idx == 0,
                              on_click=cb_mover_secao, args=(s["id"], -1))
                    st.button("", icon=":material/keyboard_arrow_down:", key=f"sdn_{s['id']}",
                              type="tertiary", help="Descer", disabled=idx == len(secoes) - 1,
                              on_click=cb_mover_secao, args=(s["id"], 1))
                    if st.button("", icon=":material/edit:", key=f"sed_{s['id']}", type="tertiary",
                                 help="Renomear / mudar tipo"):
                        dlg_editar_secao(s["id"])
                    if st.button("", icon=":material/delete:", key=f"sdel_{s['id']}", type="tertiary",
                                 help="Excluir seção"):
                        dlg_excluir_secao(s["id"])
        if not secoes:
            st.html(vazio("Nenhuma seção ainda", "create_new_folder", "Crie a primeira em “Nova seção”."))


# ---------------------------------------------------------------- barra lateral

def barra_lateral(conn, secoes, info, pagina: str):
    with st.sidebar:
        st.html(f'<div class="brand"><div class="logo">{mi("dashboard")}</div>'
                f'<div><div class="brand-t">Painel</div><div class="brand-s">Organização pessoal</div></div></div>')
        st.text_input("Buscar", key="busca", placeholder="Buscar itens…", label_visibility="collapsed",
                      icon=":material/search:")
        with st.container(key="navbox", gap=None):
            st.html('<div class="nav-h">Navegação</div>')
            st.button("Início", key="nav_visao", icon=":material/space_dashboard:",
                      width="stretch", on_click=ir_para, args=("visao",))
            st.html('<div class="nav-h">Seções</div>')
            for s in secoes:
                st.button(s["nome"], key=f"nav_{s['id']}", icon=f":material/{info[s['id']]['icone']}:",
                          width="stretch", on_click=ir_para, args=(s["id"],))
            st.html('<div class="nav-sep"></div>')
            st.button("Gerenciar seções", key="nav_secoes", icon=":material/tune:",
                      width="stretch", on_click=ir_para, args=("secoes",))
        with st.container(key="sb_bottom"):
            if st.button("Novo item", key="sb_novo", type="primary", icon=":material/add:",
                         width="stretch"):
                sid = int(pagina) if pagina.isdigit() else None
                dlg_novo(sid)
            st.toggle("Ocultar concluídos", key="ocultar_feitos")
            st.segmented_control(
                "Tema", ["claro", "escuro"], key="tema", required=True,
                format_func=lambda t: ":material/light_mode: Claro" if t == "claro"
                else ":material/dark_mode: Escuro",
                label_visibility="collapsed", on_change=cb_tema, width="stretch")
            url = url_online()
            if url:
                st.button("Sincronizar", key="sb_puxar", type="tertiary",
                          icon=":material/cloud_download:", on_click=cb_puxar_online, args=(url,),
                          help="Copia os dados do site para este PC, do jeito que estão.")

    # contadores e cores da navegação (CSS por botão)
    regras = []
    prog = db.progresso_todas(conn)
    for s in secoes:
        f, t = prog.get(s["id"], (0, 0))
        cont = f"{t}" if s["tipo"] == "ideias" else f"{f}/{t}"
        regras.append(f'.st-key-nav_{s["id"]} button::after{{content:"{cont}"}}'
                      f'.st-key-nav_{s["id"]} button [data-testid="stIconMaterial"]{{color:{info[s["id"]]["cor"]}}}')
        regras.append(f'.st-key-mnav_{s["id"]} button [data-testid="stIconMaterial"]'
                      f'{{color:{info[s["id"]]["cor"]}}}')
    ativo = pagina
    regras.append(f'.st-key-nav_{ativo} button[kind]{{background:var(--nav-active)!important;'
                  f'color:var(--text)!important;font-weight:600!important;'
                  f'box-shadow:var(--shadow-xs), inset 0 0 0 1px var(--border)!important}}')
    regras.append(f'.st-key-mnav_{ativo} button[kind]{{background:var(--accent-soft)!important;'
                  f'color:var(--accent-text)!important;border-color:color-mix(in srgb,var(--accent) 45%,transparent)!important;'
                  f'font-weight:600!important}}'
                  f'.st-key-mnav_{ativo} button[kind] p{{color:var(--accent-text)!important}}')
    st.html("<style>" + "".join(regras) + "</style>")


# ---------------------------------------------------------------- celular

def topo_movel(secoes, info, pagina: str, tema: str, busca: str = ""):
    """Navegação compacta para telas pequenas (o CSS esconde tudo isto no computador):
    pílulas de seção roláveis, botão de tema na barra do topo e botão flutuante de novo item."""
    with st.container(key="mnav", horizontal=True, gap="small"):
        st.button("Início", key="mnav_visao", icon=":material/space_dashboard:",
                  on_click=ir_para, args=("visao",))
        for s in secoes:
            st.button(rotulo_curto(s["nome"]), key=f"mnav_{s['id']}",
                      icon=f":material/{info[s['id']]['icone']}:", on_click=ir_para, args=(s["id"],))
        st.button("Gerenciar", key="mnav_secoes", icon=":material/tune:",
                  on_click=ir_para, args=("secoes",))
    st.button("", key="m_tema", type="tertiary", on_click=cb_alternar_tema,
              icon=":material/dark_mode:" if tema == "claro" else ":material/light_mode:")
    if st.button("", key="fab_novo", type="primary", icon=":material/add:"):
        dlg_novo(int(pagina) if pagina.isdigit() else None)

    # script mínimo: rola as pílulas até a seção aberta e deixa o anel de progresso animar
    with st.container(key="mnav_js"):
        components.html(
            "<script>(function(){var d=window.parent.document;"
            "try{window.parent.CSS.registerProperty({name:'--p',syntax:'<number>',"
            "inherits:true,initialValue:'0'})}catch(e){}"
            f"var a=d.querySelector('.st-key-mnav_{pagina}');"
            "var r=a&&a.closest('.st-key-mnav');if(a&&r){"
            "var x=a.offsetLeft-(r.clientWidth-a.offsetWidth)/2;"
            "r.scrollTo({left:Math.max(0,x),behavior:'smooth'});}"
            # no celular, depois de escolher uma página ou buscar, fecha a barra lateral
            "if(window.parent.innerWidth<=768){var c=d.querySelector('[data-testid=stSidebar]"
            "[data-collapsed=false] [data-testid=stSidebarCollapseButton] button');if(c)c.click();}"
            f"}})();/* {hashlib.md5(busca.encode()).hexdigest()[:8]} */</script>",
            height=0)


# ---------------------------------------------------------------- estilo

PALETAS = {
    "claro": {
        "bg": "#F5F6F8", "bg-glow": "rgba(91,91,214,.10)", "sidebar": "#FBFBFC",
        "surface": "#FFFFFF", "surface-2": "#F4F5F8", "surface-3": "#ECEEF2",
        "hover": "#F6F7FA", "input": "#FFFFFF",
        "border": "#E7E9EE", "border-strong": "#D6D9E1",
        "text": "#14161B", "text-2": "#4A5061", "muted": "#8A90A0",
        "accent": "#5B5BD6", "accent-hi": "#6E6EE6", "accent-text": "#4B4BC4",
        "accent-soft": "rgba(91,91,214,.10)", "nav-active": "#FFFFFF",
        "track": "#ECEEF3", "check": "#C9CDD7",
        "danger": "#E5484D", "danger-text": "#CD2B31", "danger-soft": "rgba(229,72,77,.10)",
        "warn": "#F59E0B", "warn-text": "#B45309", "warn-soft": "rgba(245,158,11,.14)",
        "teal-text": "#0F766E", "teal-soft": "rgba(20,184,166,.12)",
        "shadow-xs": "0 1px 2px rgba(16,24,40,.05)",
        "shadow-sm": "0 1px 2px rgba(16,24,40,.04), 0 2px 8px -2px rgba(16,24,40,.06)",
        "shadow-md": "0 1px 2px rgba(16,24,40,.04), 0 12px 32px -12px rgba(16,24,40,.16)",
        "shadow-lg": "0 24px 64px -16px rgba(16,24,40,.28), 0 2px 6px rgba(16,24,40,.06)",
        "overlay": "rgba(20,22,30,.28)", "scheme": "light",
    },
    "escuro": {
        "bg": "#0C0D11", "bg-glow": "rgba(124,127,245,.13)", "sidebar": "#101116",
        "surface": "#15171D", "surface-2": "#1B1E26", "surface-3": "#232731",
        "hover": "#1A1D25", "input": "#111318",
        "border": "#252935", "border-strong": "#323746",
        "text": "#ECEDF2", "text-2": "#B2B6C3", "muted": "#7A8092",
        "accent": "#6C6FF2", "accent-hi": "#8285F7", "accent-text": "#A9ABFF",
        "accent-soft": "rgba(124,127,245,.16)", "nav-active": "#1C1F28",
        "track": "#262A35", "check": "#454B5C",
        "danger": "#F2555A", "danger-text": "#FF8589", "danger-soft": "rgba(242,85,90,.14)",
        "warn": "#F5A524", "warn-text": "#FBBF4D", "warn-soft": "rgba(245,165,36,.15)",
        "teal-text": "#4FD1C5", "teal-soft": "rgba(20,184,166,.15)",
        "shadow-xs": "0 1px 2px rgba(0,0,0,.4)",
        "shadow-sm": "0 1px 0 rgba(255,255,255,.03) inset, 0 2px 10px -2px rgba(0,0,0,.5)",
        "shadow-md": "0 1px 0 rgba(255,255,255,.03) inset, 0 16px 40px -16px rgba(0,0,0,.7)",
        "shadow-lg": "0 30px 80px -20px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.04)",
        "overlay": "rgba(0,0,0,.55)", "scheme": "dark",
    },
}

CSS_BASE = Path(__file__).with_name("static") / "estilo_simples.css"


def injetar_css(tema: str):
    pal = PALETAS.get(tema, PALETAS["claro"])
    vars_ = ";".join(f"--{k}:{v}" for k, v in pal.items() if k != "scheme")
    # O CSS vem como arquivo (o navegador baixa uma vez e guarda); o "v=" muda quando
    # o arquivo muda, para o navegador pegar a versão nova.
    versao = hashlib.md5(CSS_BASE.read_bytes()).hexdigest()[:10]
    st.html(f"<style>@import url('/app/static/estilo_simples.css?v={versao}');"
            f":root{{{vars_};color-scheme:{pal['scheme']}}}</style>")


# ---------------------------------------------------------------- principal

def main():
    conn = con()
    db.resetar_rotina_se_preciso(conn)
    ss = st.session_state

    if "tema" not in ss:
        qp = st.query_params.get("tema")
        ss.tema = qp if qp in ("claro", "escuro") else (meta_get(conn, "tema") or "claro")
    if "pagina" not in ss:
        ss.pagina = st.query_params.get("pagina", "visao")
    ss.setdefault("ocultar_feitos", False)
    ss.setdefault("busca", "")

    injetar_css(ss.tema)

    if "_toast" in ss:
        msg, ic = ss.pop("_toast")
        st.toast(msg, icon=ic)

    secoes = db.listar_secoes(conn)
    info = info_secoes(secoes)
    ids = {str(s["id"]) for s in secoes}
    if ss.pagina not in ids and ss.pagina not in ("visao", "secoes"):
        ss.pagina = "visao"
    pagina = ss.pagina
    hoje = date.today()

    barra_lateral(conn, secoes, info, pagina)
    topo_movel(secoes, info, pagina, ss.tema, (ss.get("busca") or "").strip())
    ocultar = bool(ss.ocultar_feitos)

    termo = (ss.get("busca") or "").strip()
    if termo:
        pagina_busca(conn, termo, secoes, info, hoje, ocultar)
    elif pagina == "visao":
        pagina_visao(conn, secoes, info, hoje, ocultar)
    elif pagina == "secoes":
        pagina_gerenciar(conn, secoes, info)
    else:
        sec = next(s for s in secoes if str(s["id"]) == pagina)
        pagina_secao(conn, sec, secoes, info, hoje, ocultar)
    if "_abrir_sub" in ss:  # pedido feito de dentro do diálogo de edição
        dlg_subtopico(ss.pop("_abrir_sub"))
    conn.close()


if __name__ == "__main__":
    main()

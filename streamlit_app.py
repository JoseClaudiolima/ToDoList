"""Entrada do Painel online (Streamlit Cloud).

1. Pede a senha (segredo SENHA).
2. Se o banco estiver vazio, pede o painel.md (ou um painel.db) para importar.
3. Abre o app de sempre (app_simples.py), sem mudar nada nele.

No PC, sem SENHA configurada e sem DATABASE_URL, abre direto (igual antes).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import runpy
import tempfile
import time
from pathlib import Path

import streamlit as st

import db
import importar_painel

PASTA = Path(__file__).resolve().parent
APP = PASTA / "app_simples.py"


def segredo(nome: str) -> str | None:
    v = os.environ.get(nome)
    if not v:
        try:
            v = st.secrets.get(nome)
        except Exception:
            v = None
    return (str(v) if v is not None else "").strip() or None


def token_lembrar(senha: str) -> str:
    return hmac.new(senha.encode(), b"painel-lembrar-aparelho", hashlib.sha256).hexdigest()[:32]


CSS_ENTRADA = """
<style>
@font-face{font-family:Inter;src:url(app/static/fonts/inter-latin.woff2) format('woff2');font-display:swap}
#MainMenu, header[data-testid="stHeader"], footer {visibility:hidden}
.block-container{max-width:420px;padding-top:12vh}
.entrada-logo{width:52px;height:52px;border-radius:14px;background:#5B5BD6;color:#fff;
  display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;margin:0 auto 14px}
.entrada-t{text-align:center;font-size:1.6rem;font-weight:700;color:#15171C;margin:0}
.entrada-s{text-align:center;color:#6B7080;margin:4px 0 22px}
div[data-testid="stForm"]{background:#fff;border:1px solid #E4E6EB;border-radius:16px;
  padding:22px 20px;box-shadow:0 1px 2px rgba(16,24,40,.04),0 8px 24px rgba(16,24,40,.06)}
</style>
"""


def cabecalho(titulo: str, sub: str):
    st.markdown(CSS_ENTRADA, unsafe_allow_html=True)
    st.markdown(f'<div class="entrada-logo">✓</div><p class="entrada-t">{titulo}</p>'
                f'<p class="entrada-s">{sub}</p>', unsafe_allow_html=True)


def portao_senha() -> None:
    """Para a página aqui até a senha certa ser digitada."""
    senha = segredo("SENHA")
    if not senha:
        if db.usando_postgres():
            st.set_page_config(page_title="Painel", page_icon="✅")
            st.error("Falta a senha. Nas configurações do app (Secrets), coloque uma linha "
                     'assim: SENHA = "sua senha aqui".')
            st.stop()
        return  # uso local no PC, sem senha
    ss = st.session_state
    if ss.get("_entrou"):
        return
    token = token_lembrar(senha)
    if hmac.compare_digest(st.query_params.get("k", ""), token):
        ss["_entrou"] = True
        return

    st.set_page_config(page_title="Painel", page_icon="✅", layout="centered")
    cabecalho("Painel", "Digite a senha para entrar")
    with st.form("entrar", border=False):
        digitada = st.text_input("Senha", type="password", placeholder="Senha")
        lembrar = st.checkbox("Continuar conectado neste aparelho",
                              help="Guarda a entrada no link da página. Quem tiver esse link "
                                   "entra sem senha, então não envie o link para ninguém.")
        ok = st.form_submit_button("Entrar", type="primary", use_container_width=True)
    if ok:
        if hmac.compare_digest(digitada.encode(), senha.encode()):
            ss["_entrou"] = True
            if lembrar:
                st.query_params["k"] = token
            st.rerun()
        time.sleep(1.5)  # deixa tentativas em série bem lentas
        st.error("Senha errada.")
    st.stop()


def primeira_vez(conn) -> None:
    """Com o banco vazio, pede o painel.md (ou painel.db) para começar."""
    if not db.banco_vazio(conn):
        return
    st.set_page_config(page_title="Painel", page_icon="✅", layout="centered")
    cabecalho("Vamos começar", "O banco online está vazio. Envie o seu painel.md "
                               "(ou o painel.db, se já usou o app no PC).")
    arq = st.file_uploader("Arquivo do painel", type=["md", "db"], label_visibility="collapsed")
    if arq is not None and st.button("Importar", type="primary", use_container_width=True):
        try:
            if arq.name.lower().endswith(".db"):
                with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tmp:
                    tmp.write(arq.getvalue())
                ns, ni = db.copiar_de_sqlite(tmp.name, conn)
                os.unlink(tmp.name)
            else:
                ni = importar_painel.importar_texto(conn, arq.getvalue().decode("utf-8-sig"))
                ns = conn.execute("SELECT COUNT(*) FROM secoes").fetchone()[0]
        except Exception as e:  # arquivo estranho: limpa e deixa tentar de novo
            importar_painel.limpar_banco(conn)
            st.error(f"Não consegui importar esse arquivo ({e}).")
            st.stop()
        st.session_state["_toast"] = (f"Importado: {ni} itens em {ns} seções", "✅")
        st.rerun()
    st.stop()


portao_senha()
primeira_vez(db.conectar(os.environ.get("PAINEL_DB") or None))
runpy.run_path(str(APP), run_name="__main__")

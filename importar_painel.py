"""Importa o painel.md para o banco (rode uma vez).

Online, o mais fácil é pelo próprio app: com o banco vazio ele pede o arquivo.

Uso:
    python importar_painel.py                 # usa painel.md desta pasta
    python importar_painel.py caminho/painel.md
    python importar_painel.py --force         # apaga o banco atual e importa de novo
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import db

LINHA_ITEM = re.compile(r"^(?P<ind>\s*)-\s+(?:\[(?P<x>[ xX])\]\s+)?(?P<txt>.+?)\s*$")
DATA = re.compile(r"\s*\|\s*(\d{4}-\d{2}-\d{2})\s*$")


def tipo_da_secao(nome: str) -> str:
    n = nome.lower()
    if n.startswith("ativos"):
        return "ativos"
    if n.startswith("rotina"):
        return "rotina"
    if n.startswith("análise") or n.startswith("analise"):
        return "analise"
    if n.startswith("agenda"):
        return "agenda"
    if n.startswith("futuro"):
        return "ideias"
    return "normal"


def separar_descricao(titulo: str) -> tuple[str, str | None]:
    """'Rotina (repete toda semana, ...)' -> ('Rotina', 'repete toda semana, ...').
    Parenteses curtos, como '(jun/2027)', ficam no nome."""
    m = re.match(r"^(.*?)\s*\(([^()]{10,})\)\s*$", titulo)
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return titulo.strip(), None


def limpar_banco(conn):
    conn.execute("DELETE FROM itens")
    conn.execute("DELETE FROM secoes")
    conn.execute("DELETE FROM meta")
    conn.commit()


def importar_texto(conn, texto: str) -> int:
    """Le o texto de um painel.md e grava no banco aberto. Retorna quantos itens."""
    secao_id = None
    subsecao = None
    ultimo_por_nivel: dict[int, int] = {}
    n = 0
    for linha in texto.splitlines():
        if linha.startswith("## "):
            nome, desc = separar_descricao(linha[3:])
            secao_id = db.criar_secao(conn, nome, tipo_da_secao(nome), desc)
            subsecao = None
            ultimo_por_nivel = {}
            continue
        if linha.startswith("### "):
            subsecao = linha[4:].strip()
            ultimo_por_nivel = {}
            continue
        m = LINHA_ITEM.match(linha)
        if not m or secao_id is None:
            continue
        nivel = len(m.group("ind").replace("\t", "  ")) // 2
        texto_item = m.group("txt")
        data = None
        md_ = DATA.search(texto_item)
        if md_:
            data = md_.group(1)
            texto_item = texto_item[: md_.start()].strip()
        else:
            solta = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", texto_item)
            if solta:
                data = solta.group(1)
        parent = ultimo_por_nivel.get(nivel - 1) if nivel > 0 else None
        iid = db.criar_item(conn, secao_id, texto_item, subsecao=subsecao, data=data, parent_id=parent)
        if (m.group("x") or "").lower() == "x":
            db.marcar_feito(conn, iid, True)
        ultimo_por_nivel[nivel] = iid
        n += 1
    db.resetar_rotina_se_preciso(conn)  # marca a semana atual como ja "zerada"
    return n


def importar(md: Path, caminho_db=None, force=False):
    """Importa para o SQLite (painel.db) ou, se houver DATABASE_URL, para o Postgres."""
    if db.usando_postgres():
        conn = db.conectar()
        destino = "Postgres (DATABASE_URL)"
        if force:
            limpar_banco(conn)
    else:
        caminho_db = Path(caminho_db or db.DB_PADRAO)
        if force and caminho_db.exists():
            caminho_db.unlink()
        conn = db.conectar(caminho_db)
        destino = str(caminho_db)
    if conn.execute("SELECT COUNT(*) FROM itens").fetchone()[0] and not force:
        print("O banco já tem itens. Use --force para apagar e importar de novo.")
        return conn
    n = importar_texto(conn, md.read_text(encoding="utf-8"))
    print(f"Importado: {n} itens em {conn.execute('SELECT COUNT(*) FROM secoes').fetchone()[0]} seções -> {destino}")
    return conn


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    md = Path(args[0]) if args else db.PASTA / "painel.md"
    if not md.exists():
        sys.exit(f"Não achei {md}. Coloque o painel.md nesta pasta ou passe o caminho.")
    importar(md, force="--force" in sys.argv)

"""Banco de dados do Painel.

Funciona de dois jeitos, sem mudar nada no app:
- No PC: SQLite, no arquivo painel.db (nao precisa instalar nada).
- Online (Streamlit Cloud): Postgres do Supabase, quando existe o segredo
  DATABASE_URL (em .streamlit/secrets.toml ou nas configuracoes do app).

A camada do Postgres imita o sqlite3 (mesmo SQL com "?", linhas com acesso
por nome e por posicao, lastrowid, IntegrityError), entao o app_simples.py
continua igual.
"""
from __future__ import annotations

import os
import re
import sqlite3
import threading
import time
from datetime import date, datetime, timedelta
from pathlib import Path

# O servidor do Streamlit Cloud roda em UTC. Sem isto, depois das 21h o
# painel ja acharia que e o dia seguinte.
os.environ.setdefault("TZ", "America/Sao_Paulo")
if hasattr(time, "tzset"):
    time.tzset()

PASTA = Path(__file__).resolve().parent
DB_PADRAO = PASTA / "painel.db"

# tipo da secao: ativos | rotina | analise | normal | agenda | ideias
SCHEMA = """
CREATE TABLE IF NOT EXISTS secoes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL UNIQUE,
    descricao   TEXT,
    tipo        TEXT NOT NULL DEFAULT 'normal',
    ordem       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS itens (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    secao_id        INTEGER NOT NULL REFERENCES secoes(id) ON DELETE CASCADE,
    subsecao        TEXT,                 -- ex.: "Extensão (326h)"; NULL = sem subtópico
    titulo          TEXT NOT NULL,
    notas           TEXT,
    data            TEXT,                 -- 'AAAA-MM-DD' ou NULL
    feito           INTEGER NOT NULL DEFAULT 0,
    feito_em        TEXT,                 -- data/hora em que foi marcado
    repete_semanal  INTEGER NOT NULL DEFAULT 0,  -- 1 = volta a ficar pendente toda segunda
    parent_id       INTEGER REFERENCES itens(id) ON DELETE CASCADE,  -- subtópico de outro item
    ordem           INTEGER NOT NULL DEFAULT 0,
    criado_em       TEXT NOT NULL,
    atualizado_em   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_itens_secao ON itens(secao_id, subsecao, ordem);
CREATE INDEX IF NOT EXISTS idx_itens_data  ON itens(data);

CREATE TABLE IF NOT EXISTS meta (
    chave TEXT PRIMARY KEY,
    valor TEXT
);
"""


def agora() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


SCHEMA_PG = """
CREATE TABLE IF NOT EXISTS secoes (
    id          SERIAL PRIMARY KEY,
    nome        TEXT NOT NULL UNIQUE,
    descricao   TEXT,
    tipo        TEXT NOT NULL DEFAULT 'normal',
    ordem       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS itens (
    id              SERIAL PRIMARY KEY,
    secao_id        INTEGER NOT NULL REFERENCES secoes(id) ON DELETE CASCADE,
    subsecao        TEXT,
    titulo          TEXT NOT NULL,
    notas           TEXT,
    data            TEXT,
    feito           INTEGER NOT NULL DEFAULT 0,
    feito_em        TEXT,
    repete_semanal  INTEGER NOT NULL DEFAULT 0,
    parent_id       INTEGER REFERENCES itens(id) ON DELETE CASCADE,
    ordem           INTEGER NOT NULL DEFAULT 0,
    criado_em       TEXT NOT NULL,
    atualizado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_itens_secao ON itens(secao_id, subsecao, ordem);
CREATE INDEX IF NOT EXISTS idx_itens_data  ON itens(data);
CREATE TABLE IF NOT EXISTS meta (
    chave TEXT PRIMARY KEY,
    valor TEXT
);
-- Bloqueia a API publica do Supabase para estas tabelas. O app entra como
-- dono das tabelas, entao continua lendo e gravando normalmente.
ALTER TABLE secoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE itens  ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta   ENABLE ROW LEVEL SECURITY;
"""


def url_postgres() -> str | None:
    """Endereco do Postgres (segredo DATABASE_URL), ou None para usar SQLite."""
    if os.environ.get("PAINEL_DB"):  # testes locais com outro .db
        return None
    url = os.environ.get("DATABASE_URL")
    if not url:
        try:
            import streamlit as st
            url = st.secrets.get("DATABASE_URL")
        except Exception:
            url = None
    return (url or "").strip() or None


def usando_postgres() -> bool:
    return url_postgres() is not None


class Linha:
    """Imita sqlite3.Row: linha["coluna"], linha[0], dict(linha), keys()."""
    __slots__ = ("_cols", "_vals", "_idx")

    def __init__(self, cols, vals):
        self._cols = cols
        self._vals = tuple(vals)
        self._idx = {c: i for i, c in enumerate(cols)}

    def __getitem__(self, k):
        if isinstance(k, (int, slice)):
            return self._vals[k]
        return self._vals[self._idx[k]]

    def keys(self):
        return list(self._cols)

    def __iter__(self):
        return iter(self._vals)

    def __len__(self):
        return len(self._vals)

    def __repr__(self):
        return f"Linha({dict(zip(self._cols, self._vals))!r})"


class _Cursor:
    def __init__(self, linhas, lastrowid=None, rowcount=-1):
        self._linhas = linhas
        self._pos = 0
        self.lastrowid = lastrowid
        self.rowcount = rowcount

    def fetchone(self):
        if self._pos >= len(self._linhas):
            return None
        r = self._linhas[self._pos]
        self._pos += 1
        return r

    def fetchall(self):
        r = self._linhas[self._pos:]
        self._pos = len(self._linhas)
        return r

    def __iter__(self):
        return iter(self.fetchall())


_INSERT_COM_ID = re.compile(r"^\s*INSERT\s+INTO\s+(secoes|itens)\b", re.I)


def _traduzir(sql: str) -> str:
    sql = sql.replace("%", "%%").replace("?", "%s")
    if _INSERT_COM_ID.match(sql) and "RETURNING" not in sql.upper():
        sql = sql.rstrip().rstrip(";") + " RETURNING id"
    return sql


class ConexaoPG:
    """Conexao unica com o Postgres, compartilhada pelo app inteiro.

    autocommit ligado: cada comando ja fica salvo (commit() nao faz nada).
    Se a conexao cair (o Supabase fecha conexoes paradas), reconecta sozinha.
    """
    _trava = threading.Lock()

    def __init__(self, url: str):
        self.url = url
        self._conn = None
        self._abrir()

    def _abrir(self):
        import psycopg
        self._conn = psycopg.connect(self.url, autocommit=True, prepare_threshold=None,
                                     connect_timeout=15)

    # Leituras ficam guardadas na memória e são reaproveitadas nos próximos cliques.
    # Qualquer escrita (salvar, marcar, excluir) apaga a memória; e, por garantia,
    # ela vence sozinha depois de CACHE_SEG segundos.
    CACHE_SEG = 120
    _cache: dict = {}
    _cache_t = 0.0

    def execute(self, sql: str, args=()):
        import psycopg
        q = _traduzir(sql)
        params = tuple(args) if args is not None else ()
        leitura = sql.lstrip().upper().startswith("SELECT")
        if leitura:
            with self._trava:
                if time.time() - ConexaoPG._cache_t > self.CACHE_SEG:
                    ConexaoPG._cache.clear()
                    ConexaoPG._cache_t = time.time()
                achou = ConexaoPG._cache.get((q, params))
            if achou is not None:
                return _Cursor(list(achou), None, len(achou))
        else:
            with self._trava:
                ConexaoPG._cache.clear()
        cur = self._executar(q, params, sql)
        if leitura:
            with self._trava:
                ConexaoPG._cache[(q, params)] = list(cur._linhas)
        return cur

    def _executar(self, q: str, params: tuple, sql: str):
        import psycopg
        for tentativa in (1, 2):
            try:
                with self._trava:
                    if self._conn is None or self._conn.closed:
                        self._abrir()
                    with self._conn.cursor() as cur:
                        cur.execute(q, params)
                        linhas = []
                        if cur.description is not None:
                            cols = [d.name for d in cur.description]
                            linhas = [Linha(cols, v) for v in cur.fetchall()]
                        lastrowid = None
                        if _INSERT_COM_ID.match(sql) and linhas:
                            lastrowid = linhas[0][0]
                            linhas = []
                        return _Cursor(linhas, lastrowid, cur.rowcount)
            except psycopg.IntegrityError as e:
                raise sqlite3.IntegrityError(str(e)) from e
            except psycopg.OperationalError:
                if tentativa == 2:
                    raise
                try:
                    self._conn.close()
                except Exception:
                    pass
                self._conn = None
                time.sleep(0.5)

    def executescript(self, script: str):
        for cmd in script.split(";"):
            codigo = "\n".join(l for l in cmd.splitlines() if not l.strip().startswith("--"))
            if codigo.strip():
                self.execute(codigo)

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass  # a conexao fica aberta e e reaproveitada


_pg: ConexaoPG | None = None
_pg_trava = threading.Lock()


def conectar_postgres(url: str | None = None) -> ConexaoPG:
    global _pg
    url = url or url_postgres()
    with _pg_trava:
        if _pg is None or _pg.url != url:
            _pg = ConexaoPG(url)
            _pg.executescript(SCHEMA_PG)
    return _pg


def conectar(caminho: str | Path | None = None):
    if usando_postgres():
        return conectar_postgres()
    conn = sqlite3.connect(str(caminho or DB_PADRAO))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    return conn


def banco_vazio(conn) -> bool:
    return conn.execute("SELECT COUNT(*) FROM secoes").fetchone()[0] == 0


def copiar_de_sqlite(origem: str | Path, destino) -> tuple[int, int]:
    """Copia secoes, itens e meta de um painel.db para o banco atual (vazio).

    Mantem os mesmos ids. Retorna (secoes, itens).
    """
    src = sqlite3.connect(str(origem))
    src.row_factory = sqlite3.Row
    secoes = src.execute("SELECT * FROM secoes ORDER BY id").fetchall()
    itens = src.execute("SELECT * FROM itens ORDER BY id").fetchall()
    meta = src.execute("SELECT * FROM meta").fetchall()
    src.close()
    for s in secoes:
        destino.execute("INSERT INTO secoes(id, nome, descricao, tipo, ordem) VALUES(?,?,?,?,?)",
                        (s["id"], s["nome"], s["descricao"], s["tipo"], s["ordem"]))
    cols = ["id", "secao_id", "subsecao", "titulo", "notas", "data", "feito", "feito_em",
            "repete_semanal", "parent_id", "ordem", "criado_em", "atualizado_em"]
    pendentes = list(itens)
    feitos: set[int] = set()
    while pendentes:  # pais antes dos filhos
        resto = []
        for it in pendentes:
            if it["parent_id"] and it["parent_id"] not in feitos:
                resto.append(it)
                continue
            destino.execute(f"INSERT INTO itens({','.join(cols)}) VALUES({','.join('?' * len(cols))})",
                            tuple(it[c] for c in cols))
            feitos.add(it["id"])
        if len(resto) == len(pendentes):
            raise ValueError("Itens com subtópico de um item que não existe.")
        pendentes = resto
    for m in meta:
        destino.execute("INSERT INTO meta(chave, valor) VALUES(?, ?) "
                        "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor", (m["chave"], m["valor"]))
    if isinstance(destino, ConexaoPG):  # ids novos continuam depois dos copiados
        for t in ("secoes", "itens"):
            destino.execute(f"SELECT setval(pg_get_serial_sequence('{t}', 'id'), "
                            f"COALESCE((SELECT MAX(id) FROM {t}), 0) + 1, false)")
    destino.commit()
    return len(secoes), len(itens)


# ---------- rotina semanal ----------

def segunda_da_semana(d: date | None = None) -> date:
    d = d or date.today()
    return d - timedelta(days=d.weekday())


def resetar_rotina_se_preciso(conn: sqlite3.Connection, hoje: date | None = None) -> bool:
    """Desmarca os itens com repete_semanal=1 uma vez por semana (a partir de segunda).

    Retorna True se desmarcou algo agora. Pode ser chamada sempre que o app
    abre ou o e-mail roda: so age uma vez por semana.
    """
    seg = segunda_da_semana(hoje).isoformat()
    row = conn.execute("SELECT valor FROM meta WHERE chave='ultimo_reset_rotina'").fetchone()
    if row and row["valor"] >= seg:
        return False
    conn.execute(
        "UPDATE itens SET feito=0, feito_em=NULL, atualizado_em=? WHERE repete_semanal=1 AND feito=1",
        (agora(),),
    )
    conn.execute(
        "INSERT INTO meta(chave, valor) VALUES('ultimo_reset_rotina', ?) "
        "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
        (seg,),
    )
    conn.commit()
    return True


# ---------- leitura ----------

def listar_secoes(conn):
    return conn.execute("SELECT * FROM secoes ORDER BY ordem, id").fetchall()


def listar_itens(conn, secao_id: int | None = None):
    sql = "SELECT * FROM itens"
    args: tuple = ()
    if secao_id is not None:
        sql += " WHERE secao_id=?"
        args = (secao_id,)
    sql += (" ORDER BY secao_id, (SELECT MIN(j.id) FROM itens j WHERE j.secao_id=itens.secao_id "
            "AND COALESCE(j.subsecao,'')=COALESCE(itens.subsecao,'')), ordem, id")
    return conn.execute(sql, args).fetchall()


def itens_por_tipo(conn, tipo: str, so_pendentes: bool = True):
    sql = ("SELECT i.*, s.nome AS secao_nome FROM itens i JOIN secoes s ON s.id=i.secao_id "
           "WHERE s.tipo=?" + (" AND i.feito=0" if so_pendentes else "") +
           " ORDER BY i.ordem, i.id")
    return conn.execute(sql, (tipo,)).fetchall()


def itens_com_data_entre(conn, inicio: date, fim: date, so_pendentes: bool = True):
    sql = ("SELECT i.*, s.nome AS secao_nome FROM itens i JOIN secoes s ON s.id=i.secao_id "
           "WHERE i.data IS NOT NULL AND i.data BETWEEN ? AND ?" +
           (" AND i.feito=0" if so_pendentes else "") + " ORDER BY i.data, i.id")
    return conn.execute(sql, (inicio.isoformat(), fim.isoformat())).fetchall()


def itens_atrasados(conn, hoje: date | None = None):
    hoje = hoje or date.today()
    return conn.execute(
        "SELECT i.*, s.nome AS secao_nome FROM itens i JOIN secoes s ON s.id=i.secao_id "
        "WHERE i.data IS NOT NULL AND i.data < ? AND i.feito=0 ORDER BY i.data",
        (hoje.isoformat(),),
    ).fetchall()


# ---------- escrita ----------

def criar_secao(conn, nome, tipo="normal", descricao=None, ordem=None) -> int:
    if ordem is None:
        ordem = (conn.execute("SELECT COALESCE(MAX(ordem),0)+1 FROM secoes").fetchone()[0])
    cur = conn.execute("INSERT INTO secoes(nome, descricao, tipo, ordem) VALUES(?,?,?,?)",
                       (nome, descricao, tipo, ordem))
    conn.commit()
    return cur.lastrowid


def atualizar_secao(conn, secao_id, **campos):
    permitidos = {"nome", "descricao", "tipo", "ordem"}
    campos = {k: v for k, v in campos.items() if k in permitidos}
    if not campos:
        return
    sets = ", ".join(f"{k}=?" for k in campos)
    conn.execute(f"UPDATE secoes SET {sets} WHERE id=?", (*campos.values(), secao_id))
    conn.commit()


def excluir_secao(conn, secao_id):
    conn.execute("DELETE FROM secoes WHERE id=?", (secao_id,))
    conn.commit()


def criar_item(conn, secao_id, titulo, subsecao=None, data=None, notas=None,
               repete_semanal=None, parent_id=None, ordem=None) -> int:
    if repete_semanal is None:
        tipo = conn.execute("SELECT tipo FROM secoes WHERE id=?", (secao_id,)).fetchone()
        repete_semanal = 1 if tipo and tipo["tipo"] == "rotina" else 0
    if ordem is None:
        ordem = conn.execute(
            "SELECT COALESCE(MAX(ordem),0)+1 FROM itens WHERE secao_id=? AND COALESCE(subsecao,'')=COALESCE(?,'')",
            (secao_id, subsecao)).fetchone()[0]
    t = agora()
    cur = conn.execute(
        "INSERT INTO itens(secao_id, subsecao, titulo, notas, data, feito, repete_semanal, parent_id, ordem, criado_em, atualizado_em) "
        "VALUES(?,?,?,?,?,0,?,?,?,?,?)",
        (secao_id, subsecao, titulo, notas, data, int(bool(repete_semanal)), parent_id, ordem, t, t))
    conn.commit()
    return cur.lastrowid


def atualizar_item(conn, item_id, **campos):
    permitidos = {"secao_id", "subsecao", "titulo", "notas", "data", "repete_semanal", "parent_id", "ordem"}
    campos = {k: v for k, v in campos.items() if k in permitidos}
    if not campos:
        return
    campos["atualizado_em"] = agora()
    sets = ", ".join(f"{k}=?" for k in campos)
    conn.execute(f"UPDATE itens SET {sets} WHERE id=?", (*campos.values(), item_id))
    conn.commit()


def marcar_feito(conn, item_id, feito: bool = True):
    conn.execute("UPDATE itens SET feito=?, feito_em=?, atualizado_em=? WHERE id=?",
                 (int(feito), agora() if feito else None, agora(), item_id))
    conn.commit()


def excluir_item(conn, item_id):
    conn.execute("DELETE FROM itens WHERE id=?", (item_id,))
    conn.commit()


def mover_item(conn, item_id, direcao: int):
    """Troca a ordem do item com o vizinho (direcao=-1 sobe, +1 desce) no mesmo grupo."""
    it = conn.execute("SELECT * FROM itens WHERE id=?", (item_id,)).fetchone()
    if not it:
        return
    irmaos = conn.execute(
        "SELECT id, ordem FROM itens WHERE secao_id=? AND COALESCE(subsecao,'')=COALESCE(?,'') "
        "AND COALESCE(parent_id,0)=COALESCE(?,0) ORDER BY ordem, id",
        (it["secao_id"], it["subsecao"], it["parent_id"])).fetchall()
    ids = [r["id"] for r in irmaos]
    i = ids.index(item_id)
    j = i + direcao
    if j < 0 or j >= len(ids):
        return
    ids[i], ids[j] = ids[j], ids[i]
    for pos, iid in enumerate(ids, start=1):
        conn.execute("UPDATE itens SET ordem=? WHERE id=?", (pos, iid))
    conn.commit()


def progresso(conn, secao_id) -> tuple[int, int]:
    """(feitos, total) de uma secao, contando so itens de primeiro nivel."""
    r = conn.execute(
        "SELECT SUM(feito) AS f, COUNT(*) AS t FROM itens WHERE secao_id=? AND parent_id IS NULL",
        (secao_id,)).fetchone()
    return int(r["f"] or 0), int(r["t"] or 0)


def puxar_do_postgres(url: str, destino) -> tuple[int, int]:
    """Copia o banco online (Supabase) por cima do banco local, do jeito que está."""
    src = ConexaoPG(url)
    secoes = [dict(r) for r in src.execute("SELECT * FROM secoes ORDER BY id").fetchall()]
    itens = [dict(r) for r in src.execute("SELECT * FROM itens ORDER BY id").fetchall()]
    meta = [dict(r) for r in src.execute("SELECT * FROM meta").fetchall()]
    destino.execute("PRAGMA foreign_keys = OFF")
    for tabela in ("itens", "secoes", "meta"):
        destino.execute(f"DELETE FROM {tabela}")
    for s in secoes:
        destino.execute("INSERT INTO secoes(id, nome, descricao, tipo, ordem) VALUES(?,?,?,?,?)",
                        (s["id"], s["nome"], s["descricao"], s["tipo"], s["ordem"]))
    cols = ["id", "secao_id", "subsecao", "titulo", "notas", "data", "feito", "feito_em",
            "repete_semanal", "parent_id", "ordem", "criado_em", "atualizado_em"]
    for it in itens:
        destino.execute(f"INSERT INTO itens({','.join(cols)}) VALUES({','.join('?' * len(cols))})",
                        tuple(str(it[c]) if hasattr(it[c], "isoformat") else it[c] for c in cols))
    for m in meta:
        destino.execute("INSERT INTO meta(chave, valor) VALUES(?,?)", (m["chave"], m["valor"]))
    destino.commit()
    destino.execute("PRAGMA foreign_keys = ON")
    return len(secoes), len(itens)


def progresso_todas(conn) -> dict[int, tuple[int, int]]:
    """(feitos, total) de todas as seções numa consulta só."""
    rows = conn.execute(
        "SELECT secao_id, SUM(feito) AS f, COUNT(*) AS t FROM itens "
        "WHERE parent_id IS NULL GROUP BY secao_id").fetchall()
    return {r["secao_id"]: (int(r["f"] or 0), int(r["t"] or 0)) for r in rows}

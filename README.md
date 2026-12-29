# Painel online: passo a passo

São 4 partes: GitHub (guarda o código), Supabase (guarda os itens), Streamlit
(deixa o app no ar) e o primeiro acesso. Leva uns 30 minutos.

Antes de tudo: descompacte o `painel-online.zip` numa pasta do PC.

## 1. GitHub

1. Entre em github.com e clique em **Sign up**. Crie a conta e confirme o e-mail.
2. No topo, clique em **+** > **New repository**.
3. Em **Repository name**, escreva `painel`. Pode deixar **Public**: os seus itens
   não ficam no GitHub, só o código. Clique em **Create repository**.
4. Na página que abriu, clique no link **uploading an existing file**.
5. Abra a pasta descompactada, selecione **tudo o que está dentro dela** (inclusive
   a pasta `.streamlit` e a pasta `static`) e arraste para a página.
6. Espere terminar de carregar e clique em **Commit changes**.
7. Confira se aparece a pasta `.streamlit` na lista. Se não aparecer:
   **Add file** > **Create new file**, escreva o nome `.streamlit/config.toml`,
   cole o conteúdo do arquivo `config.toml` da pasta e clique em **Commit changes**.

## 2. Supabase (o banco onde os itens ficam salvos)

1. Entre em supabase.com, clique em **Start your project** e escolha
   **Continue with GitHub**.
2. Clique em **New project**.
   - **Name:** `painel`
   - **Database Password:** use uma senha só com letras e números (sem símbolos)
     e anote. Você vai precisar dela daqui a pouco.
   - **Region:** escolha **East US (North Virginia)**. É a mais perto dos
     servidores do Streamlit, então o app fica mais rápido.
3. Clique em **Create new project** e espere uns 2 minutos.
4. No topo da página do projeto, clique em **Connect**.
5. Escolha a opção **Session pooler** e copie o endereço que começa com
   `postgresql://postgres.`
6. No endereço copiado, troque `[YOUR-PASSWORD]` pela senha que você anotou
   (apague os colchetes também). Guarde esse endereço completo.

Não precisa criar tabela nenhuma: o app cria sozinho na primeira vez.

## 3. Streamlit Cloud (deixar o app no ar)

1. Entre em share.streamlit.io e clique em **Continue with GitHub**.
   Autorize o acesso quando ele pedir.
2. Clique em **Create app** (canto de cima) e depois em **Yup, I have an app**.
3. Preencha:
   - **Repository:** `seu-usuario/painel`
   - **Branch:** `main`
   - **Main file path:** `streamlit_app.py`
   - **App URL:** escolha um nome, por exemplo `painel-joseph`
4. Clique em **Advanced settings**.
   - **Python version:** 3.12
   - **Secrets:** cole estas duas linhas, com os seus valores:
     ```
     SENHA = "a senha que você vai usar para entrar no painel"
     DATABASE_URL = "o endereço do Supabase da parte 2"
     ```
   Clique em **Save**.
5. Clique em **Deploy** e espere uns minutos.

## 4. Primeiro acesso

1. Abra o link do app e digite a SENHA.
2. Como o banco está vazio, ele pede um arquivo. Envie o seu `painel.md`
   (ou o `painel.db`, se você já marcou coisas no app do PC) e clique em **Importar**.
3. Pronto, o painel abre com os seus itens.

No celular: abra o link, marque **Continuar conectado neste aparelho** ao entrar
e use **Adicionar à tela inicial** do navegador. Esse link com a entrada guardada
funciona sem senha, então não mande ele para ninguém.

## Se algo der errado

- **"Falta a senha"**: a linha `SENHA` não está nos Secrets. No Streamlit, abra o
  app > **Settings** > **Secrets** e confira.
- **Erro de conexão ou "password authentication failed"**: o `DATABASE_URL` está
  com a senha errada ou ainda tem `[YOUR-PASSWORD]`. Corrija em **Settings** > **Secrets**.
- **App "dormindo"**: se ninguém abrir por um tempo, o Streamlit pede para
  acordar o app com um botão. Os itens não se perdem, estão no Supabase.
- **Supabase pausado**: no plano grátis, o projeto pausa depois de uns 7 dias sem
  uso. Se acontecer, entre no Supabase e clique em **Restore project**.
- **Trocar a senha do painel**: mude a linha `SENHA` nos Secrets. Isso também
  desliga os aparelhos que estavam com a entrada guardada.

## No PC, como antes

O `iniciar_painel.bat` da versão do PC continua funcionando com o `painel.db`
local, sem senha. Esta pasta online também roda no PC com
`python -m streamlit run streamlit_app.py`; sem Secrets, ela usa o `painel.db`.

<div align="center">

# Painel

**Organização pessoal rápida, bonita e boa no celular.**
Tarefas por seção, rotina que recomeça sozinha toda segunda e a Google Agenda no mesmo lugar.

[Ver a demonstração](https://todolist-web-one.vercel.app/?demo) · dados fictícios, nada é salvo

</div>

![Tela inicial no tema claro](docs/inicio-claro.png)

## O que ele faz

- **Início com o que importa agora:** o foco da semana, a rotina com "X de Y" e os próximos 7 dias, com os atrasados em destaque.
- **Seções e grupos:** cada objetivo vira uma seção, com grupos, subtópicos e progresso. Os concluídos ficam recolhidos no fim de cada grupo.
- **Rotina semanal:** itens que repetem voltam a ficar pendentes toda segunda, sem apagar o que outro aparelho já marcou na semana.
- **Adicionar rápido com data no texto:** "ligar no dentista sexta" ou "prova 15/01" já entram com a data certa.
- **Editar sem sair da tela:** concluir, criar subtópico, mover, mudar de seção, definir data e notas.
- **Google Agenda dentro do painel:** os eventos dos próximos 14 dias no mesmo estilo do resto, só para leitura.
- **Claro e escuro, celular e computador:** menu lateral no computador; no celular, abas no topo, botão de adicionar e janela que sobe de baixo.
- **Desfazer, busca e atalhos:** desfazer logo depois de concluir, busca em tudo, `N` para novo item e `/` para buscar.

| Projeto com grupos e subtópicos | Google Agenda no tema escuro |
| --- | --- |
| ![Seção de projeto](docs/projeto.png) | ![Agenda do Google no painel](docs/agenda-google.png) |

![No celular: tela inicial e janela de editar](docs/celular.png)

## Como foi feito

| Parte | Escolha |
| --- | --- |
| Interface | HTML, CSS e JavaScript puro, sem framework e sem etapa de build |
| Dados | [Supabase](https://supabase.com) (Postgres) com `supabase-js` |
| Login | Supabase Auth com e-mail e senha, cadastro público desligado |
| Segurança | Row Level Security: só quem está logado lê e grava |
| Agenda | Google Identity Services + Calendar API v3, escopo `calendar.readonly` |
| Hospedagem | [Vercel](https://vercel.com), pasta `web/` |
| Manutenção | GitHub Action que mantém o banco gratuito acordado a cada 3 dias |

**Por que os cliques são instantâneos:** tudo é carregado uma vez ao entrar e fica na memória do navegador. Cada mudança aparece na tela na hora e vai para o banco numa fila em segundo plano, na ordem certa. Se uma gravação falhar, um aviso aparece e nada some sem você ver.

**O que fica onde:** a chave publicável do Supabase vai no `config.js` (ela é pública por natureza e só funciona com as regras do banco). A senha do banco fica só nos Secrets do GitHub, para o Action. O token da Google Agenda fica só na sessão do navegador, dura 1 hora e nunca vai para o banco.

## Estrutura

```
web/
  index.html        página única
  app.js            interface, dados em memória e fila de gravação
  estilo.css        visual (variáveis para claro e escuro)
  config.js         endereço do Supabase, chave publicável e Client ID do Google
  demo.js           modo demonstração (?demo), com dados inventados
  vendor/           supabase-js
  fonts/  icones/   fontes, ícones e ícones do app
.github/workflows/  manter-supabase.yml
```

## Rodar e publicar

1. **Supabase:** crie um projeto com as tabelas `secoes`, `itens` e `meta`, crie o seu usuário em Authentication, desligue novos cadastros e ative as regras de acesso (RLS) para o papel `authenticated`.
2. **Configuração:** em `web/config.js`, coloque o endereço do projeto, a chave publicável e, se quiser a agenda, o Client ID OAuth (tipo Web) do Google com a origem do seu site.
3. **Local:** sirva a pasta `web/` com qualquer servidor estático, por exemplo `python3 -m http.server -d web 8000`, e abra `http://localhost:8000/?demo` para ver sem banco.
4. **Vercel:** importe o repositório, escolha `web` como Root Directory e o preset **Other**, sem comando de build.
5. **Banco acordado:** cadastre o secret `DATABASE_URL` no GitHub para o Action rodar.

---

Feito por [@JoseClaudiolima](https://github.com/JoseClaudiolima).

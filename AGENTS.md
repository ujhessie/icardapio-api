# Sistema Delivery — Guia do Projeto

Sistema de **cardápio digital + gestão de pedidos** para restaurantes, no modelo **multi-loja (SaaS)**.
Referência de mercado: Instadelivery — mas com menos recursos e mais rápido.

**Projeto no ar:** `https://icardapio.vercel.app` (site) e `https://icardapio-api.vercel.app/api` (API).

> O sistema são **dois repositórios** separados: `icardapio-api` (Express + Mongo) e
> `icardapio-front` (React + Vite). Este guia é o mesmo nos dois — ele descreve o sistema
> inteiro, não só metade dele.

**Fase atual (02/12/2026): MVP em operação — tudo o que está na tela é real.**
O layout e o fluxo já foram validados com o Jesse e não existe mais tela de protótipo.
Daqui para frente, feature nova entra **real**: model, rota, serviço, tela e doc na mesma
tarefa. O que ainda falta está na seção 10.

> Este arquivo é o **contrato** do projeto. Se algo aqui conflitar com o que você lembra,
> vale o que está escrito aqui. Mudou uma decisão? Atualize este arquivo na mesma tarefa.

---

## 1. O que está pronto (tudo real)

| Área | Estado |
|---|---|
| Login, cadastro, superadmin e CRUD de lojas | real (API + banco) |
| Usuários no superadmin (editar e-mail/senha, deslogar um ou todos) | real (API + banco + sessão invalidável) |
| Cardápio v2 (categorias com descrição e capa, produtos com preço promocional e destaque, arrastar para ordenar, busca e filtros) | real (API + banco) |
| Bairros, taxa e tempo de entrega | real (API + banco) |
| Cardápio público (carrossel de capas, aviso, busca, modal, rodapé, preço promocional e destaques) | real (API + polling) |
| Carrinho, checkout (delivery e retirada) e acompanhamento | real (API + polling de 3s) |
| Pedidos no painel (quadro, histórico, busca, período, edição) | real (API + polling de 5s) |
| Pedido lançado pelo painel (delivery, mesa, balcão) | real (API + banco) |
| Fluxo configurável (etapas, auto-aceite, tempos e marcos) | real (API + banco) |
| Balcão com link exclusivo (modo cliente / link / off) | real (API + banco) |
| Horário de funcionamento (grade + datas especiais + interruptor) | real (API + banco) |
| Histórico do cliente ("Meus pedidos") | real (API + ids no `localStorage`) |
| Aviso de pedido novo: sino, som, popup e push no aparelho | real (PWA + Web Push) |
| Configurações da loja (atendimento, horários, identidade) | real (API + banco) |
| Landing de self-service em `/` | real (site) |

Regras da fase:

1. **Tela nova é real.** Se algum dia precisar de protótipo, ele vive na memória da página,
   leva a etiqueta "protótipo" e não cria endpoint, model nem campo no banco. Hoje não existe
   nenhum — e transformar protótipo em real só com o Jesse mandando.
2. **Toda tela segue o design system** (`estilos/variaveis.css` + `estilos/painel.css`): CSS puro,
   uma família só — **Poppins** (400/500/600/700, auto-hospedada em `public/fontes/`) — e destaque
   laranja `#F4500A` (`#C63E05` no hover). O painel usa a paleta quente do Figma: fundo `#F6F3EC`,
   coluna `#EDE8DE`, texto `#0B0B0B`, fraco `#6E6E69`, borda `#E3E3DF`, raio 10–12px e lateral
   preta de 260px. O público usa a cor da loja. Navegação do painel: Cardápio com submenu,
   Horários como item próprio, filtros de status dentro de Pedidos e "Mais" no celular.
3. **Toda tela tem URL**, estado vazio, hover, foco visível, texto em português e funciona em 320px.
4. **Celular é primeira classe**: painel, cardápio, checkout e acompanhamento são desenhados no
   toque primeiro, não como sobra do desktop.

---

## 2. Stack

| Camada | Tecnologia |
|---|---|
| Front | React 18 + Vite (JSX, **JavaScript puro**) |
| Rotas do front | React Router |
| Estilo | **CSS puro** (arquivos `.css` por escopo) |
| Back | Node.js + Express |
| Banco | MongoDB Atlas + Mongoose |
| Tempo real | polling (3s no pedido, 5s no painel) + Web Push |
| Autenticação | JWT + bcryptjs |
| Imagens | Cloudinary (upload assinado direto do navegador) |
| Deploy | Vercel (front estático + API serverless) + MongoDB Atlas |

Ambiente: Node 24, npm 11, Windows. Back em ESM (`"type": "module"`).
O front é PWA: `manifest.webmanifest` com `start_url` em `/admin`.

---

## 3. Como rodar (desenvolvimento é local)

Os dois projetos são independentes e rodam em **dois terminais**. Não existe mais
`npm run dev` único na raiz.

```bash
# uma vez em cada pasta (e de novo depois de clonar em outra máquina)
npm install

# terminal 1 — API
cd "D:\Projetos Dev\icardapio-api"
& npm.cmd run dev

# terminal 2 — front
cd "D:\Projetos Dev\icardapio-front"
& npm.cmd run dev -- --host 0.0.0.0
```

| O quê | Endereço |
|---|---|
| Front (seu PC) | http://localhost:5173 |
| Front (celular no mesmo Wi-Fi) | http://192.168.100.61:5173 (confira o IP com `ipconfig`) |
| API | http://localhost:4000/api |
| Saúde da API | http://localhost:4000/api/saude |

**Antes de testar, confira `/api/saude`.** Se o banco não estiver conectado, o front mostra
"Não foi possível falar com o servidor" — e o problema é a API, não a tela.

O `--host 0.0.0.0` é o que libera abrir no celular (e é obrigatório para testar push).

Superadmin: `& npm.cmd run criar-superadmin` dentro de `icardapio-api`.
Backup de produção: `& npm.cmd run backup:prod` dentro de `icardapio-api` (veja abaixo).

### O `.env` NÃO vem do git

Ele guarda a senha do banco, então é ignorado de propósito. Em máquina nova:

```powershell
cd "D:\Projetos Dev\icardapio-api"
copy .env.example .env     # preencha MONGODB_URI e JWT_SEGREDO
```

Sem isso a API **não sobe**: o `env.js` falha cedo com "Variável de ambiente faltando".
No front não existe `.env` local necessário — o proxy do Vite resolve.

### Produção e desenvolvimento têm bancos separados

Mesmo cluster e mesmo usuário do Atlas, mas dois bancos:

- **Produção** (Vercel, `MONGODB_URI` do ambiente Production): `sistema-delivery-prod`.
  Nasceu limpo em 28/12/2026, só com o superadmin; a loja real é criada pelo painel.
- **Desenvolvimento** (`.env` local): `sistema-delivery-dev`, cópia do banco antigo
  (lojas, pedidos e produtos de teste). O Preview da Vercel também aponta para ele.

Trocar de banco é só mudar o nome depois do `.net/` no `MONGODB_URI`. O `.env` local
**nunca** aponta para produção: script que precise falar com o banco real (backup,
correção pontual) recebe o `MONGODB_URI` de produção explicitamente, e o comando é
rodado de propósito. Consequência prática: **pedido criado em `localhost` não aparece
no painel de produção**, e teste local não suja nem apaga dado real. Pedido de cliente
de verdade fica só em produção, cujo backup é o local feito neste PC (o Atlas M0 não
tem backup automático no plano).

### Backup de produção (neste PC)

`& npm.cmd run backup:prod` (dentro de `icardapio-api`) lê o login do Atlas do `.env`
local, troca só o nome do banco para `sistema-delivery-prod` (conexão só de leitura) e
grava um arquivo EJSON por coleção + `manifesto.json` em
`C:\Users\Jesse\backups\icardapio\producao\AAAA-MM-DD` (fora dos repositórios), mantendo
30 dias e anotando cada execução em `backup.log`. A tarefa do Agendador de Tarefas do
Windows `icardapio-backup-prod` roda todo dia às 12:00 e, se o PC estava desligado, roda
na próxima vez que o usuário Jesse estiver logado. A pasta pode ser trocada por
`BACKUP_PASTA`. Restaurar é **sempre manual e deliberado**: importar os EJSON para um
banco novo e conferir as contagens contra o manifesto — nunca automático.

### CORS só importa em produção

Em dev o front chama `/api` e o Vite repassa pra porta 4000 (`vite.config.js`): não há
CORS no caminho e não se mexe em `VITE_URL_API` na máquina local.
Em produção o front aponta direto pra API (`VITE_URL_API`) e a API libera a origem do
site (`URL_FRONT`). Site publicado com erro de CORS = problema em `URL_FRONT`, não no código.

### Tempo real é igual nos dois ambientes

A API ainda sobe servidor com Socket.io localmente (`src/server.js`), mas o front
**não usa mais** — usa polling (`src/servicos/tempoReal.js`) tanto no PC quanto na
Vercel. O que se testa local é exatamente o que o cliente vê no ar, com os mesmos
~3s de atraso. **Não trate isso como bug de desenvolvimento.**

### Deploy

Push no `main` de cada repositório → a Vercel publica sozinha (os dois projetos já estão
ligados ao GitHub). Não é preciso abrir o painel.

| Projeto na Vercel | Repositório | Variáveis |
|---|---|---|
| `icardapio-api` | `icardapio-api` | `MONGODB_URI`, `JWT_SEGREDO`, `JWT_EXPIRA_EM`, `URL_FRONT` |
| `icardapio` | `icardapio-front` | `VITE_URL_API` |

`VITE_URL_API` só passa a valer no próximo build (o Vite grava no bundle).
`URL_FRONT` exige redeploy da API pra valer.
As chaves de push (VAPID) **não precisam de variável**: são geradas uma vez e guardadas
na coleção `Configuracao`. Se quiser fixá-las, use `VAPID_PUBLICA` / `VAPID_PRIVADA`.

> **Atenção no PowerShell desta máquina:** o `npm` é bloqueado por execution policy.
> Use `cmd /c "npm run dev"`, `& npm.cmd run dev` ou abra o terminal no CMD.

---

## 4. Estrutura de pastas

Dois repositórios, duas pastas locais.

```
icardapio-api/                 ← repositório da API (Express + Mongo)
├── AGENTS.md                  ← este guia
├── README.md
├── vercel.json                ← rewrite e região da Vercel
├── api/index.js               ← porta de entrada da Vercel (serverless)
└── src/
    ├── server.js              ← HTTP + Socket.io + Express (só no seu PC)
    ├── app.js                 ← middlewares e montagem das rotas
    ├── config/                ← env.js, db.js (conexão com cache), constantes.js
    ├── models/                ← um arquivo por coleção
    ├── modules/               ← uma pasta por assunto (routes/controller/service)
    ├── middlewares/           ← autenticar, exigirSuperadmin, tratarErro
    ├── lib/                   ← push.js, cloudinary.js, pedidoPublico.js, horario.js,
    │                            socket.js, ApiError.js, asyncHandler.js
    └── scripts/               ← criar-superadmin.js, backup-producao.js, seed.js
```

```
icardapio-front/               ← repositório do site (React + Vite)
├── AGENTS.md                  ← este guia (o mesmo dos dois)
├── README.md
├── vercel.json                ← rewrite de SPA (senão F5 em rota interna dá 404)
├── index.html
├── public/                    ← manifest, ícones e fontes
└── src/
    ├── main.jsx, App.jsx
    ├── estilos/               ← variaveis.css, global.css, fontes.css, painel.css
    ├── rotas/                 ← rotas.jsx, RotaProtegida.jsx, RotaDaLoja.jsx
    ├── paginas/
    │   ├── publico/           ← landing, cardápio, checkout, acompanhar, meus pedidos, cadastro
    │   └── admin/             ← login, painel, pedidos, cardápio, delivery, configurações
    ├── componentes/           ← comuns/, publico/, admin/
    ├── servicos/              ← api.js, tempoReal.js, notificacoes.js, som.js + um por recurso
    ├── contextos/             ← Auth, Carrinho, Loja
    ├── hooks/
    └── utils/
```

**Onde cada arquivo novo vai:**

| Estou criando... | Vai em |
|---|---|
| Rota nova da API | `icardapio-api/src/modules/<assunto>/<assunto>.routes.js` |
| Regra de negócio | `service.js` do módulo — **nunca** no controller |
| Campo novo no banco | `icardapio-api/src/models/` **e** `docs/modelo-de-dados.md` |
| Tela nova | `icardapio-front/src/paginas/<publico ou admin>/` |
| Peça reutilizável | `icardapio-front/src/componentes/` |
| Chamada de API | `icardapio-front/src/servicos/` |
| Estado compartilhado | `icardapio-front/src/contextos/` |
| Decisão de arquitetura | `docs/decisoes.md` + seção 9 daqui |

**Regra das pastas:** só crie pasta quando ela tiver **3 arquivos ou mais**.
Camada abstrata ("repositories", "entities", "helpers genéricos") só atrapalha.

---

## 5. Padrões de código

- **JavaScript puro.** Sem TypeScript, sem `any`, sem JSDoc gigante.
- `import`/`export` (ESM) em todos os arquivos.
- **Nomes em português**: variáveis, funções, arquivos, rotas, campos do banco.
- Componentes e models em `PascalCase` (`CardapioLoja.jsx`, `Pedido.js`).
- Funções e variáveis em `camelCase` (`buscarPedidos`, `taxaEntrega`).
- Constantes globais em `MAIUSCULAS_COM_UNDERLINE` (`STATUS_PEDIDO`).
- `async/await` sempre — nunca `.then()`.
- Erros do back: `throw new ApiError(404, 'Pedido não encontrado')` + `asyncHandler`.
- CSS: classes em `kebab-case`, cores e espaçamentos em variáveis no `:root`.
- Comentário só quando explica **por quê** — não repita o que o código já diz.
- **Design System é a fonte visual**: antes de criar tela ou componente, consulte
  `/design-system` (`src/paginas/DesignSystem.jsx`). Se o padrão existir, reuse; se não existir,
  crie em tela real e registre na página **na mesma tarefa**.

---

## 6. Modelo de dados (resumo)

Detalhes completos em [`docs/modelo-de-dados.md`](docs/modelo-de-dados.md).

| Coleção | Campos principais |
|---|---|
| **Loja** | nome, slug, telefone, endereco, logo, capa/capas, aviso, corPrimaria, aberta, horarios, datasEspeciais, redesSociais, mostrarHorarios, tempos, fluxoPedidos, `situacao`, proximoNumero |
| **Usuario** | nome, email, senhaHash, papel (`superadmin` \| `dono` \| `atendente`), lojaId, ativo, `versaoSessao` |
| **Categoria** | lojaId, nome, descricao, capa, ordem, ativa |
| **Produto** | lojaId, categoriaId, nome, descricao, preco, precoPromocional, destaque, imagem, disponivel, ordem |
| **Bairro** | lojaId, nome, taxaEntrega, tempoEstimado, ativo |
| **Pedido** | lojaId, numero, cliente, tipo (`delivery` \| `balcao` \| `mesa`), mesa, endereco, bairroId, taxaEntrega, itens[], totais, status, pagamento, aceitoAutomaticamente, arquivado, marcos |
| **Configuracao** | chave/valor único por instalação (hoje: chaves VAPID do push) |
| **InscricaoPush** | lojaId, endpoint, chaves, navegador (um registro por aparelho) |

Status do pedido: `novo → aceito → preparando → pronto → saiu_entrega → entregue`
(e `cancelado` a qualquer momento antes de entregue). A ordem é a régua, mas o status
**pode voltar** uma etapa — ver regra 5.

---

## 7. Rotas da API (resumo)

Detalhes em [`docs/rotas-api.md`](docs/rotas-api.md). Todas começam com `/api`.

- `GET /api/saude` — status da API e do banco
- `POST /api/auth/login` — login do lojista · `GET /api/auth/eu` — usuário logado
- `POST /api/cadastro` — cadastro público (loja nasce `pendente`)
- `/api/lojas` — CRUD de lojas (superadmin) · `/api/minha-loja` — a própria loja
- `/api/super/resumo` — panorama do superadmin
- `/api/super/usuarios` — `GET /` lista · `PATCH /:id` (`{ email?, senha? }`) · `POST /:id/deslogar` · `POST /deslogar-todos` (exceto quem chamou)
- `/api/cardapio` — categorias e produtos · `/api/bairros` — bairros e taxas. No cardápio:
  `PATCH /cardapio/categorias/ordem` (`{ ids }` com todas as categorias da loja) e
  `PATCH /cardapio/produtos/ordem` (`{ categoriaId, ids }` com todos os produtos da categoria)
  reordenam em lote; `PATCH /cardapio/categorias/:id` aceita `descricao` e `capa`;
  `PATCH /cardapio/produtos/:id` aceita `precoPromocional` e `destaque`
- `/api/pedidos` — painel: `GET /` (filtros `status`, `hoje`, `arquivados`, `busca`,
  `periodo`, `pagina`, `limite`, `tudo`), `POST /`, `GET /:id`, `PATCH /:id` (editar),
  `PATCH /:id/status`, `PATCH /:id/arquivar`, `DELETE /:id`, `GET /resumo`, `GET /estatisticas`
- `/api/publico/:slug` — cardápio, criação e acompanhamento **sem login** (no modo `link`,
  o cardápio recebe `?codigo=` e o pedido recebe `codigoBalcao` no body)
- `/api/uploads/assinatura` — assinatura do Cloudinary (nunca recebe arquivo)
- `/api/push` — `GET /chave`, `POST /inscricao`, `DELETE /inscricao`, `POST /teste`

---

## 8. Regras de negócio que não podem ser quebradas

1. **`lojaId` sempre.** Toda consulta ao banco filtra por `lojaId`, exceto superadmin.
2. **`lojaId` nunca vem do body.** Ele vem do token JWT. Body com `lojaId` é ignorado.
3. **Preço congelado.** O item do pedido guarda `nome` e `precoUnitario` do momento da compra.
   Editar um pedido em andamento **mantém o preço dos itens que já estavam nele**.
4. **Taxa de entrega vem do bairro**, calculada no back. O front nunca envia o valor da taxa.
5. **Status anda para frente e pode voltar uma etapa** (`PATCH /:id/status`), porque quem
   atende clica cedo demais e precisa corrigir. Voltar apaga os marcos das etapas que
   deixaram de existir. `cancelado` é final e pedido `entregue` não muda.
6. **Slug da loja é único** e não muda depois de criado (é a URL pública do cliente).
7. **Número do pedido é sequencial por loja**, não global (`$inc` atômico em `proximoNumero`).
8. **Nenhuma senha em texto puro.** Sempre `bcryptjs`.
9. **Pedido público só é criado se a loja estiver `aberta` e `ativa`.** Pedido lançado pelo
   painel ignora o horário — o lojista sabe o que está fazendo.
10. **Loja `pendente` ou `suspensa` não aparece no público** e não aceita pedido.
11. **`situacao` é do superadmin, `aberta` é do dono.** Nenhum dos dois mexe no outro.
12. **Cadastro público sempre nasce `pendente`** — não existe caminho que pule a aprovação.
13. **Preço e taxa em centavos no banco.** O front converte reais ↔ centavos; o back valida inteiro.
14. **Arquivar não apaga.** O pedido sai do quadro mas continua no banco e nos
    relatórios. Só pedido `entregue` ou `cancelado` pode ser arquivado — pedido em
    andamento não pode sumir da fila.
15. **Remover apaga de verdade e só vale para `cancelado`.** É faxina, não rotina:
    apagar pedido entregue furaria o faturamento.
16. **Pedido novo chega ao painel por polling** (`servicos/tempoReal.js`): a tela consulta a
    cada 5s e recarrega quando algo muda. A Vercel não mantém conexão aberta, e o polling
    sempre lê a verdade do banco — funciona mesmo com várias instâncias ao mesmo tempo.
17. **O cliente acompanha o pedido pelo mesmo canal**, consultando a cada 3s (15s quando o
    pedido já terminou), sem login — o id do pedido é o segredo, igual ao link.
    O que vai para o cliente é sempre `pedidoPublico()`, nunca o documento cru.
18. **Push é aviso extra, não a única fonte.** O quadro continua com polling, sino e popup;
    se o push falhar, o pedido não pode passar despercebido.
19. **A inscrição de push é do aparelho, não do usuário.** O `endpoint` identifica a inscrição;
    reinscrever atualiza o mesmo registro. Inscrição morta (404/410) é apagada na hora.
20. **Balcão segue o modo da loja**: `cliente` (qualquer um retira), `link` (só com o código
    do endereço exclusivo) ou `off`. Gerar novo link **rotaciona o código** e derruba o antigo.
21. **Upload nunca passa pela API.** A rota só devolve a assinatura; o arquivo vai do navegador
    direto para o Cloudinary, dentro de uma pasta por loja.
22. **Capas e redes têm teto**: até **5 capas** no carrossel e **6 redes** no rodapé.
    `capa` espelha sempre a primeira arte de `capas` (é o que loja antiga lê).
23. **Auto-aceite** grava `aceitoAutomaticamente` e o marco `aceitoEm` na criação, para o
    contador da etapa não começar errado.
24. **Telefone do cliente**: obrigatório no pedido público, opcional no pedido do painel
    (mesa e balcão nem sempre têm).
25. **Itens do pedido público precisam estar disponíveis**; no pedido do painel, item
    indisponível pode ser lançado (o lojista está montando o pedido, não vendendo do cardápio).
26. **Preço promocional só vale quando é inteiro ≥ 0 e menor que o preço normal.** Gravar promoção
    igual ou maior que o preço é recusado (400); se o preço normal baixar e cruzar a promoção
    já salva, o `PATCH` só com `preco` também é recusado. O preço efetivo (`precoEfetivo`) é a
    promoção quando válida, senão o preço normal — e é ele que o público mostra, o carrinho
    guarda, o checkout repete e o pedido cobra. Promoção inválida no banco é ignorada no cálculo.
27. **Destaques primeiro no cardápio público.** Produtos com `destaque: true` abrem a categoria;
    dentro de cada grupo vale a ordem manual. O selo "Em destaque" e o preço antigo riscado são
    só apresentação — o pedido sempre recalcula o preço no back.
28. **Reordenar é em lote e pela lista completa.** O endpoint recebe todos os ids (categorias da
    loja ou produtos da categoria) e grava `ordem` 1..n na sequência enviada. Lista incompleta,
    com id repetido, de outra loja ou de outra categoria é recusada (400) — nada é gravado pela
    metade. Produto novo nasce no fim da categoria (maior `ordem` + 1).
29. **Categoria com produtos não pode ser excluída** (400 com `bloqueio`): o lojista precisa
    mover ou excluir os itens antes. O front mostra o aviso com um único botão "Entendi".
30. **Sessão vale enquanto `versaoSessao` bater.** O JWT carrega a versão e `autenticar` compara
    com a do banco; divergiu, responde 401 `"Sessão encerrada. Entre de novo."`. Deslogar é
    `$inc` em `versaoSessao` (um usuário ou todos, exceto o superadmin que clicou); token antigo
    sem o claim conta como 0. Trocar e-mail ou senha **não** derruba sessão — só Deslogar.
31. **Senha nova tem de 8 a 100 caracteres** (`SENHA_MIN`/`SENHA_MAX` em `constantes.js`, back e
    front): cadastro público, loja criada manualmente e edição pelo superadmin. Login não
    revalida tamanho — senha antiga menor continua entrando. O hash nunca sai da API.
32. **401 no front só derruba a sessão em chamada autenticada.** `requisitar` chama o tratador do
    `AuthProvider` quando leva 401 com token, exceto `/auth/login` (senha errada) e `/auth/eu`
    (checagem inicial): apaga o token, volta para `/admin/login` e mostra o aviso de sessão
    encerrada.

---

## 9. Decisões tomadas

Histórico completo em [`docs/decisoes.md`](docs/decisoes.md).

| Data | Decisão |
|---|---|
| 02/11/2026 | Front e back separados: Vite + React e Express (didático, sem CORS escondido) |
| 02/11/2026 | Multi-loja desde o início, com `lojaId` em todas as coleções |
| 02/11/2026 | MongoDB Atlas grátis desde o desenvolvimento (mesmo banco do futuro deploy) |
| 02/11/2026 | Login com email + senha, JWT e papel `superadmin` |
| 02/11/2026 | JavaScript puro e CSS puro — sem TypeScript e sem framework de CSS |
| 02/11/2026 | Cadastro público com aprovação: loja nasce `pendente` e o superadmin libera |
| 02/11/2026 | Rotas da loja usam `exigirLoja`; superadmin fica fora do cardápio e bairros |
| 02/11/2026 | Cardápio público em uma resposta só (`GET /api/publico/:slug`) |
| 02/11/2026 | Carrinho no `localStorage`, separado por slug; preço recalculado no back |
| 03/11/2026 | Horários reais: grade da semana + datas especiais; o interruptor é a última palavra |
| 03/11/2026 | Histórico do cliente sem login: só os ids ficam no `localStorage` |
| 03/11/2026 | "Repetir pedido" joga itens no carrinho com preço de hoje — nunca cria pedido direto |
| 04/11/2026 | Checkout em página única; dados do cliente lembrados só no aparelho |
| 04/11/2026 | Nome do produto: **iCardápio** (`icardapio.vercel.app`) |
| 04/11/2026 | Deploy na Vercel: API serverless (`api/index.js`) e tempo real por polling |
| 07/11/2026 | Quadro de pedidos com CSS próprio (`Pedidos.css`), uma etapa por vez no celular |
| 08/11/2026 | Upload assinado direto no Cloudinary; a API só assina, nunca recebe arquivo |
| 08/11/2026 | Tipografia própria servida pelo projeto (Inter, Fraunces, JetBrains Mono) |
| 09/11/2026 | Fluxo de pedidos configurável por loja (etapas visíveis + auto-aceite) |
| 10/11/2026 | Pedido lançado pelo painel (delivery, mesa, balcão) entra na mesma fila |
| 10/11/2026 | Pedido em andamento pode ser editado; item antigo mantém o preço da compra |
| 12/11/2026 | Balcão com link exclusivo e código de 6 caracteres; gerar novo derruba o antigo |
| 13/11/2026 | Rodapé do cardápio com endereço, redes sociais e grade de horários |
| 16/11/2026 | Landing de self-service na raiz; cardápio público com tipografia de título própria |
| 19/11/2026 | Carrossel de até 5 capas + aviso curto no topo do cardápio |
| 20/11/2026 | Histórico com busca, período e paginação; painel enxuto no topo |
| 23/11/2026 | Configurações e Pedidos viram grupos na lateral, com subrotas reais |
| 28/11/2026 | Sino/som/popup como aviso local; não substitui o polling |
| 02/12/2026 | Push no aparelho (PWA) por loja, com VAPID no banco e inscrição por endpoint |
| 02/12/2026 | `/design-system` vira a fonte visual: consultar antes de criar e registrar o padrão novo na mesma tarefa |
| 02/12/2026 | Fora a serifada: Inter assume o h1 (peso 650); Fraunces e seu arquivo saem do projeto |
| 16/12/2026 | Limite de requisições no Mongo (compartilhado no serverless): pedido público 8/10min por IP + 3 pedidos em aberto por telefone/loja; login 10/15min por IP+e-mail; cadastro 3/hora; teto geral 600/min; campos e pedido com tamanho máximo |
| 12/12/2026 | Design v2: Poppins única, paleta quente e navegação do Figma; `/admin/pedidos` migrado primeiro |
| 12/12/2026 | Card de pedido fiel ao Figma: barra de ações segmentada, endereço clicável, tempo total, validação do novo pedido e cor da etapa no topo da coluna |
| 20/12/2026 | Cardápio v2: categoria com descrição e capa, produto com preço promocional e destaque, reordenação em lote, exclusão bloqueada de categoria com itens; público mostra promoção, preço antigo e "Em destaque" |
| 26/12/2026 | Checkout: máscara de telefone brasileira no campo Telefone / WhatsApp, com normalização de DDI/zero em número colado e cursor preservado |
| 26/12/2026 | Alarme de pedido novo: mesmo sino agudo (B5/E5) com harmônicos curtos e fracos, compressor master e ganho para pico 0,94; rajada com 3 toques a cada 3 s e pausa de 16 s |
| 28/12/2026 | Ambientes separados no Atlas: produção em `sistema-delivery-prod` (Vercel Production, só o superadmin novo) e desenvolvimento em `sistema-delivery-dev` (cópia do banco antigo, `.env` local e Preview); `JWT_SEGREDO` diferente por ambiente |
| 28/12/2026 | Backup diário de produção para este PC: `npm run backup:prod` exporta EJSON + manifesto em `C:\Users\Jesse\backups\icardapio\producao`, guarda 30 dias e roda pelo Agendador às 12:00 (`icardapio-backup-prod`); restauração é manual |
| 28/12/2026 | Seção Usuários no superadmin: `versaoSessao` no JWT/banco para deslogar um ou todos sem estado, edição de e-mail/senha (mínimo 8, inclusive do próprio superadmin), 401 global no front com aviso de sessão encerrada |

---

## 10. Checklist do projeto

### Feito
- [x] Fase 0 — estrutura, Atlas, `/api/saude`, front base, docs e git
- [x] Fase 1 — models `Loja`/`Usuario`, login JWT, superadmin, CRUD de lojas e painel
- [x] Fase 1.5 — cadastro público com aprovação e painel do superadmin
- [x] Fase 2 — CRUD de cardápio e bairros, com `/admin/cardapio` e `/admin/delivery`
- [x] Fase 3 — loja pública: cardápio, carrinho, checkout e acompanhamento
- [x] Fase 4.0 — `/admin/pedidos` com dados reais, arquivar/desarquivar e apagar cancelado
- [x] Fase 4.1 — acompanhamento do cliente ao vivo
- [x] Fase 4.2 — `/admin/horarios` real: grade, datas especiais e interruptor
- [x] Fase 4.3 — "Meus pedidos" do cliente, com status fresco e "repetir pedido"
- [x] Fase 4.4 — cardápio público redesenhado: capa, lista em colunas, modal e categorias fixas
- [x] Fase 4.5 — checkout em página única e acompanhamento com WhatsApp e repetir
- [x] Fase 4.6 — deploy na Vercel: API serverless e tempo real por polling
- [x] Fase 4.7 — quadro de pedidos com `Pedidos.css`, arrastar e soltar e gaveta de cancelados
- [x] Fase 4.8 — tempos por loja, marcos por etapa, contadores, filtro de abertos e tela Configurações
- [x] Fase 4.9 — Cloudinary (foto de produto, logo e capa) e tipografia global do projeto
- [x] Fase 4.10 — fluxo configurável: etapas visíveis, auto-aceite, fila por chegada e volta de status
- [x] Fase 4.11 — pedido lançado pelo painel: delivery, mesa e balcão, com edição depois
- [x] Fase 4.12 — balcão com link exclusivo, código de 6 caracteres e rotação ao gerar novo
- [x] Fase 4.13 — Configurações com endereço, redes sociais e horários no rodapé do cardápio
- [x] Fase 4.14 — landing de self-service e cardápio público no formato da referência
- [x] Fase 4.15 — carrossel de banners, aviso da loja e busca/período/paginação no histórico
- [x] Fase 4.16 — sino, som e popup de pedido novo, inclusive com a aba em segundo plano
- [x] Fase 4.17 — push no aparelho: inscrição por loja, chave VAPID no banco e teste na tela
- [x] Fase 4.18 — design v2: Poppins única, tokens do Figma, casca nova e `/admin/pedidos` migrado
- [x] Fase 4.19 — card de pedido fiel ao Figma: barra segmentada, endereço clicável, tempo total, validação do novo pedido e cor da etapa no topo da coluna
- [x] Fase 4.20 — cardápio v2: tela de Cardápio do Figma (busca, status, chips, lista agrupada, modais de produto e categoria, exclusão sem `confirm`), preço promocional, destaque, capa/descrição de categoria, reordenação em lote e reflexo no cardápio público
- [x] Fase 4.21 — checkout: máscara brasileira de telefone no campo Telefone / WhatsApp (fixo e celular), cursor preservado e número colado com DDI/zero normalizado
- [x] Fase 4.22 — alarme de pedido novo: sino agudo mais limpo e mais alto (harmônicos curtos, compressor master, pico ~0,94) e rajada com 3 toques a cada 3 s e pausa de 16 s
- [x] Fase 4.23 — ambientes separados no Atlas: produção limpa em `sistema-delivery-prod` (só o superadmin, Vercel Production) e desenvolvimento em `sistema-delivery-dev` (cópia do banco antigo, `.env` local e Preview), com backup prévio e `JWT_SEGREDO` local novo
- [x] Fase 4.24 — backup diário do banco de produção para este PC: EJSON + manifesto em `C:\Users\Jesse\backups\icardapio\producao`, retenção de 30 dias, tarefa `icardapio-backup-prod` às 12:00 e teste de restauração em banco temporário
- [x] Fase 4.25 — seção Usuários no superadmin: lista, edita e-mail/senha (mínimo 8), desloga um usuário ou todos exceto o próprio superadmin via `versaoSessao` no JWT, e o front trata 401 global com aviso de sessão encerrada

### Em andamento
- (nada — próxima feature a definir com o Jesse)

### Próximos passos
- [ ] Fase 5 — seed de demonstração, README final e revisão
- [ ] Definir com o Jesse a próxima feature (o guia e os docs já estão em dia até 28/12/2026)

---

## 11. O que NÃO fazer

- ❌ TypeScript, Tailwind, styled-components, Bootstrap — CSS puro e pronto.
- ❌ Lib nova sem justificar (uma linha de "por quê" basta) e sem aprovação.
- ❌ Commitar `.env`, senhas, tokens ou strings de conexão.
- ❌ Criar camada de abstração antes de ter 3 usos reais dela.
- ❌ Deixar `console.log` de depuração no código final.
- ❌ Usar `alert()` no front — feedback vai na tela.
- ❌ Quebrar a regra do `lojaId` — é o que sustenta o multi-loja.
- ❌ Reescrever arquivo inteiro para mudar 3 linhas.
- ❌ Transformar protótipo em real sem o Jesse autorizar.
- ❌ Reprecificar item que já está no pedido ao editar quantidade.
- ❌ Fazer o push ser o único aviso de pedido novo.
- ❌ Criar cor, fonte, espaçamento, botão ou cartão novo ignorando o `/design-system` — reuse o token/componente que já existe.

---

## 12. Como o agente deve trabalhar aqui

1. **Ler este arquivo e o doc da área** antes de mexer (`docs/modelo-de-dados.md` para banco,
   `docs/rotas-api.md` para API).
2. **Consultar `/design-system` antes de desenhar** qualquer tela ou componente. Reusar o que
   existe; o que for novo entra lá na mesma tarefa.
3. **Uma feature por vez.** Não adiantar trabalho da próxima sem o Jesse pedir.
4. **Atualizar o checklist (seção 10)** ao terminar algo — é o que evita alucinação na próxima sessão.
5. **Registrar decisão nova** em `docs/decisoes.md` e na seção 9.
6. **Manter este guia como contrato, não como manual**: contexto, histórico e exemplos vivem
   em `docs/`. Se uma seção começar a repetir um doc, corte daqui em vez de deixar os dois
   crescerem.
7. **Avisar quando algo do plano não fizer mais sentido** — sugerir, não executar sozinho.

---

## 13. Glossário

- **Loja** — um restaurante dentro do sistema. Tem slug próprio e dados isolados.
- **Slug** — apelido da loja na URL (`/pizzaria-do-ze`).
- **Superadmin** — você. Cria lojas, gerencia usuários e enxerga tudo.
- **JWT** — token que prova que o usuário está logado. Vai no header `Authorization`.
- **Quadro** — a tela de pedidos por etapa (o antigo "kanban").
- **Polling** — o navegador pergunta de tempos em tempos se algo mudou. É o que substitui o
  Socket.io em produção: a Vercel não mantém conexão aberta entre acessos.
- **Serverless** — o código só roda quando chega uma requisição; não existe processo ligado
  esperando. É assim que a API funciona na Vercel.
- **PWA** — o site instalável no celular, com ícone e tela própria (`manifest.webmanifest`).
- **Push / VAPID** — aviso que chega no aparelho mesmo com o painel fechado. As chaves VAPID
  identificam a API para o serviço de push do navegador.
- **Balcão** — retirada na loja. Pode ser liberado para todo mundo (`cliente`), só por link
  (`link`) ou desligado (`off`).

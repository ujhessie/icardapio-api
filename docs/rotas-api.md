# Rotas da API

Base: `http://localhost:4000/api`
Formato de erro em todas as rotas: `{ "erro": "mensagem" }`

**Legenda de acesso:** `público` · `logado` (qualquer usuário) · `loja` (dono/atendente) ·
`superadmin`

Rotas de loja usam `autenticar` + `exigirLoja`: o `lojaId` sai do token, nunca do body.
Superadmin recebe 403 nas rotas de cardápio, bairros, pedidos, uploads e push.

---

## Sistema

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/saude` | público | Status da API e da conexão com o banco |

---

## Autenticação

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/auth/login` | público | `{ email, senha }` → `{ token, usuario }` |
| GET | `/auth/eu` | logado | Dados do usuário do token |

O token carrega `versaoSessao`. Se o número não bater com o do banco (usuário deslogado pelo
superadmin ou token vencido), qualquer rota autenticada responde
`401 { erro: "Sessão encerrada. Entre de novo." }`. Token antigo sem o claim conta como 0.

---

## Cadastro público

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/cadastro` | público | Cria loja `pendente` + dono e devolve `{ token, usuario, loja }` |

O dono já sai logado. A loja só fica visível ao público depois da aprovação do superadmin.

---

## Lojas (superadmin)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/lojas` | superadmin | Lista todas (filtro `?situacao=pendente`) |
| POST | `/lojas` | superadmin | Cria loja **já ativa** + usuário dono |
| GET | `/lojas/:id` | superadmin | Detalhe de uma loja |
| PATCH | `/lojas/:id` | superadmin | Atualiza dados da loja |
| PATCH | `/lojas/:id/situacao` | superadmin | `{ situacao }` → aprova, suspende ou reativa |
| GET | `/super/resumo` | superadmin | Contadores por situação (total, ativas, pendentes, suspensas) |

### Usuários (superadmin)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/super/usuarios` | superadmin | Lista todos os usuários (nome, e-mail, papel, ativo, loja) — sem senha nem `versaoSessao` |
| PATCH | `/super/usuarios/:id` | superadmin | `{ email?, senha? }` → edita e-mail e/ou senha, inclusive do próprio superadmin; senha 8–100, em branco mantém a atual; e-mail duplicado → 409 |
| POST | `/super/usuarios/:id/deslogar` | superadmin | Incrementa `versaoSessao` do usuário → tokens anteriores dele passam a responder 401 |
| POST | `/super/usuarios/deslogar-todos` | superadmin | Incrementa `versaoSessao` de todos, exceto quem chamou → `{ deslogados }` |

Trocar e-mail ou senha não incrementa `versaoSessao`; para encerrar sessões abertas, use as
duas rotas de deslogar.

---

## Minha loja (dono/atendente)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/minha-loja` | loja | Dados da própria loja |
| PATCH | `/minha-loja` | loja | Nome, telefone, endereço, logo, capa/capas, aviso, cor, redes sociais, `mostrarHorarios`, horários, datas especiais, tempos, fluxo de pedidos e `aberta` |

O PATCH é usado por três abas de Configurações (atendimento, horários e loja). `situacao`
não entra aqui — é do superadmin.

---

## Cardápio

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/cardapio/categorias` | loja | Lista categorias |
| POST | `/cardapio/categorias` | loja | Cria categoria (`nome`, `descricao`, `capa`) |
| PATCH | `/cardapio/categorias/ordem` | loja | Reordena categorias: `{ ids: [...] }` com todas as categorias da loja |
| PATCH | `/cardapio/categorias/:id` | loja | Edita `nome`, `descricao`, `capa`, `ordem`, `ativa` |
| DELETE | `/cardapio/categorias/:id` | loja | Remove (bloqueia se tiver produtos) |
| GET | `/cardapio/produtos` | loja | Lista produtos (filtro `?categoriaId=`) |
| POST | `/cardapio/produtos` | loja | Cria produto (`nome`, `descricao`, `preco`, `precoPromocional`, `imagem`, `disponivel`, `destaque`, `categoriaId`) |
| PATCH | `/cardapio/produtos/ordem` | loja | Reordena produtos da categoria: `{ categoriaId, ids: [...] }` |
| PATCH | `/cardapio/produtos/:id` | loja | Edita produto (campos parciais) |
| DELETE | `/cardapio/produtos/:id` | loja | Remove produto |

`preco` e `precoPromocional` vão em centavos. `precoPromocional` é opcional: `null` ou `''`
limpa a promoção; quando informado precisa ser inteiro ≥ 0 e **menor** que `preco` (a regra
também vale ao diminuir só o `preco` de um produto que já está em promoção). `destaque` é
booleano. Categoria de outra loja → 404.

**Ordem:** os dois `PATCH .../ordem` gravam `ordem` 1..n na sequência enviada e devolvem a
lista atualizada (`{ categorias }` / `{ produtos }`). A lista precisa conter exatamente os
itens da loja (ou da categoria) — se faltar ou sobrar id, respondem 400 pedindo para
recarregar. IDs de outra loja nunca são alterados.

---

## Bairros e taxas

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/bairros` | loja | Lista bairros e taxas |
| POST | `/bairros` | loja | Cria bairro |
| PATCH | `/bairros/:id` | loja | Edita nome, taxa, tempo, ativo |
| DELETE | `/bairros/:id` | loja | Remove bairro |

`taxaEntrega` vai em centavos (`0` = grátis). Nome duplicado na mesma loja → 409.

---

## Pedidos (painel)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/pedidos` | loja | Quadro **ou** histórico — ver filtros abaixo |
| POST | `/pedidos` | loja | Lança pedido pelo painel (delivery, mesa ou balcão) |
| GET | `/pedidos/resumo` | loja | Contadores do dashboard (novos, em andamento, entregues hoje, faturamento) |
| GET | `/pedidos/estatisticas` | loja | Tempos e volumes (filtro `?dias=`) |
| GET | `/pedidos/:id` | loja | Detalhe |
| PATCH | `/pedidos/:id` | loja | Edita pedido em andamento (cliente, endereço, itens, observação) |
| PATCH | `/pedidos/:id/status` | loja | Move de etapa `{ status }` — para frente **ou** volta uma etapa |
| PATCH | `/pedidos/:id/arquivar` | loja | `{ arquivado: true \| false }` (só entregue/cancelado) |
| DELETE | `/pedidos/:id` | loja | Apaga de verdade (só `cancelado`) |

### Filtros do `GET /pedidos`

| Query | Efeito |
|---|---|
| `status=` | um status exato, ou `em_andamento` (tudo que ainda não terminou) |
| `hoje=1` | pedidos de hoje **+ todo pedido em aberto** (mesmo de ontem) |
| `arquivados=1` | só os arquivados |
| `tudo=1` | histórico: ignora a etiqueta de arquivado, ordem do mais recente |
| `busca=` | nome do cliente, telefone ou número (`#42`) |
| `periodo=` | `hoje`, `7`, `30` ou `tudo` |
| `pagina=` | página do histórico (começa em 1) |
| `limite=` | itens por página (máx. 100); padrão 30 no histórico e 200 no quadro |

Resposta: `{ pedidos, total, pagina, limite }`. Sem `tudo`, o quadro vem em ordem de
chegada (mais antigo primeiro); no histórico, do mais recente para o mais antigo.

### Corpo do `POST /pedidos`

```json
{
  "tipo": "delivery",
  "cliente": { "nome": "Jesse", "telefone": "" },
  "endereco": { "rua": "...", "numero": "...", "complemento": "...", "referencia": "..." },
  "bairroId": "...",
  "mesa": null,
  "itens": [{ "produtoId": "...", "quantidade": 1, "observacao": "" }],
  "pagamento": "dinheiro",
  "trocoPara": 0,
  "observacao": ""
}
```

- `tipo` aceita `delivery`, `mesa` e `balcao`; `mesa` exige `mesa` entre 1 e 999.
- Delivery exige bairro ativo e endereço; a taxa vem do bairro.
- Telefone é opcional e item indisponível pode ser lançado (o lojista está montando o pedido).
- O pedido entra na mesma fila, com o mesmo número sequencial, e respeita o auto-aceite da loja.

### Corpo do `PATCH /pedidos/:id`

Aceita `cliente { nome, telefone }`, `endereco` (só delivery), `observacao` e `itens[]`.
Pedido finalizado ou arquivado não pode ser editado. Item que já estava no pedido mantém o
preço da compra; item novo entra com o preço de hoje. O troco combinado não pode ficar menor
que o novo total.

---

## Loja pública (sem login)

O `:slug` identifica a loja. O `?codigo=` libera o balcão quando a loja usa o modo `link`.

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/publico/:slug` | público | Loja + categorias + produtos disponíveis + bairros ativos + status de horário + `balcaoLiberado` |
| GET | `/publico/:slug/pedidos?ids=a,b,c` | público | Histórico do cliente: devolve os pedidos daquele `ids` (máx. 50) |
| POST | `/publico/:slug/pedidos` | público | Cria pedido |
| GET | `/publico/:slug/pedidos/:id` | público | Acompanha o pedido pelo id |

**Status de horário no cardápio:** a resposta traz `aberta` (interruptor do dono),
`abertoAgora` (interruptor **e** grade) e `statusTexto` (o que o cliente lê), além de
`horarios`, `datasEspeciais`, `redesSociais`, `mostrarHorarios`, `capas` e `aviso`.
O front recalcula com a mesma regra enquanto a página está aberta; quem decide de verdade
é o back.

**Categorias e produtos no cardápio público:** cada categoria traz `descricao` e `capa`
(além de `_id`, `nome`, `produtos`); categoria sem produto disponível continua de fora.
Cada produto traz `preco`, `precoPromocional` (número em centavos ou `null`) e `destaque`
(booleano). Produtos em destaque vêm primeiro dentro da categoria; os demais seguem a
ordem manual. Promoção só é exposta quando é menor que `preco`.

**Corpo do POST de pedido:**

```json
{
  "cliente": { "nome": "Jesse", "telefone": "11999999999" },
  "tipo": "delivery",
  "endereco": { "rua": "...", "numero": "...", "complemento": "...", "referencia": "..." },
  "bairroId": "...",
  "itens": [{ "produtoId": "...", "quantidade": 2, "observacao": "sem cebola" }],
  "pagamento": "pix",
  "trocoPara": 0,
  "observacao": "",
  "codigoBalcao": ""
}
```

**Regras aplicadas no back:**

- Loja precisa estar `ativa`; senão a rota responde 404 (não revela loja pendente/suspensa).
- Pedido só é criado com a loja recebendo: interruptor ligado **e** dentro do horário.
  Fora disso → 400 com o motivo já escrito (`"Fechado · abre amanhã às 18h"`).
- Tipo aceito do cliente: `delivery` ou `balcao` (mesa é coisa do painel).
- Balcão depende do modo da loja: `cliente` libera para todos, `link` exige `codigoBalcao`
  válido e `off` recusa. Código antigo → 400 com "peça o link atualizado".
- Histórico (`?ids=`): só id válido e pedido **da própria loja** entram na resposta. O id do
  pedido é o segredo (o mesmo do link de acompanhamento).
- Produto e bairro são buscados **na loja do slug** — id de outra loja → 400.
- `preco`, `taxaEntrega` e `total` enviados pelo front são **ignorados**: o back recalcula do banco.
- Item em promoção é cobrado por `precoPromocional` (quando menor que `preco`), tanto no pedido
  público quanto no pedido lançado pelo painel.
- O pedido guarda cópia de `nome` e `precoUnitario` de cada item (preço congelado).
- `trocoPara` só vale no dinheiro e, se informado, precisa ser ≥ total.
- Auto-aceite ligado faz o pedido nascer `aceito`, com `aceitoAutomaticamente` e o marco.
- O acompanhamento (`GET .../pedidos/:id`) continua funcionando mesmo se a loja fechar ou
  for suspensa depois da compra.
- Depois de criar, a API dispara o **push** para os aparelhos inscritos da loja. Falha no
  envio não derruba o pedido.

---

## Upload de imagem (Cloudinary)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/uploads/assinatura` | loja | `{ tipo }` → pacote para enviar **uma** imagem direto ao Cloudinary |

`tipo` ∈ `produto`, `categoria`, `logo`, `capa`. A resposta traz `cloudName`, `apiKey`, `timestamp`,
`folder`, `transformation`, `signature` e `enviarPara`.

**A API nunca recebe o arquivo.** Ela só assina; o navegador envia para o Cloudinary e guarda
a URL devolvida. Motivos: a Vercel corta requisição acima de ~4,5 MB e a API secret nunca sai
do servidor. A pasta (`icardapio/lojas/<lojaId>/<tipo>`) amarra o arquivo à loja.
Sem as variáveis `CLOUDINARY_*`, a rota responde 503.

---

## Push (aviso no aparelho)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/push/chave` | loja | Chave pública VAPID para o navegador se inscrever |
| POST | `/push/inscricao` | loja | `{ endpoint, chaves: { p256dh, auth }, navegador }` → inscreve/atualiza o aparelho |
| DELETE | `/push/inscricao` | loja | Remove a inscrição (`{ endpoint }` no body ou `?endpoint=`) |
| POST | `/push/teste` | loja | Envia uma notificação de teste para os aparelhos da loja |

`POST /push/teste` devolve `{ enviadas, removidas }`. Inscrição que o serviço de push
responde 404/410 é apagada na hora. As chaves VAPID vêm do ambiente (`VAPID_PUBLICA` /
`VAPID_PRIVADA`) ou são geradas uma vez e guardadas em `Configuracao`.

---

## Eventos Socket.io (só em desenvolvimento)

Em produção o tempo real é polling. Rodando local, o `src/server.js` ainda emite:

| Evento | Direção | Sala | Quando |
|---|---|---|---|
| `pedido:novo` | servidor → painel | `loja:<lojaId>` | pedido criado |
| `pedido:atualizado` | servidor → painel | `loja:<lojaId>` | status ou conteúdo alterado |
| `pedido:removido` | servidor → painel | `loja:<lojaId>` | pedido cancelado apagado |
| `pedido:status` | servidor → cliente | `pedido:<pedidoId>` | status ou conteúdo alterado |
| `pedido:removido` | servidor → cliente | `pedido:<pedidoId>` | pedido apagado |

---

## Ainda não implementado

- **Equipe da loja** (`/usuarios`): criar atendente, editar papel e trocar senha. O model
  `Usuario` já tem `papel` e `ativo`, mas não existe módulo de rotas.

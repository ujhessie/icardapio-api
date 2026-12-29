# Modelo de dados

Banco: MongoDB (Atlas). ODM: Mongoose. Todas as coleções têm `criadoEm` e `atualizadoEm`
automáticos (`{ timestamps: true }`).

> **Preços e taxas são guardados em centavos** (`Number` inteiro). Ex.: R$ 25,90 = `2590`.
> Isso evita erro de arredondamento. O front formata para exibição.

Todas as coleções de loja carregam `lojaId`. As únicas que não são "de uma loja" são
`Usuario` (superadmin tem `lojaId: null`) e `Configuracao` (é por instalação).

---

## Loja

| Campo | Tipo | Regra |
|---|---|---|
| `nome` | String | obrigatório |
| `slug` | String | obrigatório, único, minúsculo, sem acento (`pizzaria-do-ze`) |
| `telefone` | String | usado no rodapé do cardápio |
| `endereco` | Objeto | `{ rua, numero, complemento, cidade, estado }` |
| `logo` | String | URL no Cloudinary |
| `capa` | String | URL da arte principal; **espelha a primeira de `capas`** (é o que loja antiga lê); vazia = topo com a cor da loja |
| `capas` | Array de String | artes do carrossel, na ordem; **máximo 5** (`LIMITE_CAPAS`) |
| `aviso` | String | recado curto no topo do cardápio (máx. 160); vazio = sem faixa |
| `corPrimaria` | String | hex, padrão `#e85d04` |
| `aberta` | Boolean | o lojista liga/desliga o recebimento (**interruptor de emergência: é a última palavra**) |
| `horarios` | Array | grade da semana: `[{ dia: 0-6, aberto, abre: "18:00", fecha: "23:00" }]`; vazio = vale só o interruptor |
| `datasEspeciais` | Array | `[{ data: "2026-12-25", motivo, fechado, abre, fecha }]`, no máximo 100 |
| `redesSociais` | Array | `[{ tipo, url }]`; `tipo` ∈ instagram, facebook, tiktok, youtube, whatsapp, site, outro; **máximo 6** (`LIMITE_REDES`) |
| `mostrarHorarios` | Boolean | padrão `true`; decide se a grade aparece no rodapé do cardápio |
| `tempos` | Objeto | `{ aceitar, preparar, pronto, entregar }` em minutos, entre 1 e 240; padrão `5/5/30/10` |
| `fluxoPedidos` | Objeto | `{ etapas[], autoAceite, modoBalcao, codigoBalcao }` — ver abaixo |
| `situacao` | String | `pendente` \| `ativa` \| `suspensa` — **só o superadmin altera** |
| `proximoNumero` | Number | contador sequencial de pedidos (inicia em 1) |

**Índices:** `slug` (único).

**Por que `proximoNumero`:** o número do pedido é sequencial por loja. Um `$inc` atômico
nesse campo evita dois pedidos com o mesmo número quando dois clientes pedem ao mesmo tempo.

**Por que `horarios` vazio é permitido:** as lojas que existiam antes dos horários não têm
grade cadastrada. Se vazio significasse "fechada", todas fechariam da noite para o dia.
Vazio = "ainda não tem grade", e aí só o interruptor decide.

**Fechar depois da meia-noite:** `abre: "18:00"` com `fecha: "02:00"` é válido. A regra em
`lib/horario.js` trata a janela que virou o dia (inclusive o plantão que começou ontem).

### `fluxoPedidos`

| Campo | Tipo | Regra |
|---|---|---|
| `etapas` | Array de String | subconjunto de `ORDEM_STATUS`; é o que o painel **e** o cliente veem |
| `autoAceite` | Boolean | pedido novo já nasce `aceito`, com o marco `aceitoEm` preenchido |
| `modoBalcao` | String | `cliente` (qualquer um retira) \| `link` (só com código) \| `off` |
| `codigoBalcao` | String | código de 6 caracteres do link exclusivo do balcão |

**`etapas` não muda o status interno:** a loja que só trabalha com delivery pode esconder
"Pronto" da tela, mas o pedido continua podendo passar por ele. O que muda é o que aparece.

**`codigoBalcao` rotaciona:** ao gerar um link novo, o código antigo deixa de valer na hora —
o endereço anterior não abre mais o balcão.

---

## Usuario

| Campo | Tipo | Regra |
|---|---|---|
| `nome` | String | obrigatório |
| `email` | String | obrigatório, único, minúsculo |
| `senhaHash` | String | bcryptjs, `select: false` |
| `papel` | String | `superadmin` \| `dono` \| `atendente` |
| `lojaId` | ObjectId | ref `Loja`; `null` para superadmin |
| `ativo` | Boolean | padrão `true` |
| `versaoSessao` | Number | padrão `0`; vai no JWT e é comparado com o banco a cada chamada |

**Índices:** `email` (único), `{ lojaId, ativo }`.

Deslogar um usuário é `$inc: { versaoSessao: 1 }`: os tokens emitidos antes ficam com a versão
anterior e passam a responder 401. Registro antigo sem o campo conta como 0, assim como token
sem o claim — o deploy não derruba sessões existentes.

---

## Categoria

| Campo | Tipo | Regra |
|---|---|---|
| `lojaId` | ObjectId | obrigatório, ref `Loja` |
| `nome` | String | ex.: "Pizzas", "Bebidas" (até 80 caracteres) |
| `descricao` | String | texto curto de apoio, opcional (até 160 caracteres) |
| `capa` | String | URL da imagem de capa no Cloudinary, opcional |
| `ordem` | Number | posição no cardápio (1..n) |
| `ativa` | Boolean | padrão `true`; `false` esconde do cardápio público |

**Índices:** `{ lojaId, ordem }`.

---

## Produto

| Campo | Tipo | Regra |
|---|---|---|
| `lojaId` | ObjectId | obrigatório |
| `categoriaId` | ObjectId | obrigatório, ref `Categoria` |
| `nome` | String | obrigatório (até 80 caracteres) |
| `descricao` | String | opcional (até 300 caracteres) |
| `preco` | Number | **em centavos** |
| `precoPromocional` | Number \| null | **em centavos**; opcional, precisa ser inteiro ≥ 0 e menor que `preco` |
| `imagem` | String | URL no Cloudinary, opcional |
| `disponivel` | Boolean | padrão `true` (some do cardápio quando `false`) |
| `destaque` | Boolean | padrão `false`; sai primeiro no cardápio público e ganha selo |
| `ordem` | Number | posição dentro da categoria (1..n) |

**Índices:** `{ lojaId, categoriaId, ordem }`, `{ lojaId, disponivel }`.

---

## Bairro

| Campo | Tipo | Regra |
|---|---|---|
| `lojaId` | ObjectId | obrigatório |
| `nome` | String | ex.: "Centro" |
| `taxaEntrega` | Number | **em centavos**; `0` = grátis |
| `tempoEstimado` | Number | minutos, ex.: `40` |
| `ativo` | Boolean | padrão `true` |

**Índices:** `{ lojaId, nome }` (único).

---

## Pedido

| Campo | Tipo | Regra |
|---|---|---|
| `lojaId` | ObjectId | obrigatório |
| `numero` | Number | sequencial por loja |
| `cliente` | Objeto | `{ nome, telefone }` — telefone obrigatório no público, opcional no painel |
| `tipo` | String | `delivery` \| `balcao` \| `mesa` |
| `mesa` | Number | só em `mesa`; `null` nos outros |
| `endereco` | Objeto | só em delivery: `{ rua, numero, complemento, referencia }` |
| `bairroId` | ObjectId | só em delivery |
| `bairroNome` | String | **cópia** do nome no momento do pedido |
| `taxaEntrega` | Number | **cópia** da taxa do bairro, em centavos |
| `itens` | Array | `[{ produtoId, nome, precoUnitario, quantidade, observacao }]` |
| `subtotal` | Number | soma dos itens, em centavos |
| `total` | Number | `subtotal + taxaEntrega` |
| `status` | String | ver abaixo |
| `aceitoAutomaticamente` | Boolean | entrou já `aceito` por causa do auto-aceite da loja |
| `pagamento` | String | `dinheiro` \| `pix` \| `cartao` |
| `trocoPara` | Number | opcional, em centavos (só dinheiro) |
| `observacao` | String | observação geral do cliente |
| `arquivado` | Boolean | etiqueta, não exclusão — sai do quadro e continua nos relatórios |
| `marcos` | Objeto | `{ aceitoEm, preparandoEm, prontoEm, saiuEm, entregueEm }` |

**Status:** `novo` → `aceito` → `preparando` → `pronto` → `saiu_entrega` → `entregue`,
mais `cancelado`.

**A ordem é a régua, não uma prisão:** o status pode voltar uma etapa para corrigir clique
errado. Voltar apaga os marcos das etapas que deixaram de existir (senão o contador mostra
tempo que não aconteceu). `cancelado` é final e `entregue` não muda.

**Índices:** `{ lojaId, numero }` (único), `{ lojaId, status, criadoEm }`,
`{ lojaId, arquivado, criadoEm }`, `{ lojaId, criadoEm }`.

### Por que copiar dados no pedido

`nome`, `precoUnitario`, `bairroNome` e `taxaEntrega` são copiados no momento da compra.
Se o lojista mudar o preço da pizza amanhã, o pedido de ontem continua com o preço de ontem.
É histórico, não referência.

Editar um pedido em andamento segue a mesma lógica: item que já estava no pedido mantém o
`precoUnitario` da compra; item novo entra com o preço de hoje.

### Exemplo

```json
{
  "lojaId": "6730...",
  "numero": 42,
  "cliente": { "nome": "Jesse", "telefone": "11999999999" },
  "tipo": "delivery",
  "mesa": null,
  "endereco": { "rua": "Rua das Flores", "numero": "120", "referencia": "Portão azul" },
  "bairroId": "6731...",
  "bairroNome": "Centro",
  "taxaEntrega": 500,
  "itens": [
    { "produtoId": "6732...", "nome": "Pizza Calabresa", "precoUnitario": 4590, "quantidade": 1, "observacao": "sem cebola" }
  ],
  "subtotal": 4590,
  "total": 5090,
  "status": "novo",
  "aceitoAutomaticamente": false,
  "pagamento": "pix",
  "arquivado": false,
  "marcos": {}
}
```

---

## Configuracao

Chave/valor para o que precisa existir **uma vez por instalação**, não por loja.

| Campo | Tipo | Regra |
|---|---|---|
| `chave` | String | obrigatória, única (`push:vapid` hoje) |
| `valor` | Mixed | o conteúdo da chave |

**Uso atual:** guarda o par de chaves **VAPID** do push. Elas são geradas na primeira vez e
reaproveitadas; quem preferir pode fixar `VAPID_PUBLICA` / `VAPID_PRIVADA` no ambiente
(nesse caso o banco nem é consultado). Evita ter que cadastrar variável nova na hospedagem
só para o recurso começar a funcionar.

**Índices:** `chave` (único).

---

## InscricaoPush

Um **aparelho** inscrito para receber aviso de pedido novo. Não é login: é o navegador.

| Campo | Tipo | Regra |
|---|---|---|
| `lojaId` | ObjectId | obrigatório, ref `Loja` |
| `endpoint` | String | obrigatório, único — é o endereço que o serviço de push criou para o aparelho |
| `chaves` | Objeto | `{ p256dh, auth }` da inscrição |
| `navegador` | String | opcional, só para o lojista reconhecer o aparelho |

**Índices:** `endpoint` (único), `lojaId`.

**Por que `endpoint` identifica:** ele muda quando a pessoa reinstala o navegador ou limpa os
dados. Reinscrever faz `upsert` no mesmo registro em vez de criar um segundo. Quando o serviço
de push responde 404/410, a inscrição morreu e é apagada — senão a lista só cresce.

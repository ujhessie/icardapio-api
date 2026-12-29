# Decisões do projeto (ADR curto)

Cada decisão registra **o contexto**, **a escolha** e **a consequência**.
Se uma decisão mudar, não apague: adicione uma nova entrada dizendo o que substituiu.

---

## 001 — Front e back separados (02/11/2026)

**Contexto:** poderíamos fazer tudo em Next.js ou separar React e Express.
**Decisão:** Vite + React no front e Express no back, em pastas diferentes.
**Consequência:** mais didático e independente para deploy; exige CORS configurado e dois
processos rodando em desenvolvimento (resolvido pelo `npm run dev` com `concurrently`).

---

## 002 — Multi-loja desde o início (02/11/2026)

**Contexto:** o produto é vendido para vários restaurantes pequenos.
**Decisão:** todo documento carrega `lojaId`; cada loja tem `slug` próprio.
**Consequência:** dá para atender N restaurantes no mesmo sistema sem reescrever nada.
Custo: toda consulta precisa filtrar por `lojaId` — sem exceção.

---

## 003 — MongoDB Atlas desde o desenvolvimento (02/11/2026)

**Contexto:** instalar MongoDB local exigiria migração de dados depois.
**Decisão:** usar o Atlas (plano grátis) já no desenvolvimento.
**Consequência:** mesmo banco do deploy, zero migração. Contra: precisa de internet para rodar.

---

## 004 — Preços em centavos (02/11/2026)

**Contexto:** `float` em JavaScript gera erro de arredondamento (`0.1 + 0.2 = 0.30000000000004`).
**Decisão:** guardar preços e taxas como `Number` inteiro em centavos. Formatar só na tela.
**Consequência:** somas confiáveis. Custo: converter (`/ 100`) na exibição e (`* 100`) na entrada.

---

## 005 — JWT + bcryptjs, com papel superadmin (02/11/2026)

**Contexto:** o painel precisa de acesso seguro e separado por loja.
**Decisão:** login por email/senha, token JWT com `{ id, papel, lojaId }`, senhas com bcryptjs.
**Consequência:** `lojaId` vem sempre do token, nunca do corpo da requisição.
`bcryptjs` (não `bcrypt`) porque não precisa compilar nada no Windows.

---

## 006 — Socket.io para tempo real (02/11/2026)

**Contexto:** pedidos precisam aparecer na hora no painel.
**Decisão:** Socket.io com salas `loja:<lojaId>` e `pedido:<pedidoId>`.
**Consequência:** atualização instantânea sem polling. Custo: uma dependência a mais e
atenção ao emitir eventos **depois** de salvar no banco.

---

## 007 — JavaScript e CSS puros (02/11/2026)

**Contexto:** objetivo é ter o sistema funcionando rápido e simples de entender.
**Decisão:** sem TypeScript, sem Tailwind, sem biblioteca de componentes.
**Consequência:** menos configuração e menos mágica. Estilização profissional vem depois.

---

## 008 — Módulos por assunto no back (02/11/2026)

**Contexto:** pastas por tipo (`controllers/`, `services/`) espalham uma funcionalidade em 3 lugares.
**Decisão:** `modules/<assunto>/{routes,controller,service}.js`.
**Consequência:** para mexer em pedidos, você abre uma pasta só. Adicionar módulo novo não
toca em código existente.

---

## 009 — Número de pedido com `$inc` na loja (02/11/2026)

**Contexto:** contar pedidos com `countDocuments` cria número duplicado em pedidos simultâneos.
**Decisão:** campo `proximoNumero` na `Loja`, incrementado atomicamente com `$inc`.
**Consequência:** números únicos mesmo com dois clientes pedindo no mesmo segundo.

---

## 010 — Cadastro público com aprovação (02/11/2026)

**Contexto:** o produto é vendido para várias lojas e não dá para preencher um formulário por
cliente. Mas liberar qualquer cadastro direto no ar abre porta para loja fantasma.
**Decisão:** `POST /api/cadastro` é público e cria a loja como `pendente`; o superadmin aprova
em `PATCH /api/lojas/:id/situacao`. Loja `pendente` ou `suspensa` não aparece no cardápio
público nem aceita pedido.
**Consequência:** escala o cadastro sem perder o controle. O dono já sai logado e vê
"sua loja está em análise" até a aprovação.

---

## 011 — `exigirLoja` nas rotas da loja (02/11/2026)

**Contexto:** o token do superadmin é válido, mas ele não tem `lojaId`. Sem checagem, uma
consulta `{ lojaId: undefined }` no Mongo vira "qualquer loja" e fura o isolamento.
**Decisão:** middleware `exigirLoja` em cardápio e bairros: sem `lojaId` no token → 403.
**Consequência:** superadmin usa só `/api/lojas` e `/api/super`. Nenhuma consulta da loja
roda sem `lojaId`, nem por acidente.

---

## 012 — Cardápio público em uma única resposta (02/11/2026)

**Contexto:** o cliente precisa de loja, categorias, produtos e bairros para montar o pedido.
Fazer quatro chamadas atrasa a primeira tela no celular.
**Decisão:** `GET /api/publico/:slug` devolve tudo junto. Categoria sem produto disponível
não aparece na resposta.
**Consequência:** uma chamada só, tela abre rápido. Custo: a resposta cresce com o cardápio
(aceitável no tamanho de uma loja pequena).

---

## 013 — Carrinho no navegador, separado por slug (02/11/2026)

**Contexto:** obrigar login para montar o carrinho afasta o cliente.
**Decisão:** carrinho em `localStorage` na chave `sistema-delivery:carrinho:<slug>`.
O front guarda `produtoId`, `nome` e `preco` só para exibir; o back ignora esses valores e
recalcula tudo pelo banco na hora de criar o pedido.
**Consequência:** cliente monta o pedido sem cadastro e não mistura lojas diferentes.
Preço exibido pode ficar velho se o lojista mudar no meio do caminho — o pedido usa o preço
atual do banco e o back recusa produto indisponível com mensagem clara.

---

## 014 — Acompanhamento por polling até a fase 4 (02/11/2026)

**Contexto:** a tela do cliente precisa mostrar o status mudando, mas o Socket.io entra
só na fase 4, junto com o kanban.
**Decisão:** `GET /api/publico/:slug/pedidos/:id` a cada 20 segundos na tela de
acompanhamento.
**Consequência:** funciona sem dependência nova e sem sala por pedido. Quando o Socket.io
entrar, o polling sai e o evento `pedido:status` assume.

---

## 015 — Horário de funcionamento: interruptor manda, grade obedece (03/11/2026)

**Contexto:** a loja precisava abrir e fechar sozinha pelo relógio, mas o dono também
precisa de um freio de mão (faltou ingrediente, acabou o gás) sem mexer na grade.
**Decisão:** a grade da semana e as datas especiais vivem na `Loja` (`horarios`,
`datasEspeciais`) e o `aberta` continua sendo o interruptor. A regra mora em
`lib/horario.js` (`statusDaLoja`); o interruptor desligado vence qualquer horário.
Grade vazia = "ainda não tem grade": vale só o interruptor.
**Consequência:** nenhuma loja antiga fecha sozinha no dia do deploy. O cardápio mostra o
status e o back recusa pedido fora do horário com o motivo escrito. O front tem uma cópia da
regra (`utils/horario.js`) só para atualizar o selo sem recarregar a página — se as duas
divergirem, quem está certo é o back.

---

## 016 — "Meus pedidos" sem login (03/11/2026)

**Contexto:** "ver meus pedidos e repetir" é o que faz o cliente voltar, mas login no meio
da fome derruba a conversão.
**Decisão:** o aparelho guarda só os **ids** dos pedidos em
`sistema-delivery:pedidos:<slug>` (máx. 20). O resto vem da API (`GET /publico/:slug/pedidos?ids=`).
"Repetir pedido" joga os itens no carrinho com o **preço de hoje** e avisa o que saiu do
cardápio — nunca cria pedido sozinho.
**Consequência:** nenhum cadastro no caminho. Custo: o histórico não acompanha o cliente
entre aparelhos (decisão consciente) e o id do pedido é o segredo — por isso a rota só
devolve pedido da própria loja.

---

## 017 — Cardápio público redesenhado (03/11/2026)

**Contexto:** o cardápio usava a mesma barra fina das telas internas e uma lista vertical sem
foto. É a primeira coisa que o cliente vê — e a que mais parecia "sistema", não "restaurante".
**Decisão:** o cardápio ganhou capa própria na cor da loja (nome, status ao vivo, tempo e taxa
mínimos reais), lista em duas colunas no desktop e uma no celular, ficha do produto em modal
(quantidade + observação) e barra de categorias fixa com a seção atual destacada. A barra
compacta continua só nas telas internas (checkout, acompanhamento, meus pedidos). Sem foto
real, o produto usa a inicial na cor da loja; o Cloudinary entra depois sem mexer no layout.
**Consequência:** CSS puro, sem dependência nova. A categoria ativa usa scroll +
`requestAnimationFrame` (sem IntersectionObserver) e tudo respeita `prefers-reduced-motion`.
O "Adicionar" do card é secundário (contorno) para não repetir a cor da loja em todo item;
adicionar direto continua valendo, e o modal resolve quantidade/observação. Capa só mostra
dado real: sem bairro cadastrado, o chip de entrega/taxa não aparece.

---

## 018 — Checkout em página única e acompanhamento com status grande (04/11/2026)

**Contexto:** no celular o resumo do checkout ficava no fim da página e o cliente rolava tudo
para achar "Enviar pedido"; erro de formulário só aparecia no rodapé. No acompanhamento o
status era mais um item da lista, e não havia atalho para falar com a loja nem para repetir.
**Decisão:** checkout em página única, com resumo fixo na lateral no desktop e barra fixa no
rodapé no celular (itens, total e envio sempre à mão). Validação por campo, com foco no
primeiro erro. Nome, telefone e endereço ficam em `sistema-delivery:dadoscliente:<slug>` e
voltam preenchidos na próxima compra — gravados só depois que a loja aceita o pedido.
O acompanhamento ganhou status grande, selo ao vivo, `aria-live`, botão "Falar com a loja"
(WhatsApp com o nº do pedido) e "Pedir de novo" quando o pedido termina.
**Consequência:** nenhuma dependência nova e nenhuma mudança na API. A regra de repetir saiu de
`MeusPedidos` e virou `utils/repetir.js`, usada pelas duas telas. Guardar o endereço no
aparelho é decisão consciente: é só o endereço de entrega, editável, e não vira cadastro.

---

## 019 — Vercel: API serverless e polling no lugar do Socket.io (04/11/2026)

**Contexto:** chegou a hora de colocar o iCardápio no ar. A Vercel é barata e familiar, mas roda
**funções**: não existe processo escutando porta, nada sobrevive entre uma requisição e outra, e
várias instâncias podem atender o mesmo cliente ao mesmo tempo.
**Decisão:** a API ganhou uma porta de entrada própria (`api/index.js`), que conecta no banco e
entrega a requisição para o mesmo Express de sempre — `src/app.js` não mudou uma linha. A conexão
do Mongo é guardada no `globalThis` e reaproveitada enquanto a instância estiver quente, senão
cada acesso abriria uma conexão nova e estouraria o Atlas. O tempo real saiu do Socket.io:
`servicos/tempoReal.js` consulta a API (3s no pedido, 15s quando ele já terminou, 5s no painel),
pausa com a aba escondida e só avisa quando a leitura muda.
**Consequência:** perde-se a sensação de "pipocou na hora" — até ~3s de atraso — e ganha-se
confiabilidade, porque o polling lê sempre o banco e não depende de qual instância atendeu.
O `socket.io-client` saiu do bundle (304 kB → 264 kB). `src/server.js` e `src/lib/socket.js`
continuam no projeto: rodando local (`npm run dev`), o servidor segue exatamente como era.

---

## 020 — Dois repositórios separados (04/11/2026)

**Contexto:** com o deploy aprovado, o Jesse quis voltar ao formato que já conhece: um
repositório para o front e outro para a API, cada um com seu projeto na Vercel.
**Decisão:** o monorepo virou dois repositórios — `icardapio-api` e `icardapio-front` —,
cada um com o conteúdo da sua pasta na raiz. O histórico foi recortado com `git subtree split`,
então nenhum commit se perdeu e nenhum arquivo precisou ser copiado. O `AGENTS.md` e a pasta
`docs/` foram copiados para os dois: cada repositório precisa se explicar sozinho quando o
Jesse estiver trabalhando só nele.
**Consequência:** push em cada `main` faz o deploy do projeto correspondente na Vercel, sem
passar pelo painel. Custo aceito: o guia existe em dois lugares e precisa ser atualizado nos
dois quando mudar — melhor que ter metade do contexto faltando.

---

## 021 — Quadro de pedidos redesenhado, com arrastar e soltar (07/11/2026)

**Contexto:** o quadro era a tela mais usada do painel e a mais fraca: cartão pequeno, letra
miúda, seis colunas espremidas e nenhum jeito de mover o pedido sem caçar o botão certo. Duas
tentativas anteriores foram reprovadas, e uma delas mutilou o `Painel.css` — derrubou Horários.
**Decisão:** a tela ganhou arquivo próprio (`Pedidos.css`) com prefixos exclusivos
(`tabuleiro__`, `prateleira__`, `ficha__`, `historico__`), e o `Painel.css` não é mais tocado: as
classes antigas `pedidos__`/`pedido__` ficam órfãs, sem efeito. As seis etapas ficam numa fileira
só, cada uma como um cartão com número (1–6) e contagem, com a rolagem horizontal **presa no
quadro** (a página nunca rola de lado). Arrastar a ficha muda a etapa e **só avança**: a coluna
que não aceita o pedido esmaece em vez de fingir que aceita, e a API garante a mesma regra.
Cancelado sai do quadro e vive numa gaveta `<details>` fechada no fim da tela. No celular e no
tablet (≤1024px) o quadro vira abas com contagem e uma etapa por vez, com cartão e botão maiores.
Cancelar e apagar confirmam dentro do próprio cartão (nunca `alert()`), e o contador de etapa usa
os tempos da loja (`5/5/30/10` como padrão).
**Consequência:** o visual novo não disputa CSS com as outras telas, então Horários, dashboard e
Configurações continuam como estavam. A API precisou ir no mesmo deploy: pedido em aberto passou
a aparecer sempre na lista (antes sumia na virada do dia), os `marcos` dão o tempo certo de cada
etapa e `/pedidos/estatisticas` alimenta o painel. No toque não existe arrastar — lá quem manda é
o botão do cartão.

---

## 022 — Tempos por loja, marcos por etapa e contadores (06/11/2026)

**Contexto:** o contador único de "idade do pedido" não dizia onde o atendimento estava travando,
e cada loja tem um ritmo (pizzaria não é hamburgueria).
**Decisão:** `Loja.tempos` guarda o alvo de cada etapa (`aceitar`, `preparar`, `pronto`, `entregar`,
1 a 240 minutos, padrão `5/5/30/10`); `Pedido.marcos` grava quando o pedido entrou em cada etapa;
o cartão mostra dois contadores — idade total e tempo na etapa atual.
**Consequência:** o alerta é por etapa e o dashboard ganha tempo médio. Pedido antigo, sem marcos,
cai no `atualizadoEm` — não quebra.

---

## 023 — Sino, som e a tela Configurações (06/11/2026)

**Contexto:** pedido novo podia passar despercebido com o painel em outra aba, e não havia onde
ajustar som, tempos e regras da loja.
**Decisão:** o sino toca três vezes a cada 5s enquanto houver pedido novo, com botão de som que
avisa na tela ao ligar/desligar; Configurações nasce como tela própria.
**Consequência:** navegador exige interação para liberar áudio — por isso o botão é explícito.
O painel nunca depende só do som: contador e cartão continuam visíveis.

---

## 024 — Cloudinary com upload assinado e tipografia própria (08/11/2026)

**Contexto:** foto de celular passa de 4,5 MB (limite da Vercel) e a API secret não pode ir para o
navegador. Ao mesmo tempo, a interface não tinha identidade tipográfica.
**Decisão:** `POST /uploads/assinatura` só assina; o navegador envia o arquivo direto ao Cloudinary,
em pasta por loja, com transformação por tipo (produto 900×900, logo `c_limit,w_400`, capa
`c_limit,w_1600` para não cortar nome escrito na arte). Fontes passam a ser servidas pelo projeto:
**Inter** (interface e títulos), **JetBrains Mono** (número/preço/tempo).
**Consequência:** o limite da Vercel deixa de importar e a secret nunca sai do servidor. Sem as
variáveis `CLOUDINARY_*`, a rota responde 503 e o campo de imagem fica indisponível.

---

## 025 — Fluxo configurável e status que pode voltar (09–10/11/2026)

**Contexto:** nem toda loja usa todas as etapas, e quem atende clica cedo demais e precisa corrigir.
**Decisão:** `Loja.fluxoPedidos.etapas` escolhe o que aparece no painel **e** no acompanhamento;
`autoAceite` faz o pedido nascer `aceito`; o status pode voltar uma etapa, apagando os marcos das
etapas seguintes.
**Consequência:** o status interno não muda — só a exibição. Voltar etapa precisa limpar marcos,
senão o contador mostra tempo que não aconteceu. Substitui em parte a decisão 021 (arrastar
"só avança"): agora voltar é permitido, com confirmação na tela.

---

## 026 — Pedido lançado pelo painel (10/11/2026)

**Contexto:** pedido por telefone, mesa ou balcão não passava pelo cardápio e ficava fora do sistema.
**Decisão:** `POST /pedidos` cria `delivery`, `mesa` ou `balcao` na mesma fila, com o mesmo número
e o mesmo histórico. Telefone é opcional, item indisponível pode ser lançado, a taxa vem do bairro
e o auto-aceite da loja vale igual.
**Consequência:** o painel vira ponto de entrada de verdade. Custo: a tela "Novo pedido" repete as
regras de item/bairro do público e precisa ser mantida em sincronia.

---

## 027 — Pedido em andamento pode ser editado (10/11/2026)

**Contexto:** um erro do cliente (nome, endereço, item) obrigava cancelar e refazer, perdendo
número, posição na fila e histórico do atendimento.
**Decisão:** `PATCH /pedidos/:id` edita cliente, endereço (só delivery), observação e itens. Item
que já estava no pedido mantém o preço da compra; item novo entra com o preço de hoje. O troco
combinado não pode ficar menor que o novo total. Finalizado ou arquivado não se edita.
**Consequência:** corrige sem furar o histórico. O total é sempre recalculado no back e o cliente
vê a mudança na tela de acompanhamento.

---

## 028 — Balcão com link exclusivo e código rotativo (12–13/11/2026)

**Contexto:** algumas lojas querem retirada só para quem recebeu o link, não para qualquer visitante.
**Decisão:** `fluxoPedidos.modoBalcao` é `cliente` (todos retiram), `link` (só com código) ou `off`.
No modo `link`, o cardápio exige `?codigo=` de 6 caracteres; gerar um link novo rotaciona o código
e derruba o anterior na hora.
**Consequência:** o link antigo vira inútil de propósito — é isso que impede o vazamento de um link
velho. O checkout esconde "retirar na loja" quando `balcaoLiberado` é falso.

---

## 029 — Rodapé do cardápio e horários configuráveis (13/11/2026)

**Contexto:** cliente não achava endereço, redes sociais nem horário no cardápio.
**Decisão:** `Loja` ganha `redesSociais` (até 6) e `mostrarHorarios`; o rodapé mostra endereço,
telefone, redes e grade (quando ligado).
**Consequência:** Configurações ganha a aba "loja" com contato e localização. Loja sem rede
cadastrada não mostra ícone vazio.

---

## 030 — Landing de self-service e tipografia do cardápio público (15–16/11/2026)

**Contexto:** a raiz era o cardápio de uma loja; quem chegava sem slug não entendia o produto.
O cardápio público também precisava de personalidade própria.
**Decisão:** `/` vira landing de self-service (campo de nome gera slug e leva ao cadastro). O
cardápio público e a landing usam **Anton** nos títulos e **Roboto Condensed** no corpo, separados
da tipografia do painel.
**Consequência:** visitante novo tem caminho de cadastro. O público deixa de parecer "painel
repintado" e ganha leitura de cardápio de balcão.

---

## 031 — Carrossel de capas, aviso e cardápio em uma coluna (19–20/11/2026)

**Contexto:** uma capa só não contava a loja; o lojista precisava avisar "hoje não abrimos"; no
desktop o cardápio ficava espalhado demais.
**Decisão:** até **5 capas** no carrossel (`LIMITE_CAPAS`), com `capa` espelhando a primeira para
loja antiga; `aviso` curto (160) em faixa no topo; cardápio em uma coluna de 1080px com header,
busca e seções na mesma linha.
**Consequência:** `GaleriaBanners` no painel e carrossel que respeita `prefers-reduced-motion`.
Sem capa, o topo usa a cor da loja — nada quebra.

---

## 032 — Histórico com busca, período e paginação (20/11/2026)

**Contexto:** a lista crescia e achar pedido antigo virava rolagem infinita; busca por nome errava
acento e busca por telefone errava a máscara.
**Decisão:** `GET /pedidos?tudo=1` com busca livre (nome, telefone ou número), período
(`hoje`/`7`/`30`/`tudo`), paginação (30 por página, máx. 100) e `total`. A busca normaliza acento
e ignora a máscara do telefone.
**Consequência:** o quadro continua recebendo o dia inteiro de uma vez (até 200) e o histórico
pagina. `hoje=1` também traz pedido em aberto de ontem — senão ele sumiria para sempre.

---

## 033 — Configurações e Pedidos como grupos na lateral (23–28/11/2026)

**Contexto:** a lateral crescia e a tela de horários ficava escondida; no celular o sino não
tocava com a aba em segundo plano.
**Decisão:** Configurações vira grupo com subrotas reais (`/atendimento`, `/horarios`, `/loja`) e
Pedidos vira grupo (`/gerenciar`, `/todos`). Endereços antigos redirecionam. O sino continua
tocando com a aba oculta e depois de recarregar, e o popup de pedido novo aparece também no
celular.
**Consequência:** F5 mantém a aba aberta e o link é compartilhável. Áudio depende de ativação do
usuário — o painel avisa e oferece o botão de som.

---

## 034 — Push no aparelho, via PWA (02/12/2026)

**Contexto:** sino e popup só alcançam a aba aberta; com o celular bloqueado ou o painel fechado,
pedido novo não avisava ninguém.
**Decisão:** Web Push com PWA. O painel pede permissão, inscreve o aparelho em `/push/inscricao`
e recebe aviso mesmo com o painel fechado. As chaves VAPID vêm do ambiente ou são geradas uma vez
e guardadas em `Configuracao`. Inscrição morta (404/410) é apagada na hora. O envio no pedido
público é aguardado de propósito (a função serverless pode morrer depois da resposta) e falha no
push não derruba o pedido.
**Consequência:** aviso confiável fora da aba, mas depende de HTTPS, PWA instalável e permissão do
usuário. Continua sendo complemento do polling, do sino e do popup — nunca a única fonte.

---

## 035 — Fora a serifada: Inter assume os títulos (02/12/2026)

**Contexto:** o painel tinha duas famílias (Inter no corpo, Fraunces no h1) e a Fraunces era a
única serifada do produto. O peso e o contraste dela puxavam o olho para o título e brigavam com
a interface, além de custar 67 KB de fonte só para o h1.
**Decisão:** `--fonte-titulo` passa a apontar para a Inter. O h1 sai no peso 650 com tracking
fechado (`-0.022em`) — a hierarquia vem do tamanho e do peso, não de trocar de família. O arquivo
`fraunces-variavel.woff2` foi removido de `public/fontes/`.
**Consequência:** uma família a menos no painel, 67 KB a menos de download e nenhuma serifada no
projeto. O público continua com Anton + Roboto Condensed, que também são sans.

---

## 036 — Design v2: Poppins única e o novo painel do Figma (12/12/2026)

**Contexto:** o painel somava quatro famílias (Inter, JetBrains Mono, Anton e Roboto Condensed)
e uma paleta fria com roxo, enquanto o Figma apontava para outra direção: fundo quente, laranja
e navegação por grupos. Manter as duas linguagens custava download e deixava cada tela com uma
cara diferente.
**Decisão:** **Poppins** (400/500/600/700, auto-hospedada em `public/fontes/`) passa a ser a
única família do produto — painel, landing e cardápio público; Inter, JetBrains Mono, Anton e
Roboto Condensed saem do projeto. O painel adota a paleta do Figma (`#F6F3EC` de fundo, `#EDE8DE`
nas colunas, `#0B0B0B` de texto, `#6E6E69` de texto fraco, borda `#E3E3DF`, laranja `#F4500A` e
`#C63E05` de destaque), raio 10–12px e lateral preta de 260px. A navegação vira Cardápio com
submenu, Horários como item próprio, filtros de status dentro de Pedidos e "Mais" no celular.
Cada etapa do pedido ganha cor própria (azul, roxo, laranja, verde, teal, cinza e vermelho).
**Consequência:** uma família e uma paleta para todo o produto; o público continua com a cor da
loja, mas herda os tokens. Telas ainda não migradas continuam funcionando pelos aliases antigos
de `variaveis.css`. `/admin/pedidos` é a primeira tela migrada: os tipos passam a ser **Delivery /
Retirada / Mesa** ("Retirada" é o `balcao` interno, sem migração de banco) e o quadro mostra só as
etapas ativas, com Concluídos e Cancelados em visões separadas. O que só existe no Figma e não tem
regra no back (pesquisa avançada, taxa editável, troca de tipo/pagamento na edição, tempo médio de
aceite, preço promocional, destaques) fica como **"Em breve"** — desabilitado e sem endpoint novo.

## Limite de requisições (16/12/2026)

**Decisão:** a API passa a ter porteiros por IP (e por IP+e-mail no login) guardados no MongoDB,
na coleção `limites_requisicao` com TTL. Na Vercel a API é serverless: contador em memória não
valeria. O teto geral é 600 req/min por IP (o acompanhamento consulta a cada 3s); pedido público
é 8 a cada 10 min por IP e no máximo 3 pedidos em aberto por telefone na mesma loja; login é 10
tentativas a cada 15 min por IP+e-mail; cadastro é 3 por hora. Corpo JSON limitado a 32kb, pedido
com até 30 itens e 200 unidades, e os campos de texto têm tamanho máximo. Passou do limite: HTTP
429 com `Retry-After` e a mensagem em `{ erro }` que o front já exibe.

**Consequência:** script deixa de conseguir encher o painel de pedidos falsos; cliente normal
não muda de fluxo. Um atacante que troca de IP ainda esbarra no limite por telefone; se aparecer
abuso em volume, o próximo passo é Turnstile no checkout e/ou regra de rate limit na borda da
Vercel.

---

## 039 — Cardápio v2: promoção, destaque, capa de categoria e reordenação (20/12/2026)

**Contexto:** a tela `/admin/cardapio` ainda era a lista simples da fase 2, enquanto o Figma v2
desenha um gerenciador de cardápio com busca, status segmentado, chips por categoria com
"Destaques", lista agrupada, modais de produto e categoria e menu "…". Ao mesmo tempo, preço
promocional, destaque, descrição e capa de categoria estavam listados como "Em breve" porque
não existiam no back.
**Decisão:** no back, `Categoria` ganha `descricao` e `capa`; `Produto` ganha `precoPromocional`
(opcional, em centavos, inteiro ≥ 0 e **menor** que `preco` — validado também quando só o
`preco` muda) e `destaque` (booleano). Dois endpoints novos reordenam em lote:
`PATCH /api/cardapio/categorias/ordem` (`{ ids }` com todas as categorias da loja) e
`PATCH /api/cardapio/produtos/ordem` (`{ categoriaId, ids }` com todos os produtos da
categoria); a lista precisa ser exatamente a do banco, senão 400 sem gravar nada. Excluir
categoria com produtos continua bloqueado (400 com `bloqueio`). O cardápio público
(`GET /api/publico/:slug`) expõe os campos novos, põe os destaques primeiro dentro da
categoria e, no lugar de cobrar `preco`, cobra `precoEfetivo(produto)` = `precoPromocional ??
preco` (promoção inválida é ignorada) — a mesma regra vale para carrinho, checkout, "repetir
pedido" e pedido lançado pelo painel. O upload assinado ganha o tipo `categoria` (pasta
`categorias`, recorte 400×400). No front, `Cardapio.jsx` + `Cardapio.css` são reescritos com
design próprio v2: busca, status Todos/Disponíveis/Indisponíveis, chips (Todos, categorias,
Destaques, Nova categoria), lista agrupada (linha no desktop, cartão de duas colunas no tablet,
cartão no celular), interruptor otimista, arrastar só em ponteiro fino e "Mover para cima/baixo"
no menu "…" para toque/teclado; modais usam `<dialog>` nativo (`.painel-modal`) e a exclusão usa
um diálogo próprio — nunca `window.confirm`. O submenu Cardápio na lateral fica só com Produtos e
Adicionais desabilitado (selo "em breve", sem clique); Destaques vive apenas no chip da tela de
Produtos; `/admin/cardapio/categorias` redireciona para `/itens` e os filtros
vivem em query string (`busca`, `status`, `categoria`). O cardápio público mostra o preço
promocional com o preço antigo riscado e o selo "Em destaque".
**Consequência:** os "Em breve" de preço promocional e destaques deixam de existir; a tela de
Pedidos também passa a usar o preço efetivo ao lançar e editar itens. Produtos sem os campos
novos continuam válidos (promoção nula, destaque falso) e categorias antigas seguem sem capa.
Nada muda para telas legadas: `Cardapio.jsx` não importa mais `Painel.css`. Reordenação parcial
é sempre recusada para não deixar metade da fila trocada. No celular, o cartão do produto é
compacto: foto 88px à esquerda; nome, preço e interruptor (com o status) no meio; editar e "…"
numa coluna fixa na lateral direita do cartão, centralizada na altura (o cartão fica com
~114px de altura e a foto ocupa a altura toda).

---

## 040 — Configurações v2: Funcionamento, Entrega e Loja (24/12/2026)

**Contexto:** a tela de Configurações ainda era um formulário único de horários e dados da loja,
enquanto o Figma v2 (`19 · Configurações — admin`) divide a tela em três abas — Funcionamento,
Entrega e Loja — com abas no tablet/celular, rascunho por aba, pausa imediata e edição de bairros
fora do rascunho. Alguns campos do formulário antigo (tempos de atendimento, retirada no balcão,
datas especiais e alerta sonoro) não existem mais no desenho novo.

**Decisão:** no back, `Loja` ganha `formasPagamento` (enum `['pix', 'cartao', 'dinheiro']`,
padrão as três, pelo menos uma obrigatória — lista vazia/inválida ou valor desconhecido devolve
400); o campo entra em `CAMPOS_EDITAVEIS`, na normalização de `lojas.service.js`, no payload
público (`GET /api/publico/:slug`) e passa a valer no pedido público: `POST /api/publico/:slug/pedidos`
recusa com 400 forma de pagamento que a loja desligou. O pedido lançado pelo painel continua
aceitando as três. `criarBairro` passa a respeitar `ativo` enviado no corpo (antes o schema
aplicava `true` e ignorava o "Atendido" desmarcado). Os campos fora do Figma (tempos de
atendimento, `fluxoPedidos.modoBalcao`/`codigoBalcao`, `datasEspeciais`, som) continuam no banco
e na API sem migração; apenas somem da tela, e os valores gravados seguem valendo. No front, as
rotas viram `/admin/configuracoes/funcionamento`, `/entrega` e `/loja`; `/admin/configuracoes`,
`/atendimento`, `/horarios` e `/admin/horarios` redirecionam para Funcionamento, e `/delivery` e
`/admin/delivery` para Entrega. O submenu lateral de Configurações tem os três itens e só aparece
na própria seção (como o de Cardápio); o pai fica laranja com o filho ativo; no celular,
Configurações vive no menu "Mais" (que fica laranja quando a rota é de Configurações). O
cabeçalho de Funcionamento e Loja ganha "Descartar" e "Salvar alterações", com rascunho por aba
(isolados entre si); Funcionamento e Loja salvam pelo botão do topo, "Descartar" restaura o último
estado salvo da aba ativa, e o interruptor "Aceitando pedidos" grava na hora (pausa de
emergência, fora do rascunho). Entrega é CRUD imediato de bairros (adicionar, editar, ativar e
apagar com `<dialog>` próprio, nunca `window.confirm`), e os botões globais do cabeçalho somem
nessa aba — inclusive no tablet e no celular, onde o Figma os desenha desabilitados; o "Atendido"
do novo bairro agora vale já na criação. Loja ganha prévia ao vivo ("Como o cliente vê"), campo
de logo com upload ou link (o campo de link deixa de ser `<form>` para não aninhar no formulário
da tela), banners, aviso com contador, cor em hexadecimal maiúsculo com "voltar ao padrão" só
quando difere de `#E85D04`, endereço, redes sociais (até 6) e "Mostrar os horários". No
checkout, as formas de pagamento vêm de `loja.formasPagamento` (fallback para as três se vier
vazio/ausente); a forma salva no aparelho só é mantida se ainda estiver ligada, senão cai na
primeira disponível, e o campo de troco só aparece com Dinheiro marcado; o pagamento continua sem
ser persistido em `dadosCliente`. No layout, o trilho de ícones de 92px (641–1024px) substitui a
lateral textual, o menu vira quatro itens de 72×52 com rótulo de 8,5px, o avatar/Sair e o dock de
som/alertas ficam empilhados no rodapé do trilho, o painel de alertas abre à direita do trilho, e
a barra inferior com "Mais" passa a existir só até 640px; a grade da Semana no tablet usa
`96px 223px minmax(0,1fr) 118px` (respiro 17px só na coluna "aberto"), a linha de bairro no
tablet encolhe o preço para 84px e o respiro para 16px para "Jardim Paulista" caber em uma linha,
e a Loja no tablet empilha a prévia acima dos campos.

**Consequência:** o lojista mexe em horários, fluxo, formas de pagamento e identidade sem
publicar meia configuração; pausar pedidos é imediato mesmo com rascunho sujo; bairros continuam
valendo na hora, como o checkout espera. Desligar uma forma de pagamento some com ela do checkout
e faz a API recusar pedidos com ela — inclusive os feitos por link antigo —, mas pedidos lançados
pelo painel seguem aceitando Pix, cartão e dinheiro. Lojas que nunca editaram `formasPagamento`
respondem com as três ligadas (sem migração). O formulário de bairro passa a respeitar o
"Atendido" já na criação. A divergência combinada fica registrada: em Entrega, os botões
"Descartar"/"Salvar alterações" ficam ocultos em todos os tamanhos (o Figma só mostra desabilitado
no tablet/celular), porque bairro não participa de rascunho. O trilho do tablet mantém o dock de
som/alertas empilhado (o Figma só mostra os ícones) e a tela de acompanhamento não muda.

---

## 041 - Cardápio público: entrada animada e troca de tela pelo topo (25/12/2026)

**Contexto:** o cardápio público abria de uma vez, sem hierarquia de entrada, e a navegação
entre as telas da loja mantinha o scroll da tela anterior — quem estava lá embaixo no cardápio
abria o checkout ou o acompanhamento já no meio do formulário.

**Decisão:** no front, a entrada do cardápio público passa a ser em camadas: header e capa
surgem em fade, a busca sobe, a barra de categorias aparece e as pílulas entram em cascata
(40ms entre elas, teto no 9º item); cada seção revela quando cruza a viewport
(`IntersectionObserver` no hook `useRevelar`), com o título subindo primeiro e os cards em
cascata de 55ms parando no 7º item. O estado escondido usa só `opacity 0` (o layout não pula e
a barra de categorias continua medindo a posição certa), o `animation-fill-mode` é sempre
`backwards` para devolver o hover do card, e `prefers-reduced-motion: reduce` desliga tudo e
mostra o conteúdo direto. A barra do carrinho entra de baixo ao aparecer. Um `ScrollAoTopo` no
`BrowserRouter` zera o scroll (`behavior: 'instant'`, antes da pintura) sempre que o pathname
muda — não reage a query string nem a âncora — e liga `history.scrollRestoration = 'manual'`
para o botão de voltar também cair no topo, inclusive no painel.

**Consequência:** o cardápio ganha ritmo de leitura sem atrasar o primeiro card nem esconder
conteúdo de quem pediu menos movimento; seções já reveladas não somem ao rolar de volta. Trocar
de tela (cardápio → checkout → acompanhamento → meus pedidos, ida ou volta pelo histórico)
sempre começa no topo. Sem mudança na API nem no banco.


---

## 042 - Cardápio público: cards e cabeçalho de categoria conforme o Figma refinado (25/12/2026)

**Contexto:** os cards do cardápio público ainda seguiam a versão anterior do Figma: foto de
104px, texto centralizado verticalmente, preço empilhado no canto superior direito (antigo em
cima do atual) e o "+" numa coluna separada. O cabeçalho de categoria tinha título em peso
regular e não mostrava a descrição da categoria, embora a seção "14 · Cardápio público —
refinado" do Figma já definisse tudo isso.

**Decisão:** seguir o Figma refinado ao pé da letra no front (sem mudança de API nem banco).
O card vira uma linha única de 140px: foto 116×116 (raio 14; 12 no celular) à esquerda; à
direita, nome 16px SemiBold, selo "Em destaque" de 18px, descrição 13px em até 2 linhas e,
no rodapé da coluna de texto, o preço atual 15px Bold na cor de texto da loja seguido do
preço antigo 11px Medium riscado. O "+" de 38px fica absoluto no canto inferior direito e a
coluna de texto usa a largura inteira. O padding interno de 11px compensa a borda de 1px
para foto e botão ficarem a 12px da borda; o preço atual reserva 72px (como o layer do
Figma), então o antigo começa 80px depois do início do atual. A grade fica com 3 colunas no
desktop (348px, vão 18), 2 no tablet (356px, vão 16) e 1 no celular (358px, vão 12).

O cabeçalho de categoria ganha a barrinha de 4×24 na cor da loja, título 26px SemiBold
(22px no celular), régua de 1px até o fim da coluna e a descrição da categoria (14px/22,
13,5px/20 no celular) logo abaixo; o padding de 4px no topo da seção e os 8px depois da
descrição reproduzem o cabeçalho de 74px (72px no celular) e a grade começa 92px abaixo do
topo da seção (76px no celular). A descrição entra nas mesmas regras de revelação por
`useRevelar`, nas animações e nos blocos de `prefers-reduced-motion` e impressão.

**Consequência:** os cards e o cabeçalho batem com o Figma nas três larguras; o preço antigo
só aparece quando há promoção válida e a ordem visual é atual → antigo. As animações de
entrada continuam iguais (só `opacity` e `transform`), sem deslocar a barra de categorias.

---

## 043 - Checkout: máscara no telefone / WhatsApp (26/12/2026)

**Contexto:** o campo "Telefone / WhatsApp" do checkout aceitava qualquer texto e só era
validado no envio (mínimo de 10 dígitos), então o cliente digitava sem ver o formato esperado
e podia deixar pontuação fora do padrão ou colar o número com DDI.

**Decisão:** no front, o campo ganha a máscara brasileira de telefone em
`src/utils/telefone.js`: `(DD) XXXX-XXXX` para 10 dígitos (fixo) e `(DD) XXXXX-XXXX` para 11
(celular), com no máximo 11 dígitos. A formatação acontece em tempo real; letras e outros
caracteres são descartados; o cursor é preservado ao editar no meio; e Backspace/Delete em
cima de parêntese, espaço ou hífen apaga também o dígito vizinho para a tecla não "travar"
no separador. Número colado com DDI (`+55`) ou zero de discagem é normalizado antes da
máscara (o prefixo só sai quando passa de 11 dígitos, então DDD 55 continua valendo), e o
`maxLength` do input foi removido para o texto colado chegar inteiro ao handler. O telefone
salvo sem máscara por versão antiga é reformatado ao abrir o checkout. O valor formatado fica
no campo, é o que `dadosCliente` guarda no aparelho e o que vai em `cliente.telefone` no
pedido; a API continua extraindo `telefoneDigitos` e validando de 10 a 11 dígitos com DDD,
sem mudança de contrato.

**Consequência:** o checkout mostra e guarda o telefone no formato brasileiro em desktop e
celular, inclusive números colados ou salvos antes da máscara. O limite de 11 dígitos alinha
o campo com a validação da API. Sem mudança na API, no banco ou nos demais campos de
telefone do sistema.

---

## 044 - Alarme de pedido novo: sino agudo mais limpo e mais alto (26/12/2026)

**Contexto:** o alarme era um sino sintetizado (Web Audio) com quatro notas B5/E5 por
badalada, harmônicos de oitava e quinta fortes (0,32 e 0,13) sustentados por toda a nota,
ataque de 6 ms e rajadas de 5 badaladas a cada 3,5 s. O brilho metálico em 2–3 kHz deixava o
som estridente e cansativo, e o pico do áudio ficava em ~0,47 (baixo).

**Decisão:** manter as mesmas notas (B5 → E5, o alarme continua agudo) e a síntese sem
arquivo, mudando o desenho do som em `src/servicos/som.js`: os harmônicos de 2,01× e 3,03×
caem para 0,12 e 0,03 e passam a decair em 45% e 28% do tempo da fundamental; ataque de
12 ms; notas mais longas (0,95 s e 1,45 s, com a segunda entrando 0,2 s depois); compressor
master (threshold −16 dB, knee 20, ratio 3, attack 6 ms, release 300 ms) e ganho final
1,2038 calibrado no `OfflineAudioContext` para o pico renderizado ficar em ~0,94 (−0,5 dBFS),
o maior valor sem clipar no alto-falante. A rajada do alerta no painel passa a ter 3 toques,
um a cada 3,0 s, com 16 s de silêncio antes de repetir (25 s por ciclo); `tocarAlerta` usa
os mesmos padrões e `pararAlerta` continua calando apenas o grupo do alerta.

**Consequência:** o alarme fica agudo e mais presente, sem a estridência de 2–3 kHz: pico
0,94 contra 0,47 do anterior e energia média da rajada +5,4 dB (RMS), medidos na renderização
do próprio módulo. O teste do botão de som usa o mesmo timbre. Sem arquivo de áudio, sem
dependência nova e sem mudança na API, no banco ou no push (que segue com o som padrão do
sistema).

---

## 045 - Ambientes separados: banco de produção e banco de desenvolvimento (28/12/2026)

**Contexto:** desde a fase 0 o `.env` local e a Vercel apontavam para o mesmo banco do
Atlas (`sistema-delivery`). Qualquer `npm run dev`, script ou teste rodado na máquina de
desenvolvimento escrevia no banco real: a loja Churrasco do Geilson acumulou pedidos e
produtos de teste, e um teste podia apagar pedido de verdade. O Churrasco do Geilson
estava ativo em produção, mas ainda com cardápio de teste, e decidiu-se abrir a loja real
em um banco limpo, cadastrado manualmente pelo superadmin.

**Decisão:** manter um único cluster e um único usuário do Atlas, mas separar por nome de
banco no `MONGODB_URI`: **`sistema-delivery-prod`** para produção (ambiente Production da
Vercel, nascido só com o superadmin novo, sem lojas) e **`sistema-delivery-dev`** para
desenvolvimento (cópia completa do banco antigo, usado pelo `.env` local e pelo ambiente
Preview da Vercel). O `JWT_SEGREDO` local foi trocado por um valor próprio; o de produção
continua só na Vercel. Antes da mudança foi feito um backup local do banco antigo em
`C:\Users\Jesse\backups\icardapio`. O banco `sistema-delivery` antigo fica congelado como
reserva por alguns dias e depois é descartado. O `.env.example` e o `AGENTS.md` passam a
documentar os dois nomes e a regra de nunca apontar o `.env` local para produção.

**Consequência:** pedido criado em `localhost` não aparece nem suja o painel de produção, e
o banco real começa do zero (numeração de pedidos a partir do #1) só com a loja que o
superadmin cadastrar. Scripts pontuais que precisem do banco real recebem o
`MONGODB_URI` de produção explicitamente, de forma deliberada. Sem mudança de código, de
rotas ou de modelo de dados; a cota gratuita de 512 MB do Atlas passa a ser dividida entre
os dois bancos. Push e Cloudinary não mudam (as inscrições de push do ambiente de teste
ficam no `-dev`; o aparelho do balcão assina de novo em produção).

---

## 046 — Backup diário do banco de produção neste PC (28/12/2026)

**Contexto:** depois da separação de ambientes (045), o banco `sistema-delivery-prod` guarda
os dados reais da loja e o plano gratuito M0 do Atlas não tem backup automático. Um pedido
apagado por engano, uma alteração errada ou um erro de script não teriam de onde ser
restaurados; a única cópia existente era o backup manual do banco antigo.

**Decisão:** criar o script `icardapio-api/src/scripts/backup-producao.js`
(`npm run backup:prod`), que lê o login do Atlas do `.env` local (que aponta para
`sistema-delivery-dev`), troca apenas o nome do banco para `sistema-delivery-prod` e exporta
todas as coleções em EJSON (preservando ObjectId e datas) para
`C:\Users\Jesse\backups\icardapio\producao\AAAA-MM-DD`, fora dos repositórios, junto com um
`manifesto.json` (data, banco e contagem por coleção) e um `backup.log`. Cada arquivo é
relido após a gravação para conferir a contagem; o backup do dia só substitui o anterior
depois de completo (grava numa pasta temporária e renomeia), e a limpeza de pastas com mais
de 30 dias só acontece após um backup bem-sucedido. Em falha, nada é apagado e o erro vai
para o log (com credenciais mascaradas); o script recusa rodar se o `.env` não apontar para
`sistema-delivery-dev`. A tarefa `icardapio-backup-prod` do Agendador de Tarefas do Windows
roda o script todo dia às 12:00, com "executar assim que possível se o PC estava
desligado", sob o usuário Jesse (sessão interativa). A pasta pode ser trocada por
`BACKUP_PASTA`. Restaurar é sempre manual e deliberado: importar os EJSON para um banco
novo e conferir as contagens contra o manifesto; nunca automático.

**Consequência:** existe uma cópia diária dos dados de produção neste PC, validada por um
teste de restauração em banco temporário (contagens e conteúdo idênticos, tipos preservados,
temporário apagado). A cópia não é transacional entre coleções e depende do PC estar ligado
e do usuário Jesse estar logado em algum momento do dia; se o PC quebrar, as cópias vão
junto (próximo nível: copiar a pasta para a nuvem). O `.env` local continua sem apontar para
produção, e o site e a API em produção não mudam.

---

## 047 — Seção Usuários no superadmin e sessão invalidável (28/12/2026)

**Contexto:** o superadmin só enxergava lojas e o resumo da plataforma. Se o dono de uma
loja esquecia a senha, perdia o acesso ao e-mail ou precisava ser desconectado na hora (por
exemplo, aparelho emprestado no balcão), não havia caminho pelo painel: só mexendo direto no
banco. Com JWT sem estado, apagar ou trocar a senha também não derrubava uma sessão já
aberta — o token continuava valendo até vencer.

**Decisão:** criar a seção **Usuários** no painel do superadmin e permitir encerrar sessões
de fora, sem guardar lista de tokens (a Vercel é serverless e várias instâncias atendem ao
mesmo tempo):

- **`versaoSessao`** (Number, padrão 0) em `Usuario`. O JWT passa a carregar `versaoSessao`, e
  `autenticar` compara esse número com o do banco; se divergir, responde
  `401 { erro: "Sessão encerrada. Entre de novo." }`. Token antigo sem o claim conta como 0,
  então o deploy não derruba as sessões existentes. Usuário sem o campo gravado também
  conta como 0.
- **Deslogar** = `POST /api/super/usuarios/:id/deslogar`, incrementa `versaoSessao` daquele
  usuário (`$inc`); todos os tokens anteriores dele viram inválidos na próxima chamada.
  **Deslogar usuários conectados** = `POST /api/super/usuarios/deslogar-todos`, incrementa
  todos exceto o superadmin que clicou e devolve `{ deslogados }` (quantos foram atingidos).
- **Listar e editar:** `GET /api/super/usuarios` devolve nome, e-mail, papel, ativo e a loja
  (sem `senhaHash`, sem `versaoSessao`); `PATCH /api/super/usuarios/:id` aceita `{ email?, senha? }`,
  normaliza o e-mail (trim + minúsculo), recusa formato inválido (400) e duplicado (409),
  mantém a senha atual quando o campo vem vazio e grava a nova com bcrypt. Vale também para
  o próprio superadmin.
- **Senha mínima unificada em 8** (`SENHA_MIN = 8`, `SENHA_MAX = 100` em `constantes.js`),
  valendo no cadastro público, na criação manual de loja e na edição pelo superadmin — no
  back e no front (`minLength`). Login não revalida tamanho: senha antiga com menos de 8
  continua entrando.
- **No front:** a seção lista os usuários com botão **Editar** (modal só de e-mail, nova
  senha e confirmação, com mostrar/ocultar e mínimo 8; envia só o que mudou) e **Deslogar**
  por linha, mais o botão global **Deslogar usuários conectados**. Confirmação em `<dialog>`
  próprio (sem `window.confirm`) e feedback na própria tela (sem `alert`). Deslogar a si
  mesmo chama `sair()` e volta ao login.
- **401 global no front:** `requisitar` dispara um tratador registrado pelo `AuthProvider`
  quando uma chamada com token leva 401 — exceto `/auth/login` (senha errada tem mensagem
  própria) e `/auth/eu` (checagem inicial, que só limpa o token para não jogar quem está no
  cardápio público para o login). O tratador apaga o token, limpa o usuário, vai para
  `/admin/login` e o login mostra "Sessão encerrada. Entre de novo."; `entrar()` e `sair()`
  limpam o aviso.

**Consequência:** trocar e-mail ou senha **não** derruba sessões por si só (o dono precisa
fazer login de novo para testar, ou o superadmin clica em Deslogar); a inscrição de push é
da loja/aparelho, não da sessão, e não é afetada. Um token deslogado só é rejeitado na
próxima chamada — o polling do painel, por exemplo, já leva 401 e a tela cai no login com o
aviso; na tela do superadmin, que não faz polling, a sessão encerrada aparece na próxima
ação. O login do deslogado passa a usar a senha nova imediatamente. A seção nova não cria
nem apaga usuários e não muda papel, nome, loja ou `ativo`: criar atendente e trocar o
próprio perfil continuam na lista de "não implementado".

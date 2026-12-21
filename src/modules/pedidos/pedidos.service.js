import mongoose from 'mongoose'
import {
  FORMAS_PAGAMENTO,
  ORDEM_STATUS,
  STATUS_EM_ABERTO,
  STATUS_PEDIDO,
  TIPOS_PEDIDO,
} from '../../config/constantes.js'
import { ApiError } from '../../lib/ApiError.js'
import { pedidoPublico } from '../../lib/pedidoPublico.js'
import { precoEfetivo } from '../../lib/preco.js'
import { emitirParaLoja, emitirParaPedido } from '../../lib/socket.js'
import { Bairro } from '../../models/Bairro.js'
import { Loja } from '../../models/Loja.js'
import { Pedido } from '../../models/Pedido.js'
import { Produto } from '../../models/Produto.js'

// O quadro carrega o dia inteiro de uma vez; o histórico pagina.
const LIMITE_LISTA = 200
const LIMITE_PAGINA = 30
const LIMITE_MAXIMO = 100

// Períodos do histórico. "tudo" é a ausência de filtro, não um número.
const DIAS_DO_PERIODO = { hoje: 1, 7: 7, 30: 30 }

// Mesmo teto da criação pública: 99 unidades por item já é exagero.
const MAXIMO_POR_ITEM = 99
const MAXIMO_ITENS = 30
const MAXIMO_UNIDADES = 200

// Pedido que já terminou pode sair da operação (arquivar/remover).
// Pedido em andamento não: se sumir da fila, ninguém entrega.
const STATUS_FINALIZADOS = [STATUS_PEDIDO.ENTREGUE, STATUS_PEDIDO.CANCELADO]

function inicioDoDia() {
  const inicio = new Date()
  inicio.setHours(0, 0, 0, 0)
  return inicio
}

// Começo do dia de N dias atrás, contando hoje. 7 dias = hoje + os 6 anteriores.
function inicioDeDiasAtras(dias) {
  const inicio = inicioDoDia()
  inicio.setDate(inicio.getDate() - (dias - 1))
  return inicio
}

function escaparRegex(valor) {
  return valor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Vogal e consoante com acento aceitam as duas formas: "jose" acha "José" e
// "josé" também. Sem isso a busca do painel erraria o nome mais comum do país.
const LETRAS_ACENTUADAS = {
  a: 'aáàâãä',
  c: 'cç',
  e: 'eéèêë',
  i: 'iíìîï',
  n: 'nñ',
  o: 'oóòôõö',
  u: 'uúùûü',
  y: 'yýÿ',
}

function regexDeNome(termo) {
  const base = termo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  const padrao = Array.from(base)
    .map((letra) => {
      const variantes = LETRAS_ACENTUADAS[letra]

      // A classe precisa dos colchetes: sem eles o padrão viraria uma
      // sequência literal de letras ("eéèêë") em vez de "qualquer uma destas".
      return variantes ? `[${variantes}]` : escaparRegex(letra)
    })
    .join('')

  return new RegExp(padrao, 'i')
}

/*
 * Telefone é gravado como o lojista digitou — "(11) 98765-4321" —, então a
 * busca por "98765" precisa ignorar a máscara no meio dos dígitos.
 */
function regexDeTelefone(digitos) {
  return new RegExp(digitos.split('').map(escaparRegex).join('[^0-9]*'))
}

/*
 * Busca livre do histórico: nome do cliente, telefone e número do pedido.
 * Devolve um $or, ou null quando o campo está vazio.
 */
function filtroDeBusca(termo) {
  const limpo = texto(termo).replace(/^#/, '').trim()

  if (!limpo) return null

  const digitos = limpo.replace(/\D/g, '')
  const clausulas = [{ 'cliente.nome': regexDeNome(limpo) }]

  if (digitos.length >= 2) {
    if (/^\d+$/.test(limpo)) clausulas.push({ numero: Number(limpo) })
    clausulas.push({ 'cliente.telefone': regexDeTelefone(digitos) })
  }

  return { $or: clausulas }
}

// Em que "marco" do pedido cada status entra. Cancelado não tem marco: não é
// uma etapa do atendimento.
const MARCO_DO_STATUS = {
  [STATUS_PEDIDO.ACEITO]: 'aceitoEm',
  [STATUS_PEDIDO.PREPARANDO]: 'preparandoEm',
  [STATUS_PEDIDO.PRONTO]: 'prontoEm',
  [STATUS_PEDIDO.SAIU_ENTREGA]: 'saiuEm',
  [STATUS_PEDIDO.ENTREGUE]: 'entregueEm',
}

function marcoDoStatus(status) {
  return MARCO_DO_STATUS[status] || null
}

/*
 * Voltar uma etapa apaga os marcos das etapas que deixaram de existir.
 *
 * Sem isso o pedido voltaria com "prontoEm" de 20:40 e "saiuEm" de 20:52
 * gravados: o contador da etapa nova mostraria horas que não aconteceram e o
 * resumo de tempos viraria ficção.
 */
function limparMarcosDepoisDe(pedido, statusDestino) {
  const destino = ORDEM_STATUS.indexOf(statusDestino)

  for (const status of ORDEM_STATUS) {
    if (ORDEM_STATUS.indexOf(status) <= destino) continue

    const marco = marcoDoStatus(status)
    if (marco) pedido.marcos[marco] = undefined
  }
}

function ehVerdadeiro(valor) {
  return valor === true || valor === '1' || valor === 'true'
}

function texto(valor) {
  return valor === undefined || valor === null ? '' : String(valor).trim()
}

function exigirTexto(valor, mensagem, maximo) {
  const limpo = texto(valor)

  if (!limpo) {
    throw new ApiError(400, mensagem)
  }

  if (maximo && limpo.length > maximo) {
    throw new ApiError(400, `${mensagem} Use no máximo ${maximo} caracteres.`)
  }

  return limpo
}

function textoComLimite(valor, maximo, campo) {
  const limpo = texto(valor)

  if (limpo.length > maximo) {
    throw new ApiError(400, `${campo} deve ter no máximo ${maximo} caracteres.`)
  }

  return limpo
}

// Preço é dinheiro: soma de float vira 52.899999999. Duas casas e pronto.
function arredondar(valor) {
  return Math.round(valor * 100) / 100
}

/*
 * Lista de pedidos da loja, com dois modos:
 *
 * - Quadro (padrão): fila viva, mais antigo primeiro, `hoje` ligado.
 * - Histórico (`tudo=1`): tudo o que a loja já recebeu, mais recente
 *   primeiro, com busca, período e paginação.
 *
 * A consulta é montada por uma lista de condições que caem num $and. Antes o
 * `hoje` e a busca usariam a mesma chave $or e uma apagaria a outra.
 */
export async function listarPedidos(lojaId, filtros = {}) {
  const tudo = ehVerdadeiro(filtros.tudo)
  const consulta = { lojaId }
  const condicoes = []

  // Arquivado é histórico: só volta para a tela quando ela pede.
  // $ne: true também pega os pedidos antigos, que não têm o campo.
  // No histórico (`tudo`) a etiqueta é ignorada: pedido arquivado é pedido
  // que a loja já fez, e ele tem que aparecer na busca.
  if (!tudo) {
    consulta.arquivado = ehVerdadeiro(filtros.arquivados) ? true : { $ne: true }
  }

  if (filtros.status) {
    // Atalho do histórico: "em andamento" é tudo que ainda não terminou.
    if (filtros.status === 'em_andamento') {
      condicoes.push({ status: { $in: STATUS_EM_ABERTO } })
    } else {
      if (!Object.values(STATUS_PEDIDO).includes(filtros.status)) {
        throw new ApiError(400, 'Status inválido')
      }

      condicoes.push({ status: filtros.status })
    }
  }

  if (ehVerdadeiro(filtros.hoje)) {
    // Pedido em aberto é sempre do "agora". Sem isso, pedido que ficou de
    // ontem conta no resumo mas some do quadro — e some pra sempre.
    condicoes.push({
      $or: [{ criadoEm: { $gte: inicioDoDia() } }, { status: { $in: STATUS_EM_ABERTO } }],
    })
  }

  const periodo = texto(filtros.periodo)

  if (periodo && periodo !== 'tudo') {
    const dias = DIAS_DO_PERIODO[periodo]

    if (!dias) {
      throw new ApiError(400, 'Período inválido. Use hoje, 7, 30 ou tudo.')
    }

    condicoes.push({ criadoEm: { $gte: inicioDeDiasAtras(dias) } })
  }

  const busca = filtroDeBusca(filtros.busca)

  if (busca) condicoes.push(busca)

  if (condicoes.length) consulta.$and = condicoes

  // Fila: mais antigo primeiro, porque quem chegou antes é prioridade.
  // Histórico é o contrário — ali o que interessa é o mais recente.
  const ordem = tudo || ehVerdadeiro(filtros.arquivados) ? -1 : 1

  // Sem `limite` o quadro recebe o dia inteiro de uma vez; o histórico, uma
  // página por vez.
  const pagina = Math.max(1, Number(filtros.pagina) || 1)
  const pedidoDeLimite = Number(filtros.limite) || 0
  const padrao = tudo ? LIMITE_PAGINA : LIMITE_LISTA
  const limite = pedidoDeLimite > 0 ? Math.min(pedidoDeLimite, LIMITE_MAXIMO) : padrao

  const [pedidos, total] = await Promise.all([
    Pedido.find(consulta)
      .sort({ criadoEm: ordem })
      .skip((pagina - 1) * limite)
      .limit(limite),
    Pedido.countDocuments(consulta),
  ])

  return { pedidos, total, pagina, limite }
}

export async function buscarPedido(lojaId, id) {
  const pedido = await Pedido.findOne({ _id: id, lojaId })

  if (!pedido) {
    throw new ApiError(404, 'Pedido não encontrado')
  }

  return pedido
}

export async function mudarStatus(lojaId, id, novoStatus) {
  if (!Object.values(STATUS_PEDIDO).includes(novoStatus)) {
    throw new ApiError(400, 'Status inválido')
  }

  const pedido = await buscarPedido(lojaId, id)

  if (pedido.status === STATUS_PEDIDO.CANCELADO) {
    throw new ApiError(400, 'Este pedido já foi cancelado')
  }

  if (pedido.status === STATUS_PEDIDO.ENTREGUE) {
    throw new ApiError(400, 'Este pedido já foi entregue')
  }

  if (novoStatus === pedido.status) {
    return pedido
  }

  // Cancelar é sempre permitido (menos em pedido já finalizado, tratado acima).
  // Fora isso, o status anda para frente e também pode voltar: quem atende às
  // vezes clica cedo demais e precisa corrigir.
  if (novoStatus !== STATUS_PEDIDO.CANCELADO) {
    const atual = ORDEM_STATUS.indexOf(pedido.status)
    const novo = ORDEM_STATUS.indexOf(novoStatus)

    if (novo < atual) limparMarcosDepoisDe(pedido, novoStatus)
  }

  pedido.status = novoStatus

  const marco = marcoDoStatus(novoStatus)
  if (marco) pedido.marcos[marco] = new Date()

  await pedido.save()

  // Painel de todas as abas da loja + tela de acompanhamento do cliente.
  // Para o cliente vai a versão pública: sem lojaId, sem produtoId.
  emitirParaLoja(lojaId, 'pedido:atualizado', { pedido })
  emitirParaPedido(pedido._id, 'pedido:status', { pedido: pedidoPublico(pedido) })

  return pedido
}

/**
 * Arquivar tira o pedido do quadro sem apagar nada.
 * Só vale para pedido que já terminou — pedido em andamento some da fila e
 * ninguém entrega.
 */
export async function arquivarPedido(lojaId, id, arquivado) {
  const pedido = await buscarPedido(lojaId, id)
  const valor = Boolean(arquivado)

  if (pedido.arquivado === valor) {
    return pedido
  }

  if (valor && !STATUS_FINALIZADOS.includes(pedido.status)) {
    throw new ApiError(400, 'Só dá para arquivar pedido entregue ou cancelado')
  }

  pedido.arquivado = valor
  await pedido.save()

  emitirParaLoja(lojaId, 'pedido:atualizado', { pedido })

  return pedido
}

/**
 * Editar pedido em andamento.
 *
 * O lojista corrige o que o cliente digitou errado — nome, telefone, endereço,
 * um item a mais ou a menos — sem cancelar e refazer. Refazer perderia o
 * número, a posição na fila e o histórico do atendimento.
 *
 * Pedido finalizado não se edita: mudaria faturamento e relatório de algo que
 * já aconteceu. Arquivado idem — primeiro sai do histórico, depois edita.
 */
export async function editarPedido(lojaId, id, dados = {}) {
  const pedido = await buscarPedido(lojaId, id)

  if (pedido.arquivado) {
    throw new ApiError(400, 'Pedido arquivado não pode ser editado. Desarquive primeiro.')
  }

  if (STATUS_FINALIZADOS.includes(pedido.status)) {
    throw new ApiError(400, 'Pedido já finalizado não pode ser editado')
  }

  if (!dados || typeof dados !== 'object') {
    throw new ApiError(400, 'Dados inválidos')
  }

  if (dados.cliente) {
    if (dados.cliente.nome !== undefined) {
      pedido.cliente.nome = exigirTexto(dados.cliente.nome, 'Informe o nome do cliente', 100)
    }

    if (dados.cliente.telefone !== undefined) {
      pedido.cliente.telefone = exigirTexto(dados.cliente.telefone, 'Informe o telefone do cliente', 20)
      pedido.cliente.telefoneDigitos = pedido.cliente.telefone.replace(/\D/g, '')
    }
  }

  // Endereço só existe em delivery; balcão e mesa não têm para onde entregar.
  if (dados.endereco && pedido.tipo === TIPOS_PEDIDO.DELIVERY) {
    pedido.endereco.rua = exigirTexto(dados.endereco.rua, 'Informe a rua', 150)
    pedido.endereco.numero = exigirTexto(dados.endereco.numero, 'Informe o número', 20)
    pedido.endereco.complemento = textoComLimite(dados.endereco.complemento, 100, 'O complemento')
    pedido.endereco.referencia = textoComLimite(dados.endereco.referencia, 100, 'A referência')
  }

  if (dados.observacao !== undefined) {
    pedido.observacao = textoComLimite(dados.observacao, 500, 'A observação')
  }

  // O bairro é o dono da taxa de entrega: trocar de bairro reprecifica o
  // frete com o valor de hoje. Se o bairro continuar o mesmo, preserva a taxa
  // que o cliente aceitou na compra (mesmo que o cadastro tenha mudado depois).
  if (dados.bairroId !== undefined && pedido.tipo === TIPOS_PEDIDO.DELIVERY) {
    const mesmoBairro = pedido.bairroId && String(pedido.bairroId) === String(dados.bairroId)

    if (!mesmoBairro) {
      const bairro = mongoose.isValidObjectId(dados.bairroId)
        ? await Bairro.findOne({ _id: dados.bairroId, lojaId, ativo: true })
        : null

      if (!bairro) {
        throw new ApiError(400, 'Escolha um bairro para entrega')
      }

      pedido.bairroId = bairro._id
      pedido.bairroNome = bairro.nome
      pedido.taxaEntrega = bairro.taxaEntrega
    }
  }

  if (dados.itens !== undefined) {
    if (!Array.isArray(dados.itens) || dados.itens.length === 0) {
      throw new ApiError(400, 'O pedido precisa de pelo menos um item')
    }

    if (dados.itens.length > MAXIMO_ITENS) {
      throw new ApiError(400, `O pedido pode ter no máximo ${MAXIMO_ITENS} itens`)
    }

    const daCompra = new Map(pedido.itens.map((item) => [String(item.produtoId), item]))
    const vistos = new Set()
    const itens = []
    let subtotal = 0

    for (const item of dados.itens) {
      const quantidade = Number(item?.quantidade)

      if (!item?.produtoId) {
        throw new ApiError(400, 'Item sem produto')
      }

      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAXIMO_POR_ITEM) {
        throw new ApiError(400, 'Quantidade inválida')
      }

      // Produto indisponível hoje ainda pode ser mantido: o lojista está
      // arrumando o pedido, não vendendo do cardápio.
      const produto = await Produto.findOne({ _id: item?.produtoId, lojaId })

      if (!produto) {
        throw new ApiError(400, 'Um dos itens não existe mais no cardápio')
      }

      const chave = String(produto._id)

      if (vistos.has(chave)) {
        throw new ApiError(400, 'O mesmo item aparece duas vezes no pedido')
      }

      vistos.add(chave)

      // Item que já estava no pedido guarda o preço da compra: corrigir a
      // quantidade não pode reprecificar o que o cliente já viu e aceitou.
      const daCompraAnterior = daCompra.get(chave)
      const preco = daCompraAnterior?.precoUnitario ?? precoEfetivo(produto)

      itens.push({
        produtoId: produto._id,
        nome: daCompraAnterior?.nome || produto.nome,
        precoUnitario: preco,
        quantidade,
        observacao:
          item.observacao !== undefined
            ? textoComLimite(item.observacao, 200, 'A observação do item')
            : daCompraAnterior?.observacao || '',
      })

      subtotal += preco * quantidade
    }

    pedido.itens = itens
    pedido.subtotal = arredondar(subtotal)
  }

  // Subtotal e taxa fecham o total: mexer em item ou bairro atualiza os dois.
  pedido.total = arredondar(pedido.subtotal + pedido.taxaEntrega)

  // Editar item ou trocar de bairro pode derrubar/levantar o total; o troco
  // combinado não pode ficar menor.
  if (pedido.pagamento === 'dinheiro' && pedido.trocoPara > 0 && pedido.trocoPara < pedido.total) {
    throw new ApiError(400, 'O troco combinado ficou menor que o novo total do pedido')
  }

  await pedido.save()

  emitirParaLoja(lojaId, 'pedido:atualizado', { pedido })
  // A tela do cliente também acompanha: itens e total mudaram embaixo dele.
  emitirParaPedido(pedido._id, 'pedido:status', { pedido: pedidoPublico(pedido) })

  return pedido
}

/**
 * Criar pedido pelo painel.
 *
 * É o pedido que não passou pelo cardápio: cliente ligou, pediu na mesa ou
 * apareceu no balcão. O lojista lança e ele entra na mesma fila dos outros —
 * mesmo número, mesmo quadro, mesmo histórico.
 *
 * Diferente do pedido público: mesa é permitida, item indisponível pode ser
 * lançado (o lojista sabe o que tem) e o telefone é opcional.
 */
export async function criarPedidoPainel(lojaId, dados = {}) {
  const loja = await Loja.findById(lojaId)

  if (!loja) {
    throw new ApiError(404, 'Loja não encontrada')
  }

  if (!Object.values(TIPOS_PEDIDO).includes(dados.tipo)) {
    throw new ApiError(400, 'Tipo de pedido inválido')
  }

  if (!FORMAS_PAGAMENTO.includes(dados.pagamento)) {
    throw new ApiError(400, 'Forma de pagamento inválida')
  }

  if (!Array.isArray(dados.itens) || dados.itens.length === 0) {
    throw new ApiError(400, 'Adicione pelo menos um item')
  }

  if (dados.itens.length > MAXIMO_ITENS) {
    throw new ApiError(400, `O pedido pode ter no máximo ${MAXIMO_ITENS} itens`)
  }

  const cliente = {
    nome: exigirTexto(dados.cliente?.nome, 'Informe o nome do cliente', 100),
    // Balcão e mesa nem sempre têm telefone. Delivery tem, mas quem atende
    // pode esquecer de perguntar — melhor não travar o pedido por isso.
    telefone: textoComLimite(dados.cliente?.telefone, 20, 'O telefone'),
  }

  const telefoneDigitos = cliente.telefone.replace(/\D/g, '')

  const itens = []
  const vistos = new Set()
  let subtotal = 0
  let unidades = 0

  for (const item of dados.itens) {
    const quantidade = Number(item?.quantidade)

    if (!item?.produtoId) {
      throw new ApiError(400, 'Item sem produto')
    }

    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAXIMO_POR_ITEM) {
      throw new ApiError(400, 'Quantidade inválida')
    }

    unidades += quantidade

    if (unidades > MAXIMO_UNIDADES) {
      throw new ApiError(400, `O pedido pode ter no máximo ${MAXIMO_UNIDADES} unidades`)
    }

    const produto = await Produto.findOne({ _id: item.produtoId, lojaId })

    if (!produto) {
      throw new ApiError(400, 'Um dos itens não existe no cardápio')
    }

    const chave = String(produto._id)

    if (vistos.has(chave)) {
      throw new ApiError(400, 'O mesmo item aparece duas vezes no pedido')
    }

    vistos.add(chave)

    const precoUnitario = precoEfetivo(produto)

    itens.push({
      produtoId: produto._id,
      nome: produto.nome,
      precoUnitario,
      quantidade,
      observacao: textoComLimite(item.observacao, 200, 'A observação do item'),
    })

    subtotal += precoUnitario * quantidade
  }

  let endereco = { rua: '', numero: '', complemento: '', referencia: '' }
  let bairroId = null
  let bairroNome = ''
  let taxaEntrega = 0
  let mesa = null

  if (dados.tipo === TIPOS_PEDIDO.DELIVERY) {
    const bairro = await Bairro.findOne({
      _id: dados.bairroId,
      lojaId,
      ativo: true,
    })

    if (!bairro) {
      throw new ApiError(400, 'Escolha um bairro para entrega')
    }

    endereco = {
      rua: exigirTexto(dados.endereco?.rua, 'Informe a rua', 150),
      numero: exigirTexto(dados.endereco?.numero, 'Informe o número', 20),
      complemento: textoComLimite(dados.endereco?.complemento, 100, 'O complemento'),
      referencia: textoComLimite(dados.endereco?.referencia, 100, 'A referência'),
    }

    bairroId = bairro._id
    bairroNome = bairro.nome
    taxaEntrega = bairro.taxaEntrega
  }

  if (dados.tipo === TIPOS_PEDIDO.MESA) {
    mesa = Number(dados.mesa)

    if (!Number.isInteger(mesa) || mesa < 1 || mesa > 999) {
      throw new ApiError(400, 'Informe o número da mesa')
    }
  }

  subtotal = arredondar(subtotal)

  const total = arredondar(subtotal + taxaEntrega)
  const trocoPara = dados.pagamento === 'dinheiro' ? Number(dados.trocoPara || 0) : 0

  if (!Number.isInteger(trocoPara) || trocoPara < 0) {
    throw new ApiError(400, 'Valor de troco inválido')
  }

  if (trocoPara > 0 && trocoPara < total) {
    throw new ApiError(400, 'O valor para troco é menor que o total do pedido')
  }

  // Mesmo contador atômico do pedido público: dois pedidos no mesmo segundo
  // não podem receber o mesmo número.
  if (!loja.proximoNumero) {
    await Loja.updateOne(
      {
        _id: loja._id,
        $or: [{ proximoNumero: { $exists: false } }, { proximoNumero: { $lt: 1 } }],
      },
      { $set: { proximoNumero: 1 } },
    )
  }

  const lojaAntes = await Loja.findOneAndUpdate(
    { _id: loja._id },
    { $inc: { proximoNumero: 1 } },
    { new: false },
  )

  // Auto-aceite vale também para o pedido lançado pelo painel: a regra é da
  // loja, não da origem do pedido.
  const autoAceite = loja.fluxoPedidos?.autoAceite === true

  const pedido = await Pedido.create({
    lojaId: loja._id,
    numero: lojaAntes.proximoNumero,
    cliente: { ...cliente, telefoneDigitos },
    tipo: dados.tipo,
    mesa,
    endereco,
    bairroId,
    bairroNome,
    taxaEntrega,
    itens,
    subtotal,
    total,
    status: autoAceite ? STATUS_PEDIDO.ACEITO : STATUS_PEDIDO.NOVO,
    aceitoAutomaticamente: autoAceite,
    marcos: autoAceite ? { aceitoEm: new Date() } : {},
    pagamento: dados.pagamento,
    trocoPara,
    observacao: textoComLimite(dados.observacao, 500, 'A observação'),
  })

  emitirParaLoja(lojaId, 'pedido:novo', { pedido: pedidoPublico(pedido) })

  return pedido
}

/**
 * Remover apaga de verdade e não volta. Fica separado do arquivar de propósito:
 * é faxina de pedido cancelado, não rotina do dia.
 */
export async function removerPedido(lojaId, id) {
  const pedido = await buscarPedido(lojaId, id)

  if (pedido.status !== STATUS_PEDIDO.CANCELADO) {
    throw new ApiError(
      400,
      'Só dá para remover pedido cancelado. Para os outros, use arquivar.',
    )
  }

  await pedido.deleteOne()

  emitirParaLoja(lojaId, 'pedido:removido', { id: String(pedido._id) })
  // A tela do cliente fica aberta esperando: se o pedido foi apagado, ela
  // precisa saber, senão mostra um pedido que não existe mais.
  emitirParaPedido(pedido._id, 'pedido:removido', { id: String(pedido._id) })
}

export async function resumoPedidos(lojaId) {
  const emAndamento = [
    STATUS_PEDIDO.ACEITO,
    STATUS_PEDIDO.PREPARANDO,
    STATUS_PEDIDO.PRONTO,
    STATUS_PEDIDO.SAIU_ENTREGA,
  ]

  const desde = inicioDoDia()

  const [novos, andamento, entreguesHoje, faturamento] = await Promise.all([
    Pedido.countDocuments({ lojaId, status: STATUS_PEDIDO.NOVO }),
    Pedido.countDocuments({ lojaId, status: { $in: emAndamento } }),
    Pedido.countDocuments({
      lojaId,
      status: STATUS_PEDIDO.ENTREGUE,
      criadoEm: { $gte: desde },
    }),
    Pedido.aggregate([
      {
        $match: {
          lojaId,
          status: STATUS_PEDIDO.ENTREGUE,
          criadoEm: { $gte: desde },
        },
      },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
  ])

  return {
    novos,
    emAndamento: andamento,
    entreguesHoje,
    // Soma em centavos, como todo valor do sistema.
    faturamentoHoje: faturamento[0]?.total || 0,
  }
}

// ---------- Estatísticas (gráfico de vendas do painel) ----------

// O servidor roda em UTC na Vercel: agrupar por dia sem fuso jogaria a venda
// da noite para o dia seguinte.
const FUSO = 'America/Sao_Paulo'
const PERIODOS = [7, 30]

function diasDoPeriodo(quantidade) {
  const dias = []
  const agora = Date.now()

  for (let atras = quantidade - 1; atras >= 0; atras -= 1) {
    const dia = new Date(agora - atras * 24 * 60 * 60 * 1000)

    dias.push({
      // AAAA-MM-DD no fuso da loja: é a chave que casa com a agregação.
      data: dia.toLocaleDateString('sv-SE', { timeZone: FUSO }),
      rotulo: dia.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        timeZone: FUSO,
      }),
      diaSemana: dia
        .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: FUSO })
        .replace('.', ''),
    })
  }

  return dias
}

/**
 * Vendas por dia, para o gráfico do painel.
 *
 * Uma única agregação por período: o banco agrupa, o front só desenha. O
 * índice { lojaId, status, criadoEm } cobre o filtro.
 */
export async function estatisticasPedidos(lojaId, periodo) {
  const quantidade = Number(periodo) || 7

  if (!PERIODOS.includes(quantidade)) {
    throw new ApiError(400, 'Período inválido. Use 7 ou 30 dias.')
  }

  const dias = diasDoPeriodo(quantidade)
  // Brasil não tem mais horário de verão: deslocamento fixo.
  const inicio = new Date(`${dias[0].data}T00:00:00-03:00`)

  const linhas = await Pedido.aggregate([
    {
      $match: {
        // Aggregate não converte string em ObjectId: converter na mão.
        lojaId: new mongoose.Types.ObjectId(String(lojaId)),
        status: STATUS_PEDIDO.ENTREGUE,
        criadoEm: { $gte: inicio },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$criadoEm', timezone: FUSO } },
        pedidos: { $sum: 1 },
        faturamento: { $sum: '$total' },
      },
    },
  ])

  const porDia = new Map(linhas.map((linha) => [linha._id, linha]))

  // Dia sem venda precisa aparecer no gráfico como zero, não sumir.
  const serie = dias.map((dia) => ({
    ...dia,
    pedidos: porDia.get(dia.data)?.pedidos || 0,
    faturamento: porDia.get(dia.data)?.faturamento || 0,
  }))

  return {
    dias: quantidade,
    serie,
    totalPedidos: serie.reduce((soma, dia) => soma + dia.pedidos, 0),
    totalFaturamento: serie.reduce((soma, dia) => soma + dia.faturamento, 0),
  }
}

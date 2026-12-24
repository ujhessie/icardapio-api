import {
  FORMAS_PAGAMENTO,
  MODOS_BALCAO,
  SITUACOES_LOJA,
  STATUS_EM_ABERTO,
  STATUS_PEDIDO,
  TIPOS_DO_CLIENTE,
  TIPOS_PEDIDO,
} from '../../config/constantes.js'
import mongoose from 'mongoose'
import { ApiError } from '../../lib/ApiError.js'
import { statusDaLoja } from '../../lib/horario.js'
import { pedidoPublico } from '../../lib/pedidoPublico.js'
import { precoEfetivo } from '../../lib/preco.js'
import { enviarParaLoja } from '../../lib/push.js'
import { emitirParaLoja } from '../../lib/socket.js'
import { Bairro } from '../../models/Bairro.js'
import { Categoria } from '../../models/Categoria.js'
import { Loja } from '../../models/Loja.js'
import { Pedido } from '../../models/Pedido.js'
import { Produto } from '../../models/Produto.js'

function texto(valor) {
  return valor === undefined || valor === null ? '' : String(valor).trim()
}

// Teto do pedido público. O carrinho real tem poucos itens; acima disso é
// script ou engano. Também evita documento gigante no banco.
const MAXIMO_ITENS = 30
const MAXIMO_UNIDADES = 200

// Mesmo telefone não pode manter a fila cheia de pedidos em aberto. Trocar de
// IP não resolve para quem abusa: o telefone continua o mesmo.
const MAXIMO_PEDIDOS_ABERTOS = 3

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

async function buscarLojaPorSlug(slug) {
  const loja = await Loja.findOne({ slug: texto(slug).toLowerCase() })

  if (!loja) {
    throw new ApiError(404, 'Loja não encontrada')
  }

  return loja
}

// Cardápio e pedidos só existem para loja ativa (aprovada pelo superadmin).
async function buscarLojaAtiva(slug) {
  const loja = await buscarLojaPorSlug(slug)

  if (loja.situacao !== SITUACOES_LOJA.ATIVA) {
    throw new ApiError(404, 'Loja não encontrada')
  }

  return loja
}

/*
 * O balcão está liberado?
 *
 * - `cliente`: sempre. O cliente pede e retira.
 * - `link`: só com o código do endereço exclusivo que o lojista mandou.
 * - `off`: nunca.
 *
 * O código é comparado sem diferenciar maiúscula de minúscula — ele é copiado
 * de um link e colado à mão no WhatsApp.
 */
function balcaoLiberado(loja, codigo) {
  const modo = loja.fluxoPedidos?.modoBalcao || MODOS_BALCAO.CLIENTE

  if (modo === MODOS_BALCAO.CLIENTE) return true
  if (modo !== MODOS_BALCAO.LINK) return false

  const esperado = texto(loja.fluxoPedidos?.codigoBalcao).toUpperCase()
  const enviado = texto(codigo).toUpperCase()

  return Boolean(esperado) && esperado === enviado
}

// Quais formas de pagamento a loja aceita hoje. Loja antiga (campo vazio ou
// ausente) aceita todas — é o comportamento que já valia antes do ajuste.
function formasPagamentoDaLoja(loja) {
  const salvas = Array.isArray(loja.formasPagamento)
    ? loja.formasPagamento.filter((forma) => FORMAS_PAGAMENTO.includes(forma))
    : []

  return salvas.length > 0 ? salvas : [...FORMAS_PAGAMENTO]
}

export async function montarCardapio(slug, codigoBalcao) {
  const loja = await buscarLojaAtiva(slug)

  const [categorias, produtos, bairros] = await Promise.all([
    Categoria.find({ lojaId: loja._id, ativa: true }).sort({ ordem: 1, nome: 1 }),
    // Destaque primeiro; dentro de cada grupo vale a ordem manual do painel.
    Produto.find({ lojaId: loja._id, disponivel: true }).sort({
      destaque: -1,
      ordem: 1,
      nome: 1,
    }),
    Bairro.find({ lojaId: loja._id, ativo: true }).sort({ nome: 1 }),
  ])

  // O front recalcula esse status sozinho enquanto a página está aberta; aqui
  // vai o valor do instante em que a página abriu.
  const status = statusDaLoja(loja)

  return {
    loja: {
      _id: loja._id,
      nome: loja.nome,
      slug: loja.slug,
      telefone: loja.telefone,
      logo: loja.logo,
      capa: loja.capa,
      // Carrossel do topo, já resolvido: loja antiga (só `capa`) entrega uma
      // arte na lista, e o cardápio não precisa saber de duas épocas.
      capas: loja.capas?.length > 0 ? loja.capas : loja.capa ? [loja.capa] : [],
      // Recado da loja para o topo do cardápio. Vazio = sem faixa.
      aviso: loja.aviso || '',
      corPrimaria: loja.corPrimaria,
      // `aberta` é o interruptor do dono; `abertoAgora` já considera a grade.
      aberta: loja.aberta,
      abertoAgora: status.aberto,
      statusTexto: status.texto,
      horarios: loja.horarios,
      datasEspeciais: loja.datasEspeciais,
      endereco: loja.endereco,
      // Rodapé: redes que a loja cadastrou e se ela quer mostrar a grade de
      // horários (o endereço e o telefone sempre vão).
      redesSociais: loja.redesSociais,
      mostrarHorarios: loja.mostrarHorarios !== false,
      // A tela de acompanhamento desenha os mesmos passos que o painel: se a
      // loja esconde uma etapa, o cliente não vê essa etapa.
      fluxoPedidos: loja.fluxoPedidos,
      // O checkout só oferece estas formas de pagamento.
      formasPagamento: formasPagamentoDaLoja(loja),
    },
    // Categoria sem produto disponível não aparece no cardápio.
    categorias: categorias
      .map((categoria) => ({
        _id: categoria._id,
        nome: categoria.nome,
        descricao: categoria.descricao || '',
        capa: categoria.capa || '',
        produtos: produtos
          .filter((produto) => String(produto.categoriaId) === String(categoria._id))
          .map((produto) => {
            // Promoção só vale quando é de fato menor que o preço normal.
            const promocional =
              Number.isInteger(produto.precoPromocional) &&
              produto.precoPromocional < produto.preco
                ? produto.precoPromocional
                : null

            return {
              _id: produto._id,
              nome: produto.nome,
              descricao: produto.descricao,
              preco: produto.preco,
              precoPromocional: promocional,
              destaque: produto.destaque === true,
              imagem: produto.imagem,
            }
          }),
      }))
      .filter((categoria) => categoria.produtos.length > 0),
    bairros: bairros.map((bairro) => ({
      _id: bairro._id,
      nome: bairro.nome,
      taxaEntrega: bairro.taxaEntrega,
      tempoEstimado: bairro.tempoEstimado,
    })),
    // O checkout esconde "Retirar na loja" quando falso.
    balcaoLiberado: balcaoLiberado(loja, codigoBalcao),
  }
}

export async function criarPedido(slug, dados = {}) {
  const loja = await buscarLojaAtiva(slug)
  const status = statusDaLoja(loja)

  if (!status.aberto) {
    throw new ApiError(
      400,
      `A loja não está aceitando pedidos agora. ${status.texto}`,
    )
  }

  if (!TIPOS_DO_CLIENTE.includes(dados.tipo)) {
    throw new ApiError(400, 'Tipo de pedido inválido')
  }

  // Balcão é o único tipo que a loja pode fechar sem fechar a loja inteira.
  if (dados.tipo === TIPOS_PEDIDO.BALCAO && !balcaoLiberado(loja, dados.codigoBalcao)) {
    const modo = loja.fluxoPedidos?.modoBalcao || MODOS_BALCAO.CLIENTE

    throw new ApiError(
      400,
      modo === MODOS_BALCAO.LINK
        ? 'Este link de retirada não vale mais. Peça o link atualizado para a loja.'
        : 'Esta loja não está aceitando pedidos para retirar no balcão agora.',
    )
  }

  if (!FORMAS_PAGAMENTO.includes(dados.pagamento)) {
    throw new ApiError(400, 'Forma de pagamento inválida')
  }

  // A loja pode ter desligado esta forma depois que o cliente abriu o cardápio.
  if (!formasPagamentoDaLoja(loja).includes(dados.pagamento)) {
    throw new ApiError(400, 'Esta forma de pagamento não está disponível no cardápio')
  }

  if (!Array.isArray(dados.itens) || dados.itens.length === 0) {
    throw new ApiError(400, 'O carrinho está vazio')
  }

  if (dados.itens.length > MAXIMO_ITENS) {
    throw new ApiError(400, `O pedido pode ter no máximo ${MAXIMO_ITENS} itens`)
  }

  const cliente = {
    nome: exigirTexto(dados.cliente?.nome, 'Informe seu nome', 100),
    telefone: exigirTexto(dados.cliente?.telefone, 'Informe seu telefone', 20),
  }

  const telefoneDigitos = cliente.telefone.replace(/\D/g, '')

  if (telefoneDigitos.length < 10 || telefoneDigitos.length > 11) {
    throw new ApiError(400, 'Informe um telefone válido com DDD')
  }

  // Limite de negócio: mesmo que o IP mude, o telefone não pode manter vários
  // pedidos em aberto na mesma loja. Pedido entregue/cancelado não conta.
  const pedidosAbertos = await Pedido.countDocuments({
    lojaId: loja._id,
    status: { $in: STATUS_EM_ABERTO },
    'cliente.telefoneDigitos': telefoneDigitos,
  })

  if (pedidosAbertos >= MAXIMO_PEDIDOS_ABERTOS) {
    throw new ApiError(
      429,
      `Este telefone já tem ${MAXIMO_PEDIDOS_ABERTOS} pedidos em andamento nesta loja. Aguarde um deles terminar para pedir de novo.`,
    )
  }

  const itens = []
  let subtotal = 0
  let unidades = 0

  for (const item of dados.itens) {
    const quantidade = Number(item?.quantidade)

    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 99) {
      throw new ApiError(400, 'Quantidade inválida')
    }

    unidades += quantidade

    if (unidades > MAXIMO_UNIDADES) {
      throw new ApiError(400, `O pedido pode ter no máximo ${MAXIMO_UNIDADES} unidades`)
    }

    const produto = await Produto.findOne({
      _id: item.produtoId,
      lojaId: loja._id,
      disponivel: true,
    })

    if (!produto) {
      throw new ApiError(400, 'Um dos produtos não está mais disponível. Atualize o cardápio.')
    }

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

  if (dados.tipo === TIPOS_PEDIDO.DELIVERY) {
    const bairro = await Bairro.findOne({
      _id: dados.bairroId,
      lojaId: loja._id,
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

  const total = subtotal + taxaEntrega
  const trocoPara = dados.pagamento === 'dinheiro' ? Number(dados.trocoPara || 0) : 0
  if (!Number.isInteger(trocoPara) || trocoPara < 0) {
    throw new ApiError(400, 'Valor de troco inválido')
  }

  if (trocoPara > 0 && trocoPara < total) {
    throw new ApiError(400, 'O valor para troco é menor que o total do pedido')
  }

  // Lojas antigas podem não ter o contador; garante pelo menos 1 antes do $inc.
  if (!loja.proximoNumero) {
    await Loja.updateOne(
      {
        _id: loja._id,
        $or: [{ proximoNumero: { $exists: false } }, { proximoNumero: { $lt: 1 } }],
      },
      { $set: { proximoNumero: 1 } },
    )
  }

  // $inc atômico: dois pedidos no mesmo segundo recebem números diferentes.
  const lojaAntes = await Loja.findOneAndUpdate(
    { _id: loja._id },
    { $inc: { proximoNumero: 1 } },
    { new: false },
  )

  // Auto-aceite ligado: o pedido já nasce "aceito" e o marco é gravado agora,
  // senão o contador da etapa começaria a contar do zero errado.
  const autoAceite = loja.fluxoPedidos?.autoAceite === true
  const agora = new Date()

  const pedido = await Pedido.create({
    lojaId: loja._id,
    numero: lojaAntes.proximoNumero,
    cliente: { ...cliente, telefoneDigitos },
    tipo: dados.tipo,
    endereco,
    bairroId,
    bairroNome,
    taxaEntrega,
    itens,
    subtotal,
    total,
    status: autoAceite ? STATUS_PEDIDO.ACEITO : STATUS_PEDIDO.NOVO,
    aceitoAutomaticamente: autoAceite,
    marcos: autoAceite ? { aceitoEm: agora } : {},
    pagamento: dados.pagamento,
    trocoPara,
    observacao: textoComLimite(dados.observacao, 500, 'A observação'),
  })

  // Avisa o painel da loja na hora: sem isso o lojista só veria o pedido
  // recarregando a página.
  emitirParaLoja(loja._id, 'pedido:novo', { pedido: pedidoPublico(pedido) })

  /*
   * Notificação no aparelho. É o que avisa quando o painel está fechado ou o
   * celular bloqueado — o socket e o sino só alcançam a aba aberta.
   *
   * Esperado de propósito: na Vercel a função pode ser encerrada assim que a
   * resposta sai, e um envio solto morreria pela metade. Falha aqui não pode
   * derrubar o pedido.
   */
  try {
    await enviarParaLoja(loja._id, {
      titulo: `Novo pedido #${pedido.numero}`,
      // Preços são guardados em centavos: 2600 é R$ 26,00.
      corpo: `${cliente.nome} · R$ ${(total / 100).toFixed(2).replace('.', ',')}`,
      url: '/admin/pedidos',
    })
  } catch (erro) {
    console.error('Aviso de pedido novo falhou:', erro.message)
  }

  return pedidoPublico(pedido)
}

export async function buscarPedidoPublico(slug, id) {
  // O acompanhamento funciona mesmo se a loja fechar ou for suspensa depois do pedido.
  const loja = await buscarLojaPorSlug(slug)
  const pedido = await Pedido.findOne({ _id: id, lojaId: loja._id })

  if (!pedido) {
    throw new ApiError(404, 'Pedido não encontrado')
  }

  return pedidoPublico(pedido)
}

const LIMITE_MEUS_PEDIDOS = 50

/**
 * Histórico do cliente sem login: o front guarda os ids no localStorage e manda
 * de volta. O id do pedido é o segredo (igual ao link de acompanhamento), então
 * só devolvemos id válido e pedido da própria loja — nunca de outra.
 */
export async function listarPedidosPublicos(slug, ids) {
  const loja = await buscarLojaPorSlug(slug)

  const lista = String(ids || '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => mongoose.isValidObjectId(item))
    .slice(0, LIMITE_MEUS_PEDIDOS)

  if (lista.length === 0) return []

  const pedidos = await Pedido.find({ _id: { $in: lista }, lojaId: loja._id })
  const porId = new Map(pedidos.map((pedido) => [String(pedido._id), pedido]))

  // Na ordem em que o front pediu: o mais recente primeiro.
  return lista
    .map((id) => porId.get(id))
    .filter(Boolean)
    .map(pedidoPublico)
}

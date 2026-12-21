import mongoose from 'mongoose'
import { ApiError } from '../../lib/ApiError.js'
import { Categoria } from '../../models/Categoria.js'
import { Produto } from '../../models/Produto.js'

const LIMITE_NOME = 80
const LIMITE_DESCRICAO_CATEGORIA = 160
const LIMITE_DESCRICAO_PRODUTO = 300
const LIMITE_IMAGEM = 500

function validarNome(valor, entidade) {
  if (!valor || !String(valor).trim()) {
    throw new ApiError(400, `Informe o nome da ${entidade}`)
  }

  const nome = String(valor).trim()

  if (nome.length > LIMITE_NOME) {
    throw new ApiError(400, `O nome da ${entidade} deve ter no máximo ${LIMITE_NOME} caracteres.`)
  }

  return nome
}

function validarDescricao(valor, maximo, campo) {
  const texto = valor === undefined || valor === null ? '' : String(valor).trim()

  if (texto.length > maximo) {
    throw new ApiError(400, `${campo} deve ter no máximo ${maximo} caracteres.`)
  }

  return texto
}

function validarImagem(valor) {
  const url = valor === undefined || valor === null ? '' : String(valor).trim()

  if (url.length > LIMITE_IMAGEM) {
    throw new ApiError(400, 'O endereço da imagem é longo demais.')
  }

  return url
}

function validarCentavos(valor, campo) {
  const numero = Number(valor)

  if (!Number.isInteger(numero) || numero < 0) {
    throw new ApiError(400, `${campo} inválido. Envie o valor em centavos.`)
  }

  return numero
}

// `null` / `''` limpam a promoção. Quando há valor, precisa ser um preço
// menor que o normal — promoção igual ou maior confunde o cliente.
function validarPromocional(valor, preco) {
  if (valor === null || valor === undefined || valor === '') return null

  const promocional = validarCentavos(valor, 'Preço promocional')

  if (promocional >= preco) {
    throw new ApiError(400, 'O preço promocional precisa ser menor que o preço normal.')
  }

  return promocional
}

async function buscarCategoriaDaLoja(lojaId, categoriaId) {
  if (!categoriaId || !mongoose.isValidObjectId(categoriaId)) {
    throw new ApiError(404, 'Categoria não encontrada nesta loja')
  }

  const categoria = await Categoria.findOne({ _id: categoriaId, lojaId })

  if (!categoria) {
    throw new ApiError(404, 'Categoria não encontrada nesta loja')
  }

  return categoria
}

function validarIds(valor, entidade) {
  if (!Array.isArray(valor) || valor.length === 0) {
    throw new ApiError(400, `Envie a lista de ${entidade} na ordem nova.`)
  }

  const ids = valor.map((id) => String(id))

  if (!ids.every((id) => mongoose.isValidObjectId(id)) || new Set(ids).size !== ids.length) {
    throw new ApiError(400, `A lista de ${entidade} enviada é inválida.`)
  }

  return ids
}

function mesmaLista(ids, documentos) {
  if (ids.length !== documentos.length) return false

  const cadastrados = new Set(documentos.map((documento) => String(documento._id)))

  return ids.every((id) => cadastrados.has(id))
}

// Grava a ordem nova (1..n) numa ida só ao banco. O filtro inclui `lojaId`
// para nunca alcançar documento de outra loja.
async function gravarOrdem(Modelo, lojaId, ids) {
  await Modelo.bulkWrite(
    ids.map((id, indice) => ({
      updateOne: {
        filter: { _id: id, lojaId },
        update: { $set: { ordem: indice + 1 } },
      },
    })),
  )
}

/* ---------------- Categorias ---------------- */

export async function listarCategorias(lojaId) {
  return Categoria.find({ lojaId }).sort({ ordem: 1, nome: 1 })
}

export async function criarCategoria(lojaId, dados = {}) {
  const nome = validarNome(dados.nome, 'categoria')
  const descricao = validarDescricao(
    dados.descricao,
    LIMITE_DESCRICAO_CATEGORIA,
    'A descrição da categoria',
  )
  const capa = validarImagem(dados.capa)
  const ultima = await Categoria.findOne({ lojaId }).sort({ ordem: -1 })
  const ordem = Number.isFinite(Number(dados.ordem)) ? Number(dados.ordem) : (ultima?.ordem ?? 0) + 1

  return Categoria.create({ lojaId, nome, descricao, capa, ordem })
}

export async function atualizarCategoria(lojaId, id, dados = {}) {
  const categoria = await Categoria.findOne({ _id: id, lojaId })

  if (!categoria) {
    throw new ApiError(404, 'Categoria não encontrada')
  }

  if (dados.nome !== undefined) categoria.nome = validarNome(dados.nome, 'categoria')

  if (dados.descricao !== undefined) {
    categoria.descricao = validarDescricao(
      dados.descricao,
      LIMITE_DESCRICAO_CATEGORIA,
      'A descrição da categoria',
    )
  }

  if (dados.capa !== undefined) categoria.capa = validarImagem(dados.capa)
  if (dados.ordem !== undefined) categoria.ordem = Number(dados.ordem) || 0
  if (dados.ativa !== undefined) categoria.ativa = Boolean(dados.ativa)

  await categoria.save()
  return categoria
}

export async function removerCategoria(lojaId, id) {
  const categoria = await Categoria.findOne({ _id: id, lojaId })

  if (!categoria) {
    throw new ApiError(404, 'Categoria não encontrada')
  }

  const produtos = await Produto.countDocuments({ lojaId, categoriaId: id })

  if (produtos > 0) {
    throw new ApiError(
      400,
      `Essa categoria tem ${produtos} produto(s). Mova ou apague antes de remover.`,
    )
  }

  await categoria.deleteOne()
}

export async function reordenarCategorias(lojaId, dados = {}) {
  const ids = validarIds(dados.ids, 'categorias')
  const existentes = await Categoria.find({ lojaId }).select('_id')

  if (!mesmaLista(ids, existentes)) {
    throw new ApiError(
      400,
      'A lista de categorias está desatualizada. Recarregue a página e tente de novo.',
    )
  }

  await gravarOrdem(Categoria, lojaId, ids)
  return listarCategorias(lojaId)
}

/* ---------------- Produtos ---------------- */

export async function listarProdutos(lojaId, { categoriaId } = {}) {
  const consulta = { lojaId }

  if (categoriaId) {
    consulta.categoriaId = categoriaId
  }

  return Produto.find(consulta).sort({ ordem: 1, nome: 1 })
}

export async function criarProduto(lojaId, dados = {}) {
  const nome = validarNome(dados.nome, 'produto')
  const descricao = validarDescricao(
    dados.descricao,
    LIMITE_DESCRICAO_PRODUTO,
    'A descrição do produto',
  )
  const preco = validarCentavos(dados.preco, 'Preço')
  const precoPromocional = validarPromocional(dados.precoPromocional, preco)
  const imagem = validarImagem(dados.imagem)

  await buscarCategoriaDaLoja(lojaId, dados.categoriaId)

  const ultimo = await Produto.findOne({ lojaId, categoriaId: dados.categoriaId }).sort({
    ordem: -1,
  })

  return Produto.create({
    lojaId,
    categoriaId: dados.categoriaId,
    nome,
    descricao,
    preco,
    precoPromocional,
    imagem,
    disponivel: dados.disponivel === undefined ? true : Boolean(dados.disponivel),
    destaque: dados.destaque === undefined ? false : Boolean(dados.destaque),
    ordem: (ultimo?.ordem ?? 0) + 1,
  })
}

export async function atualizarProduto(lojaId, id, dados = {}) {
  const produto = await Produto.findOne({ _id: id, lojaId })

  if (!produto) {
    throw new ApiError(404, 'Produto não encontrado')
  }

  // Preço e promocional são validados juntos: mudar só o preço para baixo
  // também precisa conferir se a promoção antiga continua menor que ele.
  const preco = dados.preco !== undefined ? validarCentavos(dados.preco, 'Preço') : produto.preco
  let precoPromocional = produto.precoPromocional ?? null

  if (dados.precoPromocional !== undefined) {
    precoPromocional = validarPromocional(dados.precoPromocional, preco)
  } else if (precoPromocional !== null) {
    validarPromocional(precoPromocional, preco)
  }

  if (dados.nome !== undefined) produto.nome = validarNome(dados.nome, 'produto')

  if (dados.descricao !== undefined) {
    produto.descricao = validarDescricao(
      dados.descricao,
      LIMITE_DESCRICAO_PRODUTO,
      'A descrição do produto',
    )
  }

  if (dados.categoriaId !== undefined) {
    await buscarCategoriaDaLoja(lojaId, dados.categoriaId)
    produto.categoriaId = dados.categoriaId
  }

  if (dados.imagem !== undefined) produto.imagem = validarImagem(dados.imagem)
  if (dados.disponivel !== undefined) produto.disponivel = Boolean(dados.disponivel)
  if (dados.destaque !== undefined) produto.destaque = Boolean(dados.destaque)
  if (dados.ordem !== undefined) produto.ordem = Number(dados.ordem) || 0

  produto.preco = preco
  produto.precoPromocional = precoPromocional

  await produto.save()
  return produto
}

export async function removerProduto(lojaId, id) {
  const produto = await Produto.findOne({ _id: id, lojaId })

  if (!produto) {
    throw new ApiError(404, 'Produto não encontrado')
  }

  await produto.deleteOne()
}

export async function reordenarProdutos(lojaId, dados = {}) {
  const categoria = await buscarCategoriaDaLoja(lojaId, dados.categoriaId)
  const ids = validarIds(dados.ids, 'produtos')
  const existentes = await Produto.find({ lojaId, categoriaId: categoria._id }).select('_id')

  if (!mesmaLista(ids, existentes)) {
    throw new ApiError(
      400,
      'A lista de produtos está desatualizada. Recarregue a página e tente de novo.',
    )
  }

  await gravarOrdem(Produto, lojaId, ids)
  return listarProdutos(lojaId, { categoriaId: categoria._id })
}

import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import { limitarRequisicoes } from '../../middlewares/limitarRequisicoes.js'
import { cardapio, criar, detalharPedido, meusPedidos } from './publico.controller.js'

export const rotasPublico = Router()

// O pedido é o alvo principal de abuso: é público, grava no banco e avisa a
// loja. 8 a cada 10 minutos cobre o cliente que pede de novo (e o que errou o
// endereço), mas não deixa um script encher o painel.
const limitarPedido = limitarRequisicoes({
  nome: 'pedido-publico',
  pontos: 8,
  duracao: 10 * 60,
  bloquear: 10 * 60,
  prefixo: 'Muitos pedidos em pouco tempo.',
})

// Sem login: o slug identifica a loja.
rotasPublico.get('/:slug', asyncHandler(cardapio))
rotasPublico.get('/:slug/pedidos', asyncHandler(meusPedidos))
rotasPublico.post('/:slug/pedidos', limitarPedido, asyncHandler(criar))
rotasPublico.get('/:slug/pedidos/:id', asyncHandler(detalharPedido))

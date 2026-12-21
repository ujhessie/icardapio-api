import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import { autenticar } from '../../middlewares/autenticar.js'
import { exigirLoja } from '../../middlewares/exigirLoja.js'
import {
  atualizarCategoriaController,
  atualizarProdutoController,
  criarCategoriaController,
  criarProdutoController,
  listarCategoriasController,
  listarProdutosController,
  removerCategoriaController,
  removerProdutoController,
  reordenarCategoriasController,
  reordenarProdutosController,
} from './cardapio.controller.js'

export const rotasCardapio = Router()

rotasCardapio.use(autenticar, exigirLoja)

// `/ordem` vem antes de `/:id` para "ordem" nunca ser lido como um id.
rotasCardapio.get('/categorias', asyncHandler(listarCategoriasController))
rotasCardapio.post('/categorias', asyncHandler(criarCategoriaController))
rotasCardapio.patch('/categorias/ordem', asyncHandler(reordenarCategoriasController))
rotasCardapio.patch('/categorias/:id', asyncHandler(atualizarCategoriaController))
rotasCardapio.delete('/categorias/:id', asyncHandler(removerCategoriaController))

rotasCardapio.get('/produtos', asyncHandler(listarProdutosController))
rotasCardapio.post('/produtos', asyncHandler(criarProdutoController))
rotasCardapio.patch('/produtos/ordem', asyncHandler(reordenarProdutosController))
rotasCardapio.patch('/produtos/:id', asyncHandler(atualizarProdutoController))
rotasCardapio.delete('/produtos/:id', asyncHandler(removerProdutoController))

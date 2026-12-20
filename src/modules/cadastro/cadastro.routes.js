import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import { limitarRequisicoes } from '../../middlewares/limitarRequisicoes.js'
import { criar } from './cadastro.controller.js'

export const rotasCadastro = Router()

// Cadastro público cria loja e usuário: 3 por hora por IP já segura a criação
// em massa sem atrapalhar quem está realmente abrindo a loja.
const limitarCadastro = limitarRequisicoes({
  nome: 'cadastro',
  pontos: 3,
  duracao: 60 * 60,
  bloquear: 60 * 60,
  prefixo: 'Muitos cadastros em pouco tempo.',
})

// Público: qualquer pessoa pode pedir a criação de uma loja.
rotasCadastro.post('/', limitarCadastro, asyncHandler(criar))

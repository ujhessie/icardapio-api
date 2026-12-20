import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import { limitarRequisicoes } from '../../middlewares/limitarRequisicoes.js'
import { autenticar } from '../../middlewares/autenticar.js'
import { entrar, eu } from './auth.controller.js'

export const rotasAuth = Router()

/*
 * Login: 10 tentativas por IP + e-mail a cada 15 minutos. A chave inclui o
 * e-mail para que uma pessoa errando a senha não bloqueie os colegas da mesma
 * rede, mas um script não consiga testar senhas em série.
 */
const limitarLogin = limitarRequisicoes({
  nome: 'login',
  pontos: 10,
  duracao: 15 * 60,
  bloquear: 15 * 60,
  prefixo: 'Muitas tentativas de login.',
  chave: (req) => `${req.ip}:${String(req.body?.email || '').toLowerCase().trim()}`,
})

rotasAuth.post('/login', limitarLogin, asyncHandler(entrar))
rotasAuth.get('/eu', autenticar, eu)

import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import { autenticar } from '../../middlewares/autenticar.js'
import { exigirLoja } from '../../middlewares/exigirLoja.js'
import { assinar, chave, desassinar, testar } from './push.controller.js'

export const rotasPush = Router()

rotasPush.use(autenticar, exigirLoja)

rotasPush.get('/chave', asyncHandler(chave))
rotasPush.post('/inscricao', asyncHandler(assinar))
rotasPush.delete('/inscricao', asyncHandler(desassinar))
rotasPush.post('/teste', asyncHandler(testar))

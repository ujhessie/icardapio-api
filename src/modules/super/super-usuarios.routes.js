import { Router } from 'express'
import { asyncHandler } from '../../lib/asyncHandler.js'
import {
  atualizarUsuario,
  deslogarTodos,
  deslogarUsuario,
  listarUsuarios,
} from './super-usuarios.controller.js'

// Montado dentro de /api/super: herda autenticar + exigirSuperadmin.
export const rotasSuperUsuarios = Router()

rotasSuperUsuarios.get('/', asyncHandler(listarUsuarios))
rotasSuperUsuarios.post('/deslogar-todos', asyncHandler(deslogarTodos))
rotasSuperUsuarios.patch('/:id', asyncHandler(atualizarUsuario))
rotasSuperUsuarios.post('/:id/deslogar', asyncHandler(deslogarUsuario))

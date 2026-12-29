import {
  atualizarUsuario as atualizarUsuarioServico,
  deslogarTodosUsuarios,
  deslogarUsuario as deslogarUsuarioServico,
  listarUsuarios as listarUsuariosServico,
} from './super-usuarios.service.js'

export async function listarUsuarios(req, res) {
  res.json({ usuarios: await listarUsuariosServico() })
}

export async function atualizarUsuario(req, res) {
  const usuario = await atualizarUsuarioServico(req.params.id, req.body || {})
  res.json({ usuario })
}

export async function deslogarUsuario(req, res) {
  await deslogarUsuarioServico(req.params.id)
  res.json({ ok: true })
}

export async function deslogarTodos(req, res) {
  res.json(await deslogarTodosUsuarios(req.usuario._id))
}

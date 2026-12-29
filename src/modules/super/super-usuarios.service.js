import { SENHA_MAX, SENHA_MIN } from '../../config/constantes.js'
import { ApiError } from '../../lib/ApiError.js'
import { criptografarSenha } from '../../lib/senha.js'
import { Loja } from '../../models/Loja.js'
import { Usuario } from '../../models/Usuario.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizarEmail(valor) {
  const email = String(valor).trim().toLowerCase()

  if (!email) {
    throw new ApiError(400, 'Informe o e-mail')
  }

  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw new ApiError(400, 'E-mail inválido')
  }

  return email
}

// Formato do usuário no painel do superadmin: nunca inclui senhaHash.
function paraSuperadmin(usuario, loja) {
  return {
    ...usuario.publico(),
    loja: loja ? { id: loja._id.toString(), nome: loja.nome, slug: loja.slug } : null,
  }
}

export async function listarUsuarios() {
  const [usuarios, lojas] = await Promise.all([
    Usuario.find().sort({ criadoEm: 1 }),
    Loja.find().select('nome slug'),
  ])

  const lojasPorId = new Map(lojas.map((loja) => [loja._id.toString(), loja]))

  return usuarios.map((usuario) =>
    paraSuperadmin(usuario, usuario.lojaId ? lojasPorId.get(usuario.lojaId.toString()) : null),
  )
}

export async function atualizarUsuario(id, dados = {}) {
  const { email, senha } = dados || {}

  // +senhaHash: o campo é select:false, mas o save valida o documento inteiro.
  const usuario = await Usuario.findById(id).select('+senhaHash')

  if (!usuario) {
    throw new ApiError(404, 'Usuário não encontrado')
  }

  const temEmail = email !== undefined && email !== null
  const temSenha = senha !== undefined && senha !== null && String(senha) !== ''

  if (!temEmail && !temSenha) {
    throw new ApiError(400, 'Informe o e-mail ou a nova senha')
  }

  if (temEmail) {
    const emailNormalizado = normalizarEmail(email)

    if (emailNormalizado !== usuario.email) {
      const emUso = await Usuario.exists({
        email: emailNormalizado,
        _id: { $ne: usuario._id },
      })

      if (emUso) {
        throw new ApiError(409, 'Já existe um usuário com esse e-mail')
      }

      usuario.email = emailNormalizado
    }
  }

  if (temSenha) {
    const texto = String(senha)

    if (texto.length < SENHA_MIN) {
      throw new ApiError(400, `A senha precisa ter pelo menos ${SENHA_MIN} caracteres`)
    }

    if (texto.length > SENHA_MAX) {
      throw new ApiError(400, `A senha pode ter até ${SENHA_MAX} caracteres`)
    }

    usuario.senhaHash = await criptografarSenha(texto)
  }

  await usuario.save()

  const loja = usuario.lojaId
    ? await Loja.findById(usuario.lojaId).select('nome slug')
    : null

  return paraSuperadmin(usuario, loja)
}

export async function deslogarUsuario(id) {
  const usuario = await Usuario.findByIdAndUpdate(id, { $inc: { versaoSessao: 1 } })

  if (!usuario) {
    throw new ApiError(404, 'Usuário não encontrado')
  }
}

export async function deslogarTodosUsuarios(usuarioAtualId) {
  const resultado = await Usuario.updateMany(
    { _id: { $ne: usuarioAtualId } },
    { $inc: { versaoSessao: 1 } },
  )

  return { deslogados: resultado.modifiedCount }
}

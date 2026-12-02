import mongoose from 'mongoose'

/*
 * Chave/valor para o que precisa existir uma vez por instalação.
 *
 * Hoje guarda as chaves VAPID do push: geradas na primeira vez, ficam aqui em
 * vez de exigir cadastro manual de variável em cada ambiente. Quem preferir
 * variável de ambiente continua podendo usar (ver config/env.js).
 */
const configuracaoSchema = new mongoose.Schema(
  {
    chave: { type: String, required: true, unique: true },
    valor: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
)

export const Configuracao = mongoose.model('Configuracao', configuracaoSchema)

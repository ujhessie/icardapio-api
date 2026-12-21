import mongoose from 'mongoose'

const categoriaSchema = new mongoose.Schema(
  {
    lojaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loja',
      required: true,
    },
    nome: {
      type: String,
      required: [true, 'O nome da categoria é obrigatório'],
      trim: true,
    },
    // Texto curto de apoio e imagem de capa (32px no painel, topo da seção no
    // cardápio público). Os dois são opcionais.
    descricao: { type: String, default: '', trim: true },
    capa: { type: String, default: '' },
    ordem: { type: Number, default: 0 },
    ativa: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'criadoEm', updatedAt: 'atualizadoEm' } },
)

categoriaSchema.index({ lojaId: 1, ordem: 1 })

export const Categoria = mongoose.model('Categoria', categoriaSchema)

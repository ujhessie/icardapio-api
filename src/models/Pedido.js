import mongoose from 'mongoose'
import { FORMAS_PAGAMENTO, STATUS_PEDIDO, TIPOS_PEDIDO } from '../config/constantes.js'

const itemSchema = new mongoose.Schema(
  {
    produtoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Produto',
      required: true,
    },
    // Cópia do produto no momento da compra: mudar o preço depois não altera o pedido.
    nome: { type: String, required: true, trim: true, maxlength: 120 },
    precoUnitario: { type: Number, required: true, min: 0 },
    quantidade: { type: Number, required: true, min: 1, max: 99 },
    observacao: { type: String, default: '', trim: true, maxlength: 200 },
  },
  { _id: false },
)

const pedidoSchema = new mongoose.Schema(
  {
    lojaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loja',
      required: true,
    },
    numero: { type: Number, required: true, min: 1 },
    cliente: {
      nome: {
        type: String,
        required: [true, 'Informe seu nome'],
        trim: true,
        maxlength: 100,
      },
      // Opcional: pedido lançado no balcão nem sempre tem telefone. O pedido
      // público continua exigindo (a validação dele fica no service).
      telefone: { type: String, default: '', trim: true, maxlength: 20 },
      // Só dígitos, para o limite de pedidos em aberto achar o mesmo telefone
      // mesmo que o cliente digite "(11) 99999-9999" ou "11999999999".
      telefoneDigitos: { type: String, default: '', trim: true, maxlength: 11 },
    },
    tipo: {
      type: String,
      enum: Object.values(TIPOS_PEDIDO),
      required: true,
    },
    // Só faz sentido em pedido de mesa (lançado pelo painel).
    mesa: { type: Number, min: 1, default: null },
    endereco: {
      rua: { type: String, default: '', maxlength: 150 },
      numero: { type: String, default: '', maxlength: 20 },
      complemento: { type: String, default: '', maxlength: 100 },
      referencia: { type: String, default: '', maxlength: 100 },
    },
    bairroId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bairro',
      default: null,
    },
    bairroNome: { type: String, default: '', trim: true, maxlength: 100 },
    taxaEntrega: { type: Number, default: 0, min: 0 },
    itens: {
      type: [itemSchema],
      validate: [
        {
          validator: (itens) => itens.length > 0,
          message: 'O pedido precisa de pelo menos um item',
        },
        {
          validator: (itens) => itens.length <= 30,
          message: 'O pedido pode ter no máximo 30 itens',
        },
      ],
    },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: Object.values(STATUS_PEDIDO),
      default: STATUS_PEDIDO.NOVO,
    },
    // Pedido entrou já como "aceito" porque a loja ligou o auto-aceite. Fica
    // gravado para o painel poder avisar "Pedido aceito automaticamente."
    aceitoAutomaticamente: { type: Boolean, default: false },
    pagamento: {
      type: String,
      enum: FORMAS_PAGAMENTO,
      required: true,
    },
    // Só faz sentido no dinheiro. Guardado em centavos.
    trocoPara: { type: Number, default: 0, min: 0 },
    observacao: { type: String, default: '', trim: true, maxlength: 500 },
    // Arquivar é etiqueta, não exclusão: o pedido sai do quadro mas continua
    // valendo para relatórios, faturamento e histórico.
    arquivado: { type: Boolean, default: false },
    // Quando o pedido entrou em cada etapa. O contador da tela usa esses
    // horários: "pronto às 20:15 + 10 min" continua valendo mesmo depois que o
    // pedido sai para entrega. Pedido antigo não tem — aí cai no atualizadoEm.
    marcos: {
      aceitoEm: { type: Date },
      preparandoEm: { type: Date },
      prontoEm: { type: Date },
      saiuEm: { type: Date },
      entregueEm: { type: Date },
    },
  },
  { timestamps: { createdAt: 'criadoEm', updatedAt: 'atualizadoEm' } },
)

pedidoSchema.index({ lojaId: 1, numero: 1 }, { unique: true })
pedidoSchema.index({ lojaId: 1, status: 1, criadoEm: -1 })
pedidoSchema.index({ lojaId: 1, 'cliente.telefoneDigitos': 1, status: 1 })
pedidoSchema.index({ lojaId: 1, arquivado: 1, criadoEm: -1 })
// Histórico: a lista é sempre da loja, do mais recente para o mais antigo.
pedidoSchema.index({ lojaId: 1, criadoEm: -1 })

export const Pedido = mongoose.model('Pedido', pedidoSchema)

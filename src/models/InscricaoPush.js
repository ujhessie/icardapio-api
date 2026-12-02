import mongoose from 'mongoose'

/*
 * Um aparelho inscrito para receber aviso de pedido novo.
 *
 * O endpoint é o endereço que o serviço de push do navegador criou para aquele
 * aparelho. Ele muda quando a pessoa reinstala o navegador ou limpa os dados,
 * por isso é ele que identifica a inscrição: reinscrever atualiza o registro em
 * vez de criar um segundo.
 */
const inscricaoSchema = new mongoose.Schema(
  {
    lojaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loja',
      required: true,
      index: true,
    },
    endpoint: { type: String, required: true, unique: true },
    chaves: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    // Só para o lojista reconhecer o aparelho, se um dia precisar ver a lista.
    navegador: { type: String, default: '', trim: true },
  },
  { timestamps: true },
)

export const InscricaoPush = mongoose.model('InscricaoPush', inscricaoSchema)

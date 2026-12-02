import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push'
import { env } from '../config/env.js'
import { ApiError } from './ApiError.js'
import { Configuracao } from '../models/Configuracao.js'
import { InscricaoPush } from '../models/InscricaoPush.js'

const CHAVE_VAPID = 'push:vapid'

let pronto = null

/*
 * Chaves VAPID identificam a nossa API para o serviço de push do navegador
 * (FCM no Chrome, serviço da Mozilla etc.). Sem elas o navegador recusa a
 * inscrição.
 *
 * Ordem de preferência: variável de ambiente; senão gera uma vez e guarda no
 * banco. O banco evita ter que cadastrar variável nova na hospedagem só para o
 * recurso começar a funcionar.
 */
async function obterChaves() {
  if (env.vapidPublica && env.vapidPrivada) {
    return { publica: env.vapidPublica, privada: env.vapidPrivada }
  }

  const salvo = await Configuracao.findOne({ chave: CHAVE_VAPID })

  if (salvo) return normalizar(salvo.valor)

  const novas = normalizar(generateVAPIDKeys())

  try {
    const criado = await Configuracao.create({ chave: CHAVE_VAPID, valor: novas })

    return normalizar(criado.valor)
  } catch {
    // Duas instâncias gerando ao mesmo tempo: vale a que ficou gravada.
    const existente = await Configuracao.findOne({ chave: CHAVE_VAPID })

    if (existente) return normalizar(existente.valor)

    throw new Error('Não foi possível preparar as chaves de notificação')
  }
}

/*
 * O web-push devolve { publicKey, privateKey }. Guardar sempre no mesmo formato
 * evita um par gravado com nomes diferentes do que o código lê.
 */
function normalizar(chaves = {}) {
  return {
    publica: chaves.publica || chaves.publicKey,
    privada: chaves.privada || chaves.privateKey,
  }
}

function preparar() {
  if (!pronto) {
    pronto = obterChaves()
      .then((chaves) => {
        setVapidDetails(env.pushContato, chaves.publica, chaves.privada)

        return chaves
      })
      .catch((erro) => {
        // Deixa tentar de novo na próxima chamada em vez de travar para sempre.
        pronto = null
        throw erro
      })
  }

  return pronto
}

export async function chavePublica() {
  const chaves = await preparar()

  return chaves.publica
}

export async function inscrever(lojaId, dados = {}) {
  const endpoint = String(dados.endpoint || '').trim()
  const p256dh = String(dados.chaves?.p256dh || '').trim()
  const auth = String(dados.chaves?.auth || '').trim()

  if (!endpoint || !p256dh || !auth) {
    throw new ApiError(400, 'Inscrição de notificação inválida')
  }

  await InscricaoPush.findOneAndUpdate(
    { endpoint },
    {
      lojaId,
      endpoint,
      chaves: { p256dh, auth },
      navegador: String(dados.navegador || '').slice(0, 120),
    },
    { upsert: true, new: true },
  )

  return { ok: true }
}

export async function removerInscricao(lojaId, endpoint) {
  if (!endpoint) throw new ApiError(400, 'Informe a inscrição a remover')

  await InscricaoPush.deleteOne({ lojaId, endpoint: String(endpoint) })
}

/*
 * Manda o aviso para todos os aparelhos da loja.
 *
 * Uma inscrição quebrada não pode impedir as outras: cada envio tem o seu
 * try. Quando o serviço de push responde 404/410, a inscrição morreu (navegador
 * reinstalado, dados limpos) e é apagada — senão a lista só cresce.
 */
export async function enviarParaLoja(lojaId, aviso) {
  let inscricoes = []

  try {
    await preparar()
    inscricoes = await InscricaoPush.find({ lojaId })
  } catch (erro) {
    console.error('Push indisponível:', erro.message)

    return { enviadas: 0, removidas: 0 }
  }

  if (!inscricoes.length) return { enviadas: 0, removidas: 0 }

  const corpo = JSON.stringify(aviso)
  let enviadas = 0
  let removidas = 0

  await Promise.all(
    inscricoes.map(async (inscricao) => {
      try {
        await sendNotification(
          { endpoint: inscricao.endpoint, keys: inscricao.chaves },
          corpo,
          { TTL: 1800, urgency: 'high' },
        )

        enviadas += 1
      } catch (erro) {
        if (erro.statusCode === 404 || erro.statusCode === 410) {
          await InscricaoPush.deleteOne({ _id: inscricao._id })
          removidas += 1
        } else {
          console.error('Falha ao enviar push:', erro.statusCode || erro.message)
        }
      }
    }),
  )

  return { enviadas, removidas }
}

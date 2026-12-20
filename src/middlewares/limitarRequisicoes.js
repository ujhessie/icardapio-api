import mongoose from 'mongoose'
import { RateLimiterMongo } from 'rate-limiter-flexible'

/*
 * Limite de requisições compartilhado.
 *
 * Na Vercel a API roda como função serverless: cada acesso pode cair numa
 * instância diferente. Um contador em memória não valeria nada, então o
 * contador fica no MongoDB (mesma conexão do sistema), numa coleção pequena
 * que o próprio Mongo limpa pelo índice TTL.
 *
 * `points` é quantas requisições cabem em `duracao` segundos. Passou disso,
 * a resposta é 429 e o cliente só volta depois de `bloquear` segundos.
 */

const COLECAO = 'limites_requisicao'

const limitadores = new Map()

// Se o Mongo cair e reconectar, a conexão nativa (Db) é outra. Os limitadores
// guardam a coleção da conexão antiga; nesse caso eles são recriados.
let dbAtual = null

function criarLimitador({ nome, pontos, duracao, bloquear }) {
  const db = mongoose.connection.db

  if (db !== dbAtual) {
    limitadores.clear()
    dbAtual = db
  }

  if (limitadores.has(nome)) return limitadores.get(nome)

  const limitador = new RateLimiterMongo({
    // A conexão nativa (Db) já aponta para o banco do sistema; assim não é
    // preciso criar outro banco no Atlas só para os contadores.
    storeClient: db,
    tableName: COLECAO,
    keyPrefix: nome,
    points: pontos,
    duration: duracao,
    blockDuration: bloquear || 0,
  })

  limitadores.set(nome, limitador)
  return limitador
}

function ipDaRequisicao(req) {
  return req.ip || req.socket?.remoteAddress || 'desconhecido'
}

function esperaEmTexto(segundos) {
  const minutos = Math.max(1, Math.ceil(segundos / 60))

  return minutos === 1 ? '1 minuto' : `${minutos} minutos`
}

/**
 * Middleware de limite por IP (ou por uma chave própria).
 *
 * `chave` recebe a requisição e devolve o que identifica quem está chamando.
 * Sem ela, vale o IP. Ex.: login usa IP + e-mail para não punir a loja inteira
 * por causa de uma senha errada de outra pessoa na mesma rede.
 */
export function limitarRequisicoes({
  nome,
  pontos,
  duracao,
  bloquear = 0,
  prefixo = 'Muitas tentativas.',
  chave,
}) {
  return async function limitar(req, res, next) {
    // Banco fora do ar: o pedido em si vai falhar de qualquer jeito; não é o
    // limite que deve derrubar a requisição.
    if (mongoose.connection.readyState !== 1) return next()

    try {
      const limitador = criarLimitador({ nome, pontos, duracao, bloquear })
      const identificacao = chave ? chave(req) : ipDaRequisicao(req)
      const resultado = await limitador.consume(identificacao, 1)

      res.set('X-RateLimit-Remaining', String(resultado.remainingPoints))

      return next()
    } catch (rejeicao) {
      // Erro de infraestrutura (Mongo) não é bloqueio: segue a requisição.
      if (rejeicao instanceof Error) {
        console.error(`Limite de requisições falhou (${nome}):`, rejeicao.message)
        return next()
      }

      const segundos = Math.max(1, Math.ceil(rejeicao.msBeforeNext / 1000))

      res.set('Retry-After', String(segundos))
      return res.status(429).json({
        erro: `${prefixo} Aguarde ${esperaEmTexto(segundos)} e tente de novo.`,
        esperarSegundos: segundos,
      })
    }
  }
}

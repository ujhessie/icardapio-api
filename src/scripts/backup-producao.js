// Backup diário do banco de produção para arquivos EJSON neste PC.
// Usa o login do Atlas que já está no .env local (que aponta para desenvolvimento)
// e só troca o nome do banco: a conexão com produção é apenas de leitura.
// Roda pelo Agendador de Tarefas do Windows (tarefa icardapio-backup-prod) ou
// manualmente com: npm run backup:prod
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
// Caminho explícito: o Agendador pode iniciar o processo em outra pasta.
dotenv.config({ path: path.join(RAIZ, '.env') })

const { EJSON } = mongoose.mongo.BSON

const BANCO_LOCAL = 'sistema-delivery-dev'
const BANCO_PRODUCAO = 'sistema-delivery-prod'
const PASTA_BACKUPS =
  process.env.BACKUP_PASTA || path.join(os.homedir(), 'backups', 'icardapio', 'producao')
const DIAS_GUARDADOS = 30

function trocarBanco(uri, de, para) {
  const m = uri.match(/^(mongodb(?:\+srv)?:\/\/[^/]+\/)([^?]+)(\?.*)?$/)
  if (!m) throw new Error('MONGODB_URI com formato inesperado')
  const atual = decodeURIComponent(m[2])
  if (atual !== de) {
    throw new Error(
      `O .env local aponta para "${atual}", não para "${de}". ` +
        'O backup de produção usa as mesmas credenciais, mudando só o nome do banco.'
    )
  }
  return m[1] + para + (m[3] || '')
}

// Evita que uma mensagem de erro do driver vaze usuário/senha no log.
function limpar(texto) {
  return String(texto).replace(/mongodb(\+srv)?:\/\/[^@\s/]+@/g, 'mongodb$1://***@')
}

function dataLocal(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function registrarLog(linha) {
  fs.mkdirSync(PASTA_BACKUPS, { recursive: true })
  fs.appendFileSync(path.join(PASTA_BACKUPS, 'backup.log'), linha + '\n')
}

async function listarColecoes(db) {
  const cols = await db.listCollections().toArray()
  return cols
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort()
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI não encontrado no .env local')
  const uriProducao = trocarBanco(process.env.MONGODB_URI, BANCO_LOCAL, BANCO_PRODUCAO)

  const dia = dataLocal()
  const destino = path.join(PASTA_BACKUPS, dia)
  const temporaria = path.join(PASTA_BACKUPS, `${dia}.tmp-${process.pid}`)

  fs.mkdirSync(PASTA_BACKUPS, { recursive: true })
  fs.rmSync(temporaria, { recursive: true, force: true })
  fs.mkdirSync(temporaria, { recursive: true })

  let conn
  try {
    conn = await mongoose
      .createConnection(uriProducao, { serverSelectionTimeoutMS: 15000 })
      .asPromise()
    const db = conn.db
    const colecoes = {}
    let total = 0

    for (const nome of await listarColecoes(db)) {
      const docs = await db.collection(nome).find({}).toArray()
      const arquivo = path.join(temporaria, `${nome}.json`)
      fs.writeFileSync(arquivo, EJSON.stringify(docs, undefined, 0, { relaxed: false }))
      // Relê o que foi gravado: o backup só vale se o arquivo abrir com a mesma contagem.
      const gravados = EJSON.parse(fs.readFileSync(arquivo, 'utf8'))
      if (!Array.isArray(gravados) || gravados.length !== docs.length) {
        throw new Error(`Falha ao gravar a coleção ${nome}: esperados ${docs.length} registros`)
      }
      colecoes[nome] = docs.length
      total += docs.length
    }

    const manifesto = {
      banco: BANCO_PRODUCAO,
      quando: new Date().toISOString(),
      colecoes,
      totalDocumentos: total,
    }
    fs.writeFileSync(path.join(temporaria, 'manifesto.json'), JSON.stringify(manifesto, null, 2))

    // Só troca o backup do dia depois que o novo está completo; se falhar antes,
    // o backup anterior (e os dias anteriores) continuam intactos.
    fs.rmSync(destino, { recursive: true, force: true })
    fs.renameSync(temporaria, destino)

    // Limpeza só depois do backup novo gravado com sucesso.
    const limite = new Date()
    limite.setDate(limite.getDate() - (DIAS_GUARDADOS - 1))
    const corte = dataLocal(limite)
    const removidas = []
    const falhasLimpeza = []
    for (const nome of fs.readdirSync(PASTA_BACKUPS)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nome) || nome >= corte) continue
      try {
        fs.rmSync(path.join(PASTA_BACKUPS, nome), { recursive: true, force: true })
        removidas.push(nome)
      } catch (erro) {
        falhasLimpeza.push(`${nome} (${erro.message})`)
      }
    }

    const resumo = Object.entries(colecoes)
      .map(([n, q]) => `${n}=${q}`)
      .join(' ')
    let linha = `[${new Date().toISOString()}] OK ${destino} (${total} registros; ${resumo})`
    if (removidas.length) linha += ` | removidos: ${removidas.join(', ')}`
    if (falhasLimpeza.length) linha += ` | falha ao remover: ${falhasLimpeza.join(', ')}`
    registrarLog(linha)
    console.log(linha)
  } catch (erro) {
    fs.rmSync(temporaria, { recursive: true, force: true })
    throw erro
  } finally {
    if (conn) await conn.close()
  }
}

main().catch((erro) => {
  const msg = limpar(erro.message || erro)
  try {
    registrarLog(`[${new Date().toISOString()}] ERRO ${msg}`)
  } catch {
    // Se nem o log puder ser escrito, o console ainda mostra o erro.
  }
  console.error('Backup falhou:', msg)
  process.exitCode = 1
})

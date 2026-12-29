import { randomBytes } from 'node:crypto'
import { ApiError } from '../../lib/ApiError.js'
import { normalizarDatasEspeciais, normalizarHorarios } from '../../lib/horario.js'
import { criptografarSenha } from '../../lib/senha.js'
import { gerarSlug } from '../../lib/slug.js'
import {
  FLUXO_PADRAO,
  FORMAS_PAGAMENTO,
  LIMITE_CAPAS,
  LIMITE_REDES,
  MODOS_BALCAO,
  ORDEM_STATUS,
  PAPEIS,
  SENHA_MAX,
  SENHA_MIN,
  SITUACOES_LOJA,
  TEMPO_MAX,
  TEMPO_MIN,
  TEMPOS_PADRAO,
  TIPOS_REDE,
} from '../../config/constantes.js'
import { Loja } from '../../models/Loja.js'
import { Usuario } from '../../models/Usuario.js'

// Campos que o usuário pode alterar. `slug` fica de fora de propósito: é a URL pública.
// `situacao` também: só o superadmin mexe, por uma rota própria.
const CAMPOS_EDITAVEIS = [
  'nome',
  'telefone',
  'logo',
  'capa',
  'capas',
  'aviso',
  'corPrimaria',
  'aberta',
  'endereco',
  'horarios',
  'datasEspeciais',
  'redesSociais',
  'mostrarHorarios',
  'tempos',
  'fluxoPedidos',
  'formasPagamento',
]

/*
 * Tempos de atendimento: aceita alteração parcial (só "pronto", por exemplo) e
 * nunca deixa gravar lixo. Minuto é inteiro de 1 a 240 — meio minuto não dá
 * para digitar e 0 travaria o pedido em atraso na hora.
 */
function normalizarTempos(dados, atuais) {
  const base = { ...TEMPOS_PADRAO, ...(atuais || {}) }
  const resultado = { ...base }

  if (!dados || typeof dados !== 'object') {
    throw new ApiError(400, 'Tempos inválidos')
  }

  for (const chave of Object.keys(TEMPOS_PADRAO)) {
    if (dados[chave] === undefined) continue

    const valor = Number(dados[chave])

    if (!Number.isInteger(valor) || valor < TEMPO_MIN || valor > TEMPO_MAX) {
      throw new ApiError(
        400,
        `O tempo de "${chave}" precisa ser um número inteiro de ${TEMPO_MIN} a ${TEMPO_MAX} minutos`,
      )
    }

    resultado[chave] = valor
  }

  return resultado
}

/*
 * Fluxo de pedidos: aceita alteração parcial (só `autoAceite`, por exemplo).
 *
 * `etapas` é o que a loja quer ver — painel e tela do cliente. A ordem é sempre
 * a do atendimento, não a que veio no corpo: assim ninguém manda um fluxo
 * invertido e a tela não desenha "Entregue" antes de "Novo".
 */
function normalizarFluxo(dados, atuais) {
  const base = { ...FLUXO_PADRAO, ...(atuais || {}) }
  const resultado = { ...base }

  if (!dados || typeof dados !== 'object') {
    throw new ApiError(400, 'Fluxo de pedidos inválido')
  }

  if (dados.etapas !== undefined) {
    if (!Array.isArray(dados.etapas) || dados.etapas.length === 0) {
      throw new ApiError(400, 'Escolha pelo menos uma etapa para o fluxo')
    }

    const invalida = dados.etapas.find((etapa) => !ORDEM_STATUS.includes(etapa))

    if (invalida) {
      throw new ApiError(400, `Etapa inválida: "${invalida}"`)
    }

    // Filtra duplicadas e reordena pelo caminho do atendimento.
    resultado.etapas = ORDEM_STATUS.filter((etapa) => dados.etapas.includes(etapa))
  }

  if (dados.autoAceite !== undefined) {
    resultado.autoAceite = Boolean(dados.autoAceite)
  }

  if (dados.modoBalcao !== undefined) {
    if (!Object.values(MODOS_BALCAO).includes(dados.modoBalcao)) {
      throw new ApiError(400, 'Modo de balcão inválido. Use cliente, link ou off.')
    }

    resultado.modoBalcao = dados.modoBalcao

    // No modo link o primeiro código é gerado aqui; depois ele é reaproveitado,
    // para o lojista não precisar reenviar um endereço novo ao cliente.
    if (
      dados.modoBalcao === MODOS_BALCAO.LINK &&
      !String(resultado.codigoBalcao || '').trim()
    ) {
      resultado.codigoBalcao = gerarCodigoBalcao()
    }
  }

  // "Gerar novo link": troca o código na hora e derruba o endereço antigo.
  // A flag vale para este salvamento só — ela não é guardada na loja e não
  // chega ao banco. Fora do modo link o código fica guardado para quando a
  // loja ligar o link de novo, então girar aqui não atrapalha ninguém.
  if (dados.renovarCodigoBalcao) {
    resultado.codigoBalcao = gerarCodigoBalcao()
  }

  return resultado
}

/*
 * Formas de pagamento aceitas no cardápio.
 *
 * Guarda só as ligadas, na ordem do sistema. Pelo menos uma fica de pé: loja
 * sem nenhuma forma deixaria o cliente montar o carrinho e travar no checkout.
 * Valor desconhecido é erro de quem chamou — não some em silêncio.
 */
function normalizarFormasPagamento(lista) {
  if (!Array.isArray(lista)) {
    throw new ApiError(400, 'Lista de formas de pagamento inválida')
  }

  const invalida = lista.find((forma) => !FORMAS_PAGAMENTO.includes(forma))

  if (invalida) {
    throw new ApiError(400, `Forma de pagamento inválida: "${invalida}"`)
  }

  const formas = FORMAS_PAGAMENTO.filter((forma) => lista.includes(forma))

  if (formas.length === 0) {
    throw new ApiError(400, 'Deixe pelo menos uma forma de pagamento ligada')
  }

  return formas
}

/*
 * Código do link exclusivo do balcão.
 *
 * Alfabeto sem letras e números que se confundem lendo (0/O, 1/I): esse código
 * vai ser copiado, colado no WhatsApp e às vezes digitado à mão.
 */
const ALFABETO_DO_BALCAO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function gerarCodigoBalcao() {
  const bytes = randomBytes(6)
  let codigo = ''

  for (const byte of bytes) codigo += ALFABETO_DO_BALCAO[byte % ALFABETO_DO_BALCAO.length]

  return codigo
}

/*
 * Links de rede social.
 *
 * Quem digita "instagram.com/loja" não está errado — só faltou o protocolo.
 * Aqui ele é completado. O que não for endereço de verdade é recusado com o
 * valor na mensagem, para o lojista saber qual linha corrigir.
 */
function prepararUrlRede(valor) {
  const limpo = String(valor || '').trim()

  if (!limpo) return ''

  const comProtocolo = /^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`

  try {
    const url = new URL(comProtocolo)

    // "https://instagram" passa no URL, mas não leva a lugar nenhum.
    if (!url.hostname.includes('.')) throw new Error('sem domínio')

    return url.toString()
  } catch {
    throw new ApiError(
      400,
      `Link inválido: "${limpo}". Use o endereço completo, como instagram.com/sualoja.`,
    )
  }
}

function normalizarRedes(lista) {
  if (!Array.isArray(lista)) {
    throw new ApiError(400, 'Lista de redes inválida')
  }

  const redes = []

  for (const item of lista) {
    if (!item || typeof item !== 'object') continue

    const url = prepararUrlRede(item.url)

    // Linha vazia é o campo recém-adicionado que ainda não foi preenchido:
    // ignora em vez de gravar um link quebrado no rodapé.
    if (!url) continue

    redes.push({
      tipo: TIPOS_REDE.includes(item.tipo) ? item.tipo : 'outro',
      url,
    })
  }

  if (redes.length > LIMITE_REDES) {
    throw new ApiError(400, `Cadastre no máximo ${LIMITE_REDES} redes sociais`)
  }

  return redes
}

/*
 * Artes do carrossel do topo.
 *
 * URL repetida é o lojista subindo a mesma imagem duas vezes: some na hora em
 * vez de aparecer dois slides iguais. Passar do teto é erro de quem chamou, e
 * não aviso silencioso — some banner sem explicação é pior que o erro.
 */
function normalizarCapas(lista) {
  if (!Array.isArray(lista)) {
    throw new ApiError(400, 'Lista de banners inválida')
  }

  const capas = []

  for (const item of lista) {
    const url = String(item ?? '').trim()

    if (!url || capas.includes(url)) continue

    capas.push(url)
  }

  if (capas.length > LIMITE_CAPAS) {
    throw new ApiError(400, `O carrossel aceita no máximo ${LIMITE_CAPAS} banners`)
  }

  return capas
}

/*
 * Booleano vindo de formulário.
 *
 * Checkbox novo manda true/false de verdade, mas campo antigo pode mandar
 * "false" ou 0 em texto — e Boolean("false") é true, que esconderia o horário
 * ao contrário do que o lojista pediu.
 */
function normalizarBooleano(valor) {
  return !(valor === false || valor === 'false' || valor === 0 || valor === '0')
}

// URLs que o sistema já usa (ou pode usar) e não podem virar nome de loja.
const SLUGS_RESERVADOS = ['admin', 'api', 'auth', 'login', 'painel', 'publico', 'sistema', 'lojas']

function validarSlug(valor) {
  const slug = gerarSlug(valor)

  if (slug.length < 3) {
    throw new ApiError(400, 'A URL precisa ter pelo menos 3 caracteres')
  }

  if (slug.length > 40) {
    throw new ApiError(400, 'A URL pode ter no máximo 40 caracteres')
  }

  if (SLUGS_RESERVADOS.includes(slug)) {
    throw new ApiError(400, `"${slug}" é uma URL reservada pelo sistema. Escolha outra.`)
  }

  return slug
}

async function gerarSlugUnico(nome) {
  const base = gerarSlug(nome) || 'loja'
  let slug = base
  let contador = 2

  while (await Loja.exists({ slug })) {
    slug = `${base}-${contador}`
    contador += 1
  }

  return slug
}

export async function listarLojas({ situacao } = {}) {
  const consulta = {}

  if (situacao) {
    if (!Object.values(SITUACOES_LOJA).includes(situacao)) {
      throw new ApiError(400, 'Situação inválida. Use pendente, ativa ou suspensa.')
    }

    consulta.situacao = situacao
  }

  return Loja.find(consulta).sort({ criadoEm: -1 })
}

export async function buscarLoja(id) {
  const loja = await Loja.findById(id)

  if (!loja) {
    throw new ApiError(404, 'Loja não encontrada')
  }

  return loja
}

export async function criarLoja({
  nome,
  slug,
  telefone,
  dono,
  situacao = SITUACOES_LOJA.ATIVA,
}) {
  if (!nome || !String(nome).trim()) {
    throw new ApiError(400, 'Informe o nome da loja')
  }

  if (!dono?.nome || !dono?.email || !dono?.senha) {
    throw new ApiError(400, 'Informe nome, e-mail e senha do dono')
  }

  if (String(dono.senha).length < SENHA_MIN) {
    throw new ApiError(400, `A senha do dono precisa ter pelo menos ${SENHA_MIN} caracteres`)
  }

  if (String(dono.senha).length > SENHA_MAX) {
    throw new ApiError(400, `A senha do dono pode ter até ${SENHA_MAX} caracteres`)
  }

  const email = String(dono.email).toLowerCase().trim()

  if (await Usuario.exists({ email })) {
    throw new ApiError(409, 'Já existe um usuário com esse e-mail')
  }

  // URL escolhida à mão ou gerada a partir do nome.
  let slugFinal

  if (slug && String(slug).trim()) {
    slugFinal = validarSlug(slug)

    if (await Loja.exists({ slug: slugFinal })) {
      throw new ApiError(409, `A URL /${slugFinal} já está em uso. Escolha outra.`)
    }
  } else {
    slugFinal = await gerarSlugUnico(nome)
  }

  const loja = await Loja.create({
    nome: String(nome).trim(),
    slug: slugFinal,
    telefone: telefone ? String(telefone).trim() : '',
    situacao,
  })

  // Se o usuário dono falhar, a loja órfã é removida.
  try {
    const usuario = await Usuario.create({
      nome: String(dono.nome).trim(),
      email,
      senhaHash: await criptografarSenha(dono.senha),
      papel: PAPEIS.DONO,
      lojaId: loja._id,
    })

    return { loja, dono: usuario.publico() }
  } catch (erro) {
    await Loja.findByIdAndDelete(loja._id)
    throw erro
  }
}

function aplicarCampos(loja, dados) {
  for (const campo of CAMPOS_EDITAVEIS) {
    if (dados[campo] === undefined) continue

    if (campo === 'endereco') {
      loja.endereco = { ...loja.endereco.toObject(), ...dados.endereco }
    } else if (campo === 'horarios') {
      loja.horarios = normalizarHorarios(dados.horarios)
    } else if (campo === 'tempos') {
      loja.tempos = normalizarTempos(dados.tempos, loja.tempos?.toObject())
    } else if (campo === 'fluxoPedidos') {
      loja.fluxoPedidos = normalizarFluxo(dados.fluxoPedidos, loja.fluxoPedidos?.toObject())
    } else if (campo === 'datasEspeciais') {
      loja.datasEspeciais = normalizarDatasEspeciais(dados.datasEspeciais)
    } else if (campo === 'redesSociais') {
      loja.redesSociais = normalizarRedes(dados.redesSociais)
    } else if (campo === 'aviso') {
      // Recorte no serviço, e não só no schema: o cardápio precisa do texto
      // curto, e um aviso de 2 KB estouraria a faixa.
      loja.aviso = String(dados.aviso ?? '').trim().slice(0, 160)
    } else if (campo === 'capa') {
      // Quem salva uma arte só (tela antiga, script) continua com um banner:
      // a lista acompanha em vez de guardar uma URL que ninguém mostra.
      loja.capa = String(dados.capa ?? '').trim()

      if (dados.capas === undefined) {
        loja.capas = loja.capa ? [loja.capa] : []
      }
    } else if (campo === 'capas') {
      loja.capas = normalizarCapas(dados.capas)
      // `capa` é o atalho de loja antiga: espelha a primeira arte.
      loja.capa = loja.capas[0] || ''
    } else if (campo === 'mostrarHorarios') {
      loja.mostrarHorarios = normalizarBooleano(dados.mostrarHorarios)
    } else if (campo === 'formasPagamento') {
      loja.formasPagamento = normalizarFormasPagamento(dados.formasPagamento)
    } else {
      loja[campo] = dados[campo]
    }
  }
}

export async function atualizarLoja(id, dados) {
  const loja = await buscarLoja(id)
  aplicarCampos(loja, dados)
  await loja.save()
  return loja
}

export async function atualizarSituacao(id, situacao) {
  if (!Object.values(SITUACOES_LOJA).includes(situacao)) {
    throw new ApiError(400, 'Situação inválida. Use pendente, ativa ou suspensa.')
  }

  const loja = await buscarLoja(id)
  loja.situacao = situacao
  await loja.save()
  return loja
}

export async function buscarMinhaLoja(lojaId) {
  if (!lojaId) {
    throw new ApiError(400, 'Este usuário não está vinculado a uma loja')
  }

  const loja = await Loja.findById(lojaId)

  if (!loja) {
    throw new ApiError(404, 'Loja não encontrada')
  }

  return loja
}

export async function atualizarMinhaLoja(lojaId, dados) {
  const loja = await buscarMinhaLoja(lojaId)
  aplicarCampos(loja, dados)
  await loja.save()
  return loja
}

import { chavePublica, enviarParaLoja, inscrever, removerInscricao } from '../../lib/push.js'

export async function chave(req, res) {
  res.json({ chave: await chavePublica() })
}

export async function assinar(req, res) {
  await inscrever(req.usuario.lojaId, req.body)
  res.status(201).json({ ok: true })
}

export async function desassinar(req, res) {
  await removerInscricao(req.usuario.lojaId, req.body?.endpoint || req.query.endpoint)
  res.status(204).end()
}

/*
 * Notificação de teste. Serve para o lojista ver, na hora em que ativa, que o
 * caminho inteiro funciona — em vez de descobrir só no primeiro pedido real.
 */
export async function testar(req, res) {
  const resultado = await enviarParaLoja(req.usuario.lojaId, {
    titulo: 'Alertas ativados',
    corpo: 'A partir de agora este aparelho avisa quando chegar pedido novo.',
    url: '/admin/pedidos',
  })

  res.json(resultado)
}

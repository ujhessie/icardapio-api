/*
 * Preço que o cliente paga: o promocional quando existe e é menor que o
 * normal, senão o normal. Fica num lugar só para o cardápio público, o pedido
 * público e o pedido lançado pelo painel cobrarem exatamente igual.
 */
export function precoEfetivo(produto) {
  const preco = produto?.preco ?? 0
  const promocional = produto?.precoPromocional

  return Number.isInteger(promocional) && promocional >= 0 && promocional < preco
    ? promocional
    : preco
}

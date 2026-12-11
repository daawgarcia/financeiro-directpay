# Integracao CRM comercial ↔ Direct Pay

Os dois apps continuam separados (cada um com seu banco e seu login). O CRM conversa com o Direct Pay
pela API abaixo, autenticada com um token compartilhado.

| Lado | Variavel | Valor |
|---|---|---|
| Direct Pay | `INTEGRACAO_TOKEN` | segredo com 24+ caracteres |
| CRM | `DIRECTPAY_API_URL` | `https://directpay.estheticaligner.com.br` |
| CRM | `DIRECTPAY_API_TOKEN` | o mesmo segredo |

Todas as chamadas levam `Authorization: Bearer <token>`. Sem token configurado a API responde 503.

## Endpoints (`/api/integracao/v1`)

| Metodo | Caminho | Uso |
|---|---|---|
| POST | `/pre-vendas` | Cria pre-venda. Corpo = campos da pre-venda + `vendedor: { usuario, nome }`. 201 / 422 com `mensagem` |
| GET | `/pre-vendas?vendedor=usuario` | Pre-vendas que vieram do CRM (status, link de pagamento, NF) |
| GET | `/pre-vendas/{id}` | Uma pre-venda |
| GET | `/consulta?q=` | NF-e e boletos por CPF/CNPJ (paciente, dentista ou cliente), nome, caixa ou nº da NF |
| GET | `/documentos/venda/{id}/danfe` | PDF do DANFE (2a via) |
| GET | `/documentos/nota/{id}/danfe` | PDF do DANFE de nota avulsa |
| GET | `/documentos/nota/{id}/boletos/{parcela}` | PDF do boleto (2a via) |

Campos da pre-venda: `numeroCaixa`, `dentistaNome`, `dentistaCro`, `dentistaDocumento`, `valor` ("1.234,56" ou numero),
`formaPagamento` (CARTAO|PIX), `parcelasMax` (1-21), `pacienteNome`, `pacienteCpf`, `pacienteEmail`, `pacienteTelefone`,
`cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `codigoMunicipio`, `observacoes`.

No modo de teste do Protheus (`PROTHEUS_MODE=mock`) os PDFs sao gerados pelo proprio app com a marca "modo de teste".

## Casos de teste (modo simulacao)

`prisma/casos-teste.mjs` cria 9 vendas e 5 notas de exemplo, todas com "TESTE" no nome/caixa
(vendas do CRM ficam com o vendedor `teste.vendedor`). Rodar de novo recria; `APAGAR=1` so apaga.

    docker exec directpay-app-1 node prisma/casos-teste.mjs
    docker exec -e APAGAR=1 directpay-app-1 node prisma/casos-teste.mjs

## Pedidos do CRM 2.0 (app Windows)

- `POST /api/integracao/v1/pedidos`: o CRM 2.0 manda o pedido quando o vendedor marca **Ganho**. Vira uma nota em rascunho em **Notas fiscais**, com origem "Pedido do CRM 2.0" e o vendedor. É idempotente por `pedidoExterno` (`CRM2-<número>`): 201 quando cria, 200 quando já existia.
- `GET /api/integracao/v1/pedidos?ids=CRM2-1,CRM2-2`: o CRM 2.0 consulta a cada 2 minutos e atualiza o pedido de lá (Aguardando pagamento, Pago, Faturado, Cancelado).
- Se faltar dado (CPF/CNPJ, endereço, código IBGE, código do produto), a nota mostra o que falta e não deixa cobrar nem emitir até completar.

# Especificação: endpoints REST do Protheus para o Direct Pay

**Para:** consultoria TOTVS
**Objetivo:** o app interno Direct Pay precisa, depois que o paciente paga, cadastrar o cliente (pessoa física), gerar o pedido de venda, faturar e transmitir a NF-e no Protheus sem digitação manual.

O app chama **um endpoint principal** que faz tudo, mais dois de consulta. Para aproveitar o que já existe, seguimos **o mesmo padrão do endpoint de dentistas** (`/ea/v1/dentistas`) que vocês já entregaram para o credenciamento: mesmo REST, mesma autenticação, mesmo formato de erro e mesma regra de "incluir sem duplicar".

## Convenções

- Prefixo: `{URL_REST}/ea/v1/directpay` (configurável no app).
- Autenticação: a mesma do credenciamento. Token OAuth2 em `{URL_REST}/api/oauth2/v1/token` (`grant_type=password`) e chamadas com `Authorization: Bearer`. Pode ser o mesmo usuário de integração, com permissão também nas rotinas de pedido e faturamento.
- Erros no mesmo formato de `/ea/v1/dentistas`: `{ "mensagem": "...", "detalhes": [{ "campo": "...", "mensagem": "..." }], "reenviar": false }`.
- JSON em UTF-8. Valores com ponto decimal (`4500.00`). Datas em `AAAA-MM-DD`.
- Header opcional `tenantId` (empresa,filial), se o ambiente exigir. Hoje o app manda o valor de `PROTHEUS_TENANT_ID`.
- **Idempotência obrigatória** por `idExterno`: se o app reenviar o mesmo `idExterno` (por timeout ou nova tentativa), o Protheus não pode criar um segundo pedido nem uma segunda NF. Deve devolver o resultado do que já existe. Sugestão: gravar `idExterno` em campo customizado no pedido (ex.: `C5_XIDDP`) com índice.

## 1. POST `/directpay/v1/faturamentos`

Cria ou reaproveita o cliente, gera o pedido de venda, libera, gera o documento de saída e transmite a NF-e ao SEFAZ (TSS).

### Requisição

```json
{
  "idExterno": "cmxj0pmvq00037dm6eupc66op",
  "numeroCaixa": "CX-1001",
  "dentista": "Dra. Fulana de Tal",
  "cliente": {
    "cpf": "52998224725",
    "nome": "Maria Paciente",
    "email": "maria@email.com",
    "telefone": "11999998888",
    "cep": "01310100",
    "logradouro": "Avenida Paulista",
    "numero": "1000",
    "complemento": "Apto 12",
    "bairro": "Bela Vista",
    "cidade": "Sao Paulo",
    "uf": "SP",
    "codigoMunicipio": "50308"
  },
  "item": {
    "produto": "CODIGO_DO_PRODUTO",
    "quantidade": 1,
    "valorUnitario": 4500.00
  },
  "pagamento": {
    "forma": "PIX",
    "parcelas": 1,
    "idTransacao": "DPcmxj0pmvq00037dm6eupc66op2e5adf0a",
    "data": "2026-12-11"
  }
}
```

| Campo | Regra |
|---|---|
| `cliente.cpf` | Só dígitos, sempre pessoa física. **Reaproveitar a rotina de inclusão de cliente que já atende `/ea/v1/dentistas`** (busca por `A1_CGC`, não duplica, completa campos vazios), mudando só o que é de paciente: sem CRO, `A1_TIPO = F` (consumidor final), não contribuinte, e um segmento/classificação que separe paciente de dentista. |
| `cliente.codigoMunicipio` | Código IBGE com 5 dígitos, sem a UF (o mesmo padrão do endpoint de dentistas; o app preenche pelo CEP). |
| `item.produto` | Código definido por vocês (configurável no app). TES, natureza, condição de pagamento e série: **parâmetros do lado do Protheus** (ex.: `MV_XDPTES`, `MV_XDPNAT`, `MV_XDPCOND`, `MV_XDPSER`), para o financeiro ajustar sem mexer no app. |
| `pagamento.forma` | `PIX` ou `CARTAO` (cartão via Saúde Service, até 21x). Pode ser usado para escolher condição de pagamento ou para a mensagem da nota. |
| `numeroCaixa`, `dentista` | Gravar no pedido (campos customizados ou mensagem da nota), para rastreio. |

Fluxo sugerido no Protheus: cliente (rotina já existente do credenciamento) → pedido `MATA410` (ExecAuto) → liberação → documento de saída `MATA460A`/`MaPvlNfs` → transmissão `SPEDNFE` / TSS.

### Resposta (200)

```json
{
  "status": "AUTORIZADA",
  "cliente": "000123",
  "loja": "01",
  "pedido": "045678",
  "notaFiscal": { "numero": "000012345", "serie": "1", "chave": "3526..." },
  "mensagem": "Autorizado o uso da NF-e"
}
```

`status` deve ser um destes:

| status | Quando |
|---|---|
| `AUTORIZADA` | NF-e autorizada no SEFAZ. Preencher `notaFiscal` completo. |
| `PROCESSANDO` | Pedido e NF gerados, mas a transmissão ainda não retornou. O app consulta depois pelo endpoint 2. |
| `REJEITADA` | SEFAZ rejeitou. Em `mensagem`, o código e o motivo da rejeição. |
| `ERRO` | Falha antes da NF (cadastro, pedido, liberação). Em `mensagem`, o erro do ExecAuto em texto legível. |

Erros de validação de entrada podem vir como HTTP 400 com `{ "status": "ERRO", "mensagem": "..." }`. O app mostra a mensagem para o financeiro e permite tentar de novo depois de corrigir os dados.

## 2. GET `/directpay/v1/faturamentos/{idExterno}`

Mesma resposta do endpoint 1, com a situação atual. Usado quando o retorno foi `PROCESSANDO` ou quando o app teve timeout. Se o `idExterno` não existir: HTTP 404.

## 3. GET `/directpay/v1/faturamentos/{idExterno}/danfe`

Devolve o PDF do DANFE (`Content-Type: application/pdf`). HTTP 404 se a nota não estiver autorizada.

## Requisitos não funcionais

- Tempo de resposta do endpoint 1: até 60 s. Se a transmissão demorar mais, devolver `PROCESSANDO`.
- O app roda na mesma VPS da integração de credenciamento, que já alcança o REST. Não deve precisar de liberação nova de rede.
- Ambiente de **homologação** primeiro (NF-e em homologação no SEFAZ), com os mesmos endpoints.
- Logar cada chamada com `idExterno` para facilitar o suporte.

## O que precisamos de vocês

1. Prazo e custo para os 3 endpoints (a parte de cliente já existe, então o trabalho novo é pedido, faturamento e NF-e).
2. Confirmar que podemos usar o mesmo ambiente de homologação e o mesmo usuário do credenciamento.
3. Códigos de produto, TES, natureza, condição de pagamento e série a usar.
4. Confirmação de como o app vai alcançar o REST (internet com HTTPS ou VPN).

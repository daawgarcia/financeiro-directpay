# Especificação: endpoints REST do Protheus para o app financeiro (Direct Pay e emissor de NF)

**Para:** consultoria TOTVS
**Objetivo:** o app interno da Esthetic Aligner precisa gerar pedido, faturar, transmitir a NF-e e (quando a condição de pagamento for boleto) gerar os títulos e boletos no Protheus, sem digitação manual. O mesmo endpoint atende dois usos:

1. **Direct Pay:** venda ao paciente (pessoa física), já paga por cartão ou Pix, um item.
2. **Emissor de NF avulsa:** o financeiro emite qualquer nota pelo app, cliente PF ou PJ, vários itens, com ou sem boleto.

Para aproveitar o que já existe, seguimos **o mesmo padrão do endpoint de dentistas** (`/ea/v1/dentistas`) que vocês entregaram para o credenciamento: mesmo REST, mesma autenticação, mesmo formato de erro e mesma regra de "incluir sem duplicar".

## Convenções

- Prefixo: `{URL_REST}/ea/v1/directpay` (configurável no app; pode ter outro nome se preferirem).
- Autenticação: a mesma do credenciamento. Token OAuth2 em `{URL_REST}/api/oauth2/v1/token` (`grant_type=password`) e chamadas com `Authorization: Bearer`. Pode ser o mesmo usuário de integração, com permissão também nas rotinas de pedido, faturamento e financeiro.
- Erros no mesmo formato de `/ea/v1/dentistas`: `{ "mensagem": "...", "detalhes": [{ "campo": "...", "mensagem": "..." }], "reenviar": false }`.
- JSON em UTF-8. Valores com ponto decimal. Datas `AAAA-MM-DD`.
- **Idempotência obrigatória** por `idExterno`: reenvio do mesmo `idExterno` (timeout, nova tentativa) nunca cria segundo pedido, segunda NF ou segundo título. Devolve o que já existe. Sugestão: campo customizado no pedido (ex.: `C5_XIDEXT`) com índice.

## 1. POST `/faturamentos`

Cria ou reaproveita o cliente, gera o pedido, libera, gera o documento de saída, transmite a NF-e (TSS) e, se a condição de pagamento gerar títulos com boleto, devolve os boletos.

### Requisição

```json
{
  "idExterno": "cmxj0pmvq00037dm6eupc66op",
  "origem": "AVULSA",
  "operacao": "VENDA",
  "cliente": {
    "tipoPessoa": "J",
    "documento": "11222333000181",
    "nome": "Clinica Sorriso Ltda",
    "inscricaoEstadual": "ISENTO",
    "email": "financeiro@clinica.com.br",
    "telefone": "11999998888",
    "cep": "01310100",
    "logradouro": "Avenida Paulista",
    "numero": "900",
    "complemento": null,
    "bairro": "Bela Vista",
    "cidade": "Sao Paulo",
    "uf": "SP",
    "codigoMunicipio": "50308"
  },
  "itens": [
    { "item": 1, "produto": "ALINH01", "descricao": "Kit alinhadores", "quantidade": 2, "valorUnitario": 1500.00 },
    { "item": 2, "produto": "CONT02", "descricao": null, "quantidade": 1, "valorUnitario": 250.00 }
  ],
  "condicaoPagamento": "BOL30",
  "observacao": "Texto livre para os dados adicionais da nota",
  "referencia": null,
  "pagamento": null
}
```

No Direct Pay o corpo é o mesmo, com `origem: "DIRECTPAY"`, `operacao: "DIRECTPAY"`, `tipoPessoa: "F"`, um item, e:

```json
"referencia": { "numeroCaixa": "CX-1001", "dentista": "Dra. Fulana" },
"pagamento": { "forma": "PIX", "parcelas": 1, "idTransacao": "DPcmxj0...", "data": "2026-12-11" }
```

| Campo | Regra |
|---|---|
| `cliente` | **Reaproveitar a rotina de inclusão de cliente de `/ea/v1/dentistas`** (busca por `A1_CGC`, não duplica, completa campos vazios). Diferenças: aceita PF e PJ (`tipoPessoa`), sem CRO; PF como consumidor final não contribuinte; PJ com `inscricaoEstadual` (vazio ou `ISENTO` = não contribuinte). Segmento/classificação que separe paciente, clínica e dentista. |
| `cliente.codigoMunicipio` | Código IBGE com 5 dígitos, sem a UF (mesmo padrão do endpoint de dentistas). |
| `operacao` | Código definido por vocês. Para cada operação, **parâmetros no Protheus** definem TES, natureza, tipo de pedido e série (ex.: tabela ou `MV_` por operação). O app só envia o código. Hoje o app oferece `VENDA`, `DIRECTPAY` e `BONIFICACAO`; a lista é configurável. |
| `itens[].produto` | Código do produto (`B1_COD`). Validar existência e devolver erro em `detalhes` se não existir. |
| `condicaoPagamento` | Código da condição (`E4_CODIGO`). Vazio = condição padrão da operação. Quando a condição gerar títulos com boleto, seguir o processo atual de vocês (borderô e **CNAB** do banco). |
| `pagamento` | Só no Direct Pay: o valor já foi recebido (cartão Saúde Service ou Pix). Usar para baixar o título ou usar condição/natureza de "recebido", conforme a contabilidade preferir. |
| `referencia`, `observacao` | Gravar no pedido e na mensagem da nota, para rastreio. |

Fluxo sugerido: cliente (rotina existente) → pedido `MATA410` → liberação → documento de saída `MATA460A`/`MaPvlNfs` → transmissão `SPEDNFE`/TSS → títulos `SE1` gerados pela condição.

### Resposta (200)

```json
{
  "status": "AUTORIZADA",
  "cliente": "000123",
  "loja": "01",
  "pedido": "045678",
  "notaFiscal": { "numero": "000012345", "serie": "1", "chave": "3526..." },
  "boletos": [
    {
      "parcela": "1",
      "vencimento": "2027-01-10",
      "valor": 3250.00,
      "nossoNumero": "00000012345",
      "linhaDigitavel": "10490.00000 00000.000000 00000.000000 0 00000000000000",
      "situacao": "AGUARDANDO_REGISTRO"
    }
  ],
  "mensagem": "Autorizado o uso da NF-e"
}
```

| status | Quando |
|---|---|
| `AUTORIZADA` | NF-e autorizada no SEFAZ. |
| `PROCESSANDO` | Pedido e NF gerados, transmissão sem retorno ainda. O app consulta pelo endpoint 2. |
| `REJEITADA` | SEFAZ rejeitou. Em `mensagem`, código e motivo. |
| `ERRO` | Falha antes da NF (cliente, produto, pedido, liberação). Em `mensagem`/`detalhes`, o erro do ExecAuto legível. |

`boletos` só vem quando a condição gera títulos com boleto. `situacao`: `AGUARDANDO_REGISTRO` (ainda não foi no CNAB), `REGISTRADO` (retorno do banco processado), `PAGO`, `BAIXADO`. Se o nosso número e a linha digitável só existirem depois do borderô, devolver os títulos sem esses campos e preencher na consulta (endpoint 2).

## 2. GET `/faturamentos/{idExterno}`

Mesma resposta do endpoint 1, com a situação atual da NF e dos boletos. HTTP 404 se não existir.

## 3. GET `/faturamentos/{idExterno}/danfe`

PDF do DANFE (`application/pdf`). 404 se a nota não estiver autorizada.

## 4. GET `/faturamentos/{idExterno}/boletos/{parcela}/pdf`

PDF do boleto da parcela, no layout que vocês já usam para imprimir boletos no Protheus. 404 se a parcela não tiver boleto.

## Requisitos não funcionais

- Resposta do endpoint 1 em até 60 s; passou disso, devolver `PROCESSANDO`.
- O app roda na mesma VPS da integração de credenciamento, que já alcança o REST. Não deve precisar de liberação nova de rede.
- Homologação primeiro (NF-e em homologação no SEFAZ e banco em teste), com os mesmos endpoints.
- Logar cada chamada com `idExterno`.

## Fases sugeridas para o orçamento

Pedimos orçamento **separado por item**:

1. **Fase 1:** endpoint 1 e 2 (pedido, faturamento, NF-e, consulta), Direct Pay e NF avulsa com vários itens.
2. **Fase 2:** boletos na resposta (títulos via CNAB) e endpoint 4 (PDF do boleto).
3. **Fase 3:** endpoint 3 (PDF do DANFE).

## O que precisamos de vocês

1. Prazo e custo por fase.
2. Confirmar o uso do mesmo ambiente de homologação e do mesmo usuário do credenciamento.
3. Códigos de operação, produtos, TES, naturezas, condições de pagamento e série a usar.

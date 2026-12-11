# Direct Pay · Esthetic Aligner

App interno para o Direct Pay (cobrança direta do paciente do dentista):

1. **Comercial** cadastra a pré-venda: nº da caixa, dentista, paciente, valor e forma (cartão Saúde Service até 21x ou Pix Caixa). Os dados para NF-e (CPF e endereço) podem ser completados depois.
2. **Financeiro** gera o link de cartão ou o Pix e envia ao paciente.
3. O pagamento é confirmado (webhook, consulta ao banco ou manualmente).
4. Com um clique (ou automático), o app manda os dados ao **Protheus**, que cadastra o cliente, gera o pedido e emite a **NF-e**.

Cada venda tem histórico completo de quem fez o quê.

**Emissor de NF** (financeiro): emite qualquer nota pelo app, cliente PF ou PJ, vários itens, com condição de pagamento. Com boleto, o Protheus gera os títulos e o app mostra linha digitável e PDF de cada parcela.

## Perfis

| Perfil | Pode |
|---|---|
| Comercial | Cadastrar e completar as próprias pré-vendas |
| Financeiro | Ver tudo, cadastrar, gerar link, confirmar pagamento, faturar, cancelar |
| Admin | Tudo do financeiro + gerenciar usuários |

## Integrações e modos

Cada integração tem modo de teste, para o app funcionar desde o primeiro dia:

| Variável | Valores | Situação |
|---|---|---|
| `PIX_MODE` | `mock`, `caixa` | Padrão API Pix do Bacen. Precisa de credenciais e certificado da Caixa. |
| `SAUDE_SERVICE_MODE` | `manual`, `mock`, `api` | `manual` até a Saúde Service enviar a documentação da API. |
| `PROTHEUS_MODE` | `mock`, `api` | Endpoints a criar pela consultoria: [docs/ESPECIFICACAO_PROTHEUS.md](docs/ESPECIFICACAO_PROTHEUS.md). |

## Stack

Next.js 16 (App Router) · Prisma + PostgreSQL · login JWT em cookie httpOnly (mesma base do CRM Esthetic Aligner) · Docker Compose com Caddy (HTTPS) para VPS.

## Rodar localmente

```bash
npm install
cp .env.example .env   # ajuste DATABASE_URL para um Postgres local
npx prisma migrate dev
SEED_ADMIN_PASSWORD=algumasenha npm run prisma:seed
npm run dev
```

Testes: `npm test` · Tipos: `npm run typecheck` · Lint: `npm run lint`

## Deploy

Veja [docs/DEPLOY_VPS.md](docs/DEPLOY_VPS.md).

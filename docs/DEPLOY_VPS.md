# Instalação na VPS

Testado para Ubuntu 22.04/24.04 com 2 GB de RAM ou mais.

## 1. Preparar a VPS

```bash
curl -fsSL https://get.docker.com | sh
```

Aponte o domínio (ex.: `directpay.seudominio.com.br`) para o IP da VPS (registro A). Libere as portas 80 e 443.

## 2. Baixar e configurar

```bash
git clone https://github.com/daawgarcia/financeiro-directpay.git
cd financeiro-directpay
cp .env.example .env
nano .env
```

No `.env`, preencha pelo menos `DOMINIO`, `POSTGRES_PASSWORD` e `AUTH_SECRET` (gere com `openssl rand -hex 32`). Mantenha `PIX_MODE=mock` e `PROTHEUS_MODE=mock` até as integrações reais estarem prontas.

## 3. Subir

```bash
docker compose up -d --build
docker compose exec -e SENHA='uma-senha-forte' app node prisma/criar-admin.mjs
```

Acesse `https://SEU-DOMINIO`, entre como `admin` e crie os usuários do comercial e do financeiro em **Usuários**. O HTTPS é emitido automaticamente pelo Caddy.

## 4. Atualizar

```bash
git pull && docker compose up -d --build
```

As migrações do banco rodam sozinhas ao iniciar.

## 5. Backup do banco (recomendado, diário)

```bash
docker compose exec -T db pg_dump -U directpay directpay | gzip > backup-$(date +%F).sql.gz
```

Coloque no `crontab` e copie os arquivos para fora da VPS.

## Ligando as integrações reais

**Pix Caixa**: peça ao gerente a API Pix (cobrança imediata/QR dinâmico) e receba URL da API, URL do token, client id/secret e o certificado. Coloque `pix-cert.pem` e `pix-key.pem` na pasta `certs/`, preencha as variáveis `PIX_*`, troque `PIX_MODE=caixa` e registre o webhook no banco com a URL `https://SEU-DOMINIO/api/webhooks/pix/<PIX_WEBHOOK_TOKEN>`. Mesmo sem webhook, o botão "Consultar Pix no banco" confirma o pagamento.

**Saúde Service**: enquanto a API não chega, `SAUDE_SERVICE_MODE=manual` (o financeiro cola o link e marca como pago). Com a documentação, implementamos `criarLinkViaApi` em `src/lib/integrations/saude-service.ts` e trocamos para `api`.

**Protheus**: quando a consultoria entregar os endpoints de `docs/ESPECIFICACAO_PROTHEUS.md`, preencha `PROTHEUS_*` e troque `PROTHEUS_MODE=api`. Teste primeiro com o Protheus em homologação. Só ligue `AUTO_FATURAR=true` depois que algumas notas saírem certas pelo botão "Faturar".

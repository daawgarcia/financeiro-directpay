-- CreateEnum
CREATE TYPE "StatusNota" AS ENUM ('RASCUNHO', 'FATURANDO', 'FATURADO', 'ERRO_FATURAMENTO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "TipoPessoa" AS ENUM ('F', 'J');

-- CreateTable
CREATE TABLE "NotaAvulsa" (
    "id" TEXT NOT NULL,
    "numeroInterno" SERIAL NOT NULL,
    "operacao" TEXT NOT NULL,
    "status" "StatusNota" NOT NULL DEFAULT 'RASCUNHO',
    "tipoPessoa" "TipoPessoa" NOT NULL,
    "documento" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "inscricaoEstadual" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "cep" TEXT NOT NULL,
    "logradouro" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "complemento" TEXT,
    "bairro" TEXT NOT NULL,
    "cidade" TEXT NOT NULL,
    "uf" TEXT NOT NULL,
    "codigoMunicipio" TEXT NOT NULL,
    "condicaoPagamento" TEXT,
    "observacoes" TEXT,
    "valorTotal" DECIMAL(12,2) NOT NULL,
    "protheusCliente" TEXT,
    "protheusLoja" TEXT,
    "protheusPedido" TEXT,
    "nfNumero" TEXT,
    "nfSerie" TEXT,
    "nfChave" TEXT,
    "nfStatus" TEXT,
    "nfMensagem" TEXT,
    "faturadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "NotaAvulsa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemNota" (
    "id" TEXT NOT NULL,
    "notaId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "produto" TEXT NOT NULL,
    "descricao" TEXT,
    "quantidade" DECIMAL(12,4) NOT NULL,
    "valorUnitario" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "ItemNota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoNota" (
    "id" TEXT NOT NULL,
    "notaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "dados" JSONB,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoNota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotaAvulsa_numeroInterno_key" ON "NotaAvulsa"("numeroInterno");

-- CreateIndex
CREATE INDEX "NotaAvulsa_status_createdAt_idx" ON "NotaAvulsa"("status", "createdAt");

-- CreateIndex
CREATE INDEX "NotaAvulsa_documento_idx" ON "NotaAvulsa"("documento");

-- CreateIndex
CREATE INDEX "ItemNota_notaId_idx" ON "ItemNota"("notaId");

-- CreateIndex
CREATE INDEX "EventoNota_notaId_createdAt_idx" ON "EventoNota"("notaId", "createdAt");

-- AddForeignKey
ALTER TABLE "NotaAvulsa" ADD CONSTRAINT "NotaAvulsa_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemNota" ADD CONSTRAINT "ItemNota_notaId_fkey" FOREIGN KEY ("notaId") REFERENCES "NotaAvulsa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoNota" ADD CONSTRAINT "EventoNota_notaId_fkey" FOREIGN KEY ("notaId") REFERENCES "NotaAvulsa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoNota" ADD CONSTRAINT "EventoNota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

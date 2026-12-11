-- AlterTable
ALTER TABLE "NotaAvulsa" ADD COLUMN     "cobrancaGeradaEm" TIMESTAMP(3),
ADD COLUMN     "emitirQuando" TEXT NOT NULL DEFAULT 'PAGAMENTO',
ADD COLUMN     "formaCobranca" TEXT NOT NULL DEFAULT 'PROTHEUS',
ADD COLUMN     "linkPagamento" TEXT,
ADD COLUMN     "pagamentoExpiraEm" TIMESTAMP(3),
ADD COLUMN     "pagamentoIdExterno" TEXT,
ADD COLUMN     "pagoEm" TIMESTAMP(3),
ADD COLUMN     "parcelasMax" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "pixCopiaECola" TEXT,
ADD COLUMN     "valorPago" DECIMAL(12,2);

-- CreateIndex
CREATE UNIQUE INDEX "NotaAvulsa_pagamentoIdExterno_key" ON "NotaAvulsa"("pagamentoIdExterno");


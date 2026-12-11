-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'FINANCEIRO', 'COMERCIAL');

-- CreateEnum
CREATE TYPE "FormaPagamento" AS ENUM ('CARTAO', 'PIX');

-- CreateEnum
CREATE TYPE "StatusVenda" AS ENUM ('PRE_VENDA', 'LINK_GERADO', 'PAGO', 'FATURANDO', 'FATURADO', 'ERRO_FATURAMENTO', 'CANCELADO');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venda" (
    "id" TEXT NOT NULL,
    "numeroCaixa" TEXT NOT NULL,
    "dentistaNome" TEXT NOT NULL,
    "dentistaCro" TEXT,
    "pacienteNome" TEXT NOT NULL,
    "pacienteCpf" TEXT,
    "pacienteEmail" TEXT,
    "pacienteTelefone" TEXT,
    "cep" TEXT,
    "logradouro" TEXT,
    "numero" TEXT,
    "complemento" TEXT,
    "bairro" TEXT,
    "cidade" TEXT,
    "uf" TEXT,
    "codigoMunicipio" TEXT,
    "valor" DECIMAL(12,2) NOT NULL,
    "formaPagamento" "FormaPagamento" NOT NULL,
    "parcelasMax" INTEGER NOT NULL DEFAULT 1,
    "observacoes" TEXT,
    "status" "StatusVenda" NOT NULL DEFAULT 'PRE_VENDA',
    "linkPagamento" TEXT,
    "pagamentoIdExterno" TEXT,
    "pixCopiaECola" TEXT,
    "pagamentoExpiraEm" TIMESTAMP(3),
    "pagoEm" TIMESTAMP(3),
    "valorPago" DECIMAL(12,2),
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

    CONSTRAINT "Venda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoVenda" (
    "id" TEXT NOT NULL,
    "vendaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "dados" JSONB,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoVenda_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Venda_pagamentoIdExterno_key" ON "Venda"("pagamentoIdExterno");

-- CreateIndex
CREATE INDEX "Venda_status_createdAt_idx" ON "Venda"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Venda_createdById_createdAt_idx" ON "Venda"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "Venda_numeroCaixa_idx" ON "Venda"("numeroCaixa");

-- CreateIndex
CREATE INDEX "EventoVenda_vendaId_createdAt_idx" ON "EventoVenda"("vendaId", "createdAt");

-- AddForeignKey
ALTER TABLE "Venda" ADD CONSTRAINT "Venda_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoVenda" ADD CONSTRAINT "EventoVenda_vendaId_fkey" FOREIGN KEY ("vendaId") REFERENCES "Venda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoVenda" ADD CONSTRAINT "EventoVenda_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

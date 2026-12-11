-- AlterTable
ALTER TABLE "Venda" ADD COLUMN     "dentistaDocumento" TEXT,
ADD COLUMN     "origem" TEXT NOT NULL DEFAULT 'APP',
ADD COLUMN     "vendedorExterno" TEXT,
ADD COLUMN     "vendedorExternoNome" TEXT;

-- CreateIndex
CREATE INDEX "Venda_pacienteCpf_idx" ON "Venda"("pacienteCpf");

-- CreateIndex
CREATE INDEX "Venda_dentistaDocumento_idx" ON "Venda"("dentistaDocumento");

-- CreateIndex
CREATE INDEX "Venda_vendedorExterno_createdAt_idx" ON "Venda"("vendedorExterno", "createdAt");

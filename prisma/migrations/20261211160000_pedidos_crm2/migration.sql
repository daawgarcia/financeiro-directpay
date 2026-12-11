
-- AlterTable
ALTER TABLE "NotaAvulsa" ADD COLUMN     "origem" TEXT NOT NULL DEFAULT 'APP',
ADD COLUMN     "pedidoExterno" TEXT,
ADD COLUMN     "vendedorExterno" TEXT,
ADD COLUMN     "vendedorExternoNome" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "NotaAvulsa_pedidoExterno_key" ON "NotaAvulsa"("pedidoExterno");

-- CreateIndex
CREATE INDEX "NotaAvulsa_origem_createdAt_idx" ON "NotaAvulsa"("origem", "createdAt");


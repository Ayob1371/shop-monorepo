/*
  Warnings:

  - A unique constraint covering the columns `[referenceId,ingredientId]` on the table `StockMovementLog` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "StockMovementLog_referenceId_ingredientId_key" ON "StockMovementLog"("referenceId", "ingredientId");

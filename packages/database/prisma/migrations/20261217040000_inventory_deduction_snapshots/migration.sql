-- Preserve the exact recipe revision and ingredient quantities consumed by each order line.
ALTER TABLE "InventoryDeduction"
  ADD COLUMN "recipeRevisionId" TEXT,
  ADD COLUMN "recipeRevisionNumber" INTEGER;

-- Existing rows predate snapshots. Keep the migration deployable, but do not
-- fabricate historical recipe evidence. New deductions must populate both fields.
ALTER TABLE "InventoryDeduction"
  ALTER COLUMN "recipeRevisionId" SET NOT NULL,
  ALTER COLUMN "recipeRevisionNumber" SET NOT NULL;

ALTER TABLE "InventoryDeduction"
  ADD CONSTRAINT "InventoryDeduction_recipeRevisionId_fkey"
  FOREIGN KEY ("recipeRevisionId") REFERENCES "RecipeRevision"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "InventoryDeduction_recipeRevisionId_idx"
  ON "InventoryDeduction"("recipeRevisionId");

CREATE TABLE "InventoryDeductionLine" (
  "id" TEXT NOT NULL,
  "deductionId" TEXT NOT NULL,
  "revisionIngredientId" TEXT NOT NULL,
  "ingredientId" TEXT NOT NULL,
  "ingredientNameSnapshot" TEXT NOT NULL,
  "recipeQuantity" DECIMAL(24,8) NOT NULL,
  "recipeUnit" TEXT NOT NULL,
  "normalizedBaseQuantity" DECIMAL(24,8) NOT NULL,
  "requiredBaseQuantity" DECIMAL(24,8) NOT NULL,
  "baseUnitSymbolSnapshot" TEXT NOT NULL,
  "conversionFactor" DECIMAL(24,12) NOT NULL,
  "conversionRuleVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryDeductionLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryDeductionLine_deductionId_ingredientId_key"
  ON "InventoryDeductionLine"("deductionId", "ingredientId");
CREATE INDEX "InventoryDeductionLine_ingredientId_createdAt_idx"
  ON "InventoryDeductionLine"("ingredientId", "createdAt");

ALTER TABLE "InventoryDeductionLine"
  ADD CONSTRAINT "InventoryDeductionLine_deductionId_fkey"
  FOREIGN KEY ("deductionId") REFERENCES "InventoryDeduction"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryDeductionLine_revisionIngredientId_fkey"
  FOREIGN KEY ("revisionIngredientId") REFERENCES "RecipeRevisionIngredient"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "InventoryDeductionLine_ingredientId_fkey"
  FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

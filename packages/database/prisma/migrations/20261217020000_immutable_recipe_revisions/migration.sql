-- Add append-only recipe revision storage without rewriting legacy recipe rows.
ALTER TABLE "Recipe"
  ADD COLUMN "currentRevisionId" TEXT;

CREATE TABLE "RecipeRevision" (
  "id" TEXT NOT NULL,
  "recipeId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "preparationTime" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT,
  "changeReason" TEXT,
  CONSTRAINT "RecipeRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RecipeRevisionIngredient" (
  "id" TEXT NOT NULL,
  "revisionId" TEXT NOT NULL,
  "ingredientId" TEXT NOT NULL,
  "ingredientNameSnapshot" TEXT NOT NULL,
  "quantity" DECIMAL(24,8) NOT NULL,
  "unit" TEXT NOT NULL,
  "normalizedBaseQuantity" DECIMAL(24,8),
  "baseUnitSymbolSnapshot" TEXT,
  "conversionFactor" DECIMAL(24,12),
  "conversionRuleVersion" TEXT,
  CONSTRAINT "RecipeRevisionIngredient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Recipe_currentRevisionId_key"
  ON "Recipe"("currentRevisionId");
CREATE UNIQUE INDEX "RecipeRevision_recipeId_revisionNumber_key"
  ON "RecipeRevision"("recipeId", "revisionNumber");
CREATE INDEX "RecipeRevision_recipeId_createdAt_idx"
  ON "RecipeRevision"("recipeId", "createdAt");
CREATE UNIQUE INDEX "RecipeRevisionIngredient_revisionId_ingredientId_key"
  ON "RecipeRevisionIngredient"("revisionId", "ingredientId");
CREATE INDEX "RecipeRevisionIngredient_ingredientId_idx"
  ON "RecipeRevisionIngredient"("ingredientId");

ALTER TABLE "RecipeRevision"
  ADD CONSTRAINT "RecipeRevision_recipeId_fkey"
  FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Recipe"
  ADD CONSTRAINT "Recipe_currentRevisionId_fkey"
  FOREIGN KEY ("currentRevisionId") REFERENCES "RecipeRevision"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RecipeRevisionIngredient"
  ADD CONSTRAINT "RecipeRevisionIngredient_revisionId_fkey"
  FOREIGN KEY ("revisionId") REFERENCES "RecipeRevision"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "RecipeRevisionIngredient_ingredientId_fkey"
  FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

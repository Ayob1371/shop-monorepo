-- Inventory deduction snapshots are audit evidence. Enforce append-only semantics
-- in PostgreSQL so direct SQL and future application code cannot rewrite history.
CREATE OR REPLACE FUNCTION "reject_inventory_deduction_mutation"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'INVENTORY_DEDUCTION_EVIDENCE_IMMUTABLE'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "InventoryDeduction_prevent_update_delete"
BEFORE UPDATE OR DELETE ON "InventoryDeduction"
FOR EACH ROW
EXECUTE FUNCTION "reject_inventory_deduction_mutation"();

CREATE TRIGGER "InventoryDeductionLine_prevent_update_delete"
BEFORE UPDATE OR DELETE ON "InventoryDeductionLine"
FOR EACH ROW
EXECUTE FUNCTION "reject_inventory_deduction_mutation"();

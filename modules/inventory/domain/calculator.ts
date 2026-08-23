import { InvalidOrderQuantityError } from './errors';

export interface RequiredIngredient {
  ingredientId: string;
  ingredientName: string;
  totalRequiredQuantity: number;
}

export function calculateRequiredIngredients(
  recipe: { ingredientId: string; ingredientName: string; quantityPerItem: number }[],
  orderQuantity: number
): RequiredIngredient[] {
  if (orderQuantity <= 0 || !Number.isInteger(orderQuantity)) {
    throw new InvalidOrderQuantityError(orderQuantity);
  }

  return recipe.map((component) => ({
    ingredientId: component.ingredientId,
    ingredientName: component.ingredientName,
    totalRequiredQuantity: parseFloat((component.quantityPerItem * orderQuantity).toFixed(3)),
  }));
}

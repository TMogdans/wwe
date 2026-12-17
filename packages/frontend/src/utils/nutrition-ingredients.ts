import type { NutritionIngredient } from "../api.js";

/**
 * Names of ingredients that should have nutrition but have none. Ingredients
 * without amount ("Salz nach Geschmack") are left out: nothing to calculate.
 */
export function missingIngredients(
	ingredients: NutritionIngredient[],
): string[] {
	return ingredients
		.filter((ing) => !ing.matched && ing.amount.trim() !== "")
		.map((ing) => ing.name);
}

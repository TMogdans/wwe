import type { AggregatedIngredient } from "../api.js";

/** One line per ingredient: "Mehl, 1300 g", or just "Salz" without amount. */
export function formatShoppingList(items: AggregatedIngredient[]): string {
	return items
		.map((item) => (item.total ? `${item.name}, ${item.total}` : item.name))
		.join("\n");
}

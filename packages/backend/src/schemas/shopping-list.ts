import { z } from "zod";
import type { CooklangIngredient } from "../parser/types.js";
import { sumAmounts } from "../utils/sum-amounts.js";

export interface RecipeIngredients {
	recipeName: string;
	ingredients: CooklangIngredient[];
}

export interface AggregatedEntry {
	amount: string;
	unit: string;
	preparation: string;
	recipeName: string;
}

export interface AggregatedIngredient {
	name: string;
	/** Summed amount across all entries, e.g. "1300 g" or "100 g + 2 EL"; "" without amount. */
	total: string;
	entries: AggregatedEntry[];
}

export const synonymsSchema = z.array(z.array(z.string().min(1)).min(2));

export type SynonymMap = Map<string, string>;

export function buildSynonymMap(groups: string[][]): SynonymMap {
	const map: SynonymMap = new Map();
	for (const group of groups) {
		const canonical = group[0];
		for (const variant of group) {
			map.set(variant.toLowerCase(), canonical);
		}
	}
	return map;
}

export function aggregateIngredients(
	recipes: RecipeIngredients[],
	synonyms?: SynonymMap,
): AggregatedIngredient[] {
	const grouped = new Map<string, AggregatedIngredient>();

	for (const recipe of recipes) {
		for (const ingredient of recipe.ingredients) {
			const lowerName = ingredient.name.toLowerCase();
			const canonicalName = synonyms?.get(lowerName) ?? ingredient.name;
			const key = canonicalName.toLowerCase();
			const existing = grouped.get(key);

			if (existing) {
				existing.entries.push({
					amount: ingredient.amount,
					unit: ingredient.unit,
					preparation: ingredient.preparation,
					recipeName: recipe.recipeName,
				});
			} else {
				grouped.set(key, {
					name: canonicalName,
					total: "",
					entries: [
						{
							amount: ingredient.amount,
							unit: ingredient.unit,
							preparation: ingredient.preparation,
							recipeName: recipe.recipeName,
						},
					],
				});
			}
		}
	}

	for (const item of grouped.values()) {
		item.total = sumAmounts(item.entries);
	}

	return [...grouped.values()].sort((a, b) =>
		a.name.localeCompare(b.name, "de"),
	);
}

export const MAX_SEND_ENTRIES = 200;
export const MAX_SEND_TEXT_LENGTH = 200;

export const sendShoppingListSchema = z.object({
	eintraege: z
		.array(
			z.object({
				name: z.string().trim().min(1).max(MAX_SEND_TEXT_LENGTH),
				menge: z.string().max(MAX_SEND_TEXT_LENGTH).optional(),
			}),
		)
		.min(1)
		.max(MAX_SEND_ENTRIES),
});

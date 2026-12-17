import type { DatabaseSync } from "node:sqlite";
import type { CooklangIngredient } from "../parser/types.js";
import type { SynonymMap } from "../schemas/shopping-list.js";
import { parseAmount, splitGluedUnit } from "../utils/parse-amount.js";
import { type NutrientValue, getFood, getNutrients } from "./bls.js";

export interface IngredientMapping {
	code: string;
	gramsPer?: Record<string, number>;
}

export type MappingConfig = Record<string, IngredientMapping>;

export interface NutrientConfig {
	nutrients: string[];
}

export interface IngredientNutritionInfo {
	name: string;
	amount: string;
	unit: string;
	grams: number | null;
	blsCode: string | null;
	blsName: string | null;
	matched: boolean;
}

export interface NutritionResult {
	servings: number;
	perServing: NutrientValue[];
	total: NutrientValue[];
	ingredients: IngredientNutritionInfo[];
	coverage: number;
}

const DEFAULT_UNIT_GRAMS: Record<string, number> = {
	g: 1,
	kg: 1000,
	ml: 1,
	dl: 100,
	l: 1000,
	el: 15,
	tl: 5,
	prise: 0.5,
	tasse: 250,
	dose: 400,
};

// Spellings of the same unit, so "Liter", "Esslöffel" or "Zehe" find the entry
// for "l", "EL" or "Zehen". A bare count ("2 Zwiebeln") counts as Stück.
const UNIT_ALIASES: Record<string, string> = {
	"": "stück",
	liter: "l",
	esslöffel: "el",
	teelöffel: "tl",
	priese: "prise",
	dosen: "dose",
	zehen: "zehe",
	scheiben: "scheibe",
};

function canonicalUnit(unit: string): string {
	const lower = unit.trim().toLowerCase();
	return UNIT_ALIASES[lower] ?? lower;
}

export function convertToGrams(
	amount: string,
	unit: string,
	ingredientMapping?: IngredientMapping,
): number | null {
	let numericAmount = parseAmount(amount);
	let givenUnit = unit;
	if (numericAmount === null && !unit.trim()) {
		const glued = splitGluedUnit(amount);
		if (glued) {
			numericAmount = parseAmount(glued.amount);
			givenUnit = glued.unit;
		}
	}
	if (numericAmount === null || numericAmount === 0) return null;

	const canonical = canonicalUnit(givenUnit);

	// Check ingredient-specific unit conversion first
	for (const [key, grams] of Object.entries(
		ingredientMapping?.gramsPer ?? {},
	)) {
		if (canonicalUnit(key) === canonical) return numericAmount * grams;
	}

	// Fall back to default unit conversions
	const gramsPerUnit = DEFAULT_UNIT_GRAMS[canonical];
	if (gramsPerUnit !== undefined) {
		return numericAmount * gramsPerUnit;
	}

	// Unknown unit and no mapping
	return null;
}

export function calculateRecipeNutrition(
	ingredients: CooklangIngredient[],
	mapping: MappingConfig,
	db: DatabaseSync,
	config: NutrientConfig,
	servings: number,
	synonymMap?: SynonymMap,
): NutritionResult {
	const nutrientCodes = config.nutrients;
	const totals = new Map<string, NutrientValue>();
	const ingredientInfos: IngredientNutritionInfo[] = [];
	let matchedCount = 0;

	for (const ingredient of ingredients) {
		const ingredientMapping = findMapping(ingredient.name, mapping, synonymMap);
		const grams = ingredientMapping
			? convertToGrams(ingredient.amount, ingredient.unit, ingredientMapping)
			: null;

		const blsCode = ingredientMapping?.code ?? null;
		let blsName: string | null = null;
		let matched = false;

		if (blsCode && grams !== null) {
			const food = getFood(db, blsCode);
			blsName = food?.name_de ?? null;

			const nutrients = getNutrients(db, blsCode, nutrientCodes);
			const factor = grams / 100; // BLS values are per 100g

			for (const nutrient of nutrients) {
				const existing = totals.get(nutrient.code);
				const scaledValue = nutrient.value * factor;
				if (existing) {
					existing.value += scaledValue;
				} else {
					totals.set(nutrient.code, {
						code: nutrient.code,
						name: nutrient.name,
						value: scaledValue,
						unit: nutrient.unit,
					});
				}
			}
			matched = true;
			matchedCount++;
		}

		ingredientInfos.push({
			name: ingredient.name,
			amount: ingredient.amount,
			unit: ingredient.unit,
			grams,
			blsCode,
			blsName,
			matched,
		});
	}

	// Build total array in config order
	const totalArray = nutrientCodes
		.map((code) => totals.get(code))
		.filter((v): v is NutrientValue => v !== undefined);

	// Calculate per-serving values
	const perServingArray = totalArray.map((v) => ({
		...v,
		value: Math.round((v.value / servings) * 10) / 10,
	}));

	// Round total values
	for (const v of totalArray) {
		v.value = Math.round(v.value * 10) / 10;
	}

	// Ingredients without amount ("Salz nach Geschmack") cannot be calculated
	// and do not count against the coverage.
	const withAmount = ingredients.filter((i) => i.amount.trim() !== "").length;
	const coverage = withAmount > 0 ? matchedCount / withAmount : 0;

	return {
		servings,
		perServing: perServingArray,
		total: totalArray,
		ingredients: ingredientInfos,
		coverage: Math.round(coverage * 100) / 100,
	};
}

export function findMapping(
	ingredientName: string,
	mapping: MappingConfig,
	synonymMap?: SynonymMap,
): IngredientMapping | null {
	// 1. Exact match
	if (mapping[ingredientName]) return mapping[ingredientName];

	// 2. Case-insensitive match
	const lowerName = ingredientName.toLowerCase();
	for (const [key, value] of Object.entries(mapping)) {
		if (key.toLowerCase() === lowerName) return value;
	}

	// 3. Synonym lookup → exact match
	if (synonymMap) {
		const canonical = synonymMap.get(lowerName);
		if (canonical && mapping[canonical]) {
			return mapping[canonical];
		}

		// 4. Synonym lookup → case-insensitive match
		if (canonical) {
			const canonicalLower = canonical.toLowerCase();
			for (const [key, value] of Object.entries(mapping)) {
				if (key.toLowerCase() === canonicalLower) return value;
			}
		}
	}

	return null;
}

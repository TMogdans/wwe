import { describe, expect, it } from "vitest";
import { missingIngredients } from "../nutrition-ingredients.js";

const ing = (name: string, amount: string, matched: boolean) => ({
	name,
	amount,
	unit: "",
	grams: null,
	blsCode: null,
	blsName: null,
	matched,
});

describe("missingIngredients", () => {
	it("lists unmatched ingredients that have an amount", () => {
		expect(
			missingIngredients([
				ing("Hackfleisch", "500", true),
				ing("Geheimzutat", "100", false),
			]),
		).toEqual(["Geheimzutat"]);
	});

	it("leaves out ingredients without amount, they are to taste", () => {
		expect(
			missingIngredients([ing("Salz", "", false), ing("Pfeffer", " ", false)]),
		).toEqual([]);
	});
});

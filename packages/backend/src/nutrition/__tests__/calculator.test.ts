import { describe, expect, it, test } from "vitest";
import type { CooklangIngredient } from "../../parser/types.js";
import { buildSynonymMap } from "../../schemas/shopping-list.js";
import {
	type MappingConfig,
	type NutrientConfig,
	convertToGrams,
	findMapping,
} from "../calculator.js";

describe("convertToGrams", () => {
	it("converts grams directly", () => {
		expect(convertToGrams("500", "g")).toBe(500);
	});

	it("converts kilograms to grams", () => {
		expect(convertToGrams("1", "kg")).toBe(1000);
	});

	it("converts ml to grams", () => {
		expect(convertToGrams("200", "ml")).toBe(200);
	});

	it("converts liters to grams", () => {
		expect(convertToGrams("1", "l")).toBe(1000);
	});

	it("converts EL to grams using default", () => {
		expect(convertToGrams("2", "EL")).toBe(30);
	});

	it("converts TL to grams using default", () => {
		expect(convertToGrams("1", "TL")).toBe(5);
	});

	it("converts Prise to grams", () => {
		expect(convertToGrams("1", "Priese")).toBe(0.5);
	});

	it("converts Tasse to grams", () => {
		expect(convertToGrams("1", "Tasse")).toBe(250);
	});

	it("converts Dose to grams", () => {
		expect(convertToGrams("2", "Dose")).toBe(800);
	});

	it("uses ingredient-specific unit override", () => {
		const mapping = { code: "G480100", gramsPer: { Stück: 150 } };
		expect(convertToGrams("2", "Stück", mapping)).toBe(300);
	});

	it("prefers ingredient-specific over default", () => {
		const mapping = { code: "X", gramsPer: { EL: 10 } };
		expect(convertToGrams("2", "EL", mapping)).toBe(20);
	});

	it("returns null for unknown unit without mapping", () => {
		expect(convertToGrams("2", "Zehen")).toBeNull();
	});

	it("returns null for empty amount", () => {
		expect(convertToGrams("", "g")).toBeNull();
	});

	it("handles fractions", () => {
		expect(convertToGrams("1/2", "kg")).toBe(500);
	});

	it("handles decimal comma", () => {
		expect(convertToGrams("1,5", "kg")).toBe(1500);
	});
});

describe("convertToGrams unit spellings (issue 021)", () => {
	it("reads Liter, dl and written-out spoons", () => {
		expect(convertToGrams("1", "Liter")).toBe(1000);
		expect(convertToGrams("2", "dl")).toBe(200);
		expect(convertToGrams("1", "Esslöffel")).toBe(15);
		expect(convertToGrams("2", "Teelöffel")).toBe(10);
	});

	it("applies an ingredient's own spoon size to the written-out form", () => {
		expect(
			convertToGrams("1", "Esslöffel", { code: "X", gramsPer: { EL: 10 } }),
		).toBe(10);
	});

	it("treats a bare count as Stück when the ingredient defines it", () => {
		const zwiebeln = { code: "G480100", gramsPer: { Stück: 150 } };
		expect(convertToGrams("2", "", zwiebeln)).toBe(300);
		expect(convertToGrams("1/2", "", zwiebeln)).toBe(75);
	});

	it("does not guess a weight for a bare count without Stück", () => {
		expect(convertToGrams("2", "")).toBeNull();
		expect(
			convertToGrams("2", "", { code: "X", gramsPer: { Zehen: 3 } }),
		).toBeNull();
	});

	it("matches the ingredient's units across singular, plural and case", () => {
		const knoblauch = { code: "G490100", gramsPer: { Zehen: 3 } };
		expect(convertToGrams("1", "Zehe", knoblauch)).toBe(3);
		expect(convertToGrams("2", "zehen", knoblauch)).toBe(6);
	});

	it("reads a unit glued to the number", () => {
		expect(convertToGrams("500g", "")).toBe(500);
		expect(convertToGrams("140ml", "")).toBe(140);
	});
});

describe("findMapping with synonyms", () => {
	test("finds mapping via synonym", () => {
		const mapping: MappingConfig = {
			Sahne: { code: "M010100" },
		};
		const synonymMap = buildSynonymMap([["Sahne", "Schlagsahne", "Obers"]]);

		const result = findMapping("Schlagsahne", mapping, synonymMap);
		expect(result).toEqual({ code: "M010100" });
	});

	test("prefers exact match over synonym", () => {
		const mapping: MappingConfig = {
			Sahne: { code: "M010100" },
			Schlagsahne: { code: "M020200" },
		};
		const synonymMap = buildSynonymMap([["Sahne", "Schlagsahne"]]);

		const result = findMapping("Schlagsahne", mapping, synonymMap);
		expect(result).toEqual({ code: "M020200" });
	});

	test("returns null when no match found", () => {
		const mapping: MappingConfig = {
			Sahne: { code: "M010100" },
		};
		const synonymMap = buildSynonymMap([["Sahne", "Schlagsahne"]]);

		const result = findMapping("Unbekannt", mapping, synonymMap);
		expect(result).toBeNull();
	});
});

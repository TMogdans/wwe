import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildSynonymMap } from "../../schemas/shopping-list.js";
import { codePenalty, suggestBlsFoods } from "../bls.js";

let db: DatabaseSync;

beforeAll(() => {
	db = new DatabaseSync(":memory:");
	db.exec(`
		CREATE TABLE foods (
			code TEXT PRIMARY KEY,
			name_de TEXT NOT NULL,
			name_en TEXT
		);
		INSERT INTO foods VALUES
			('G480100', 'Paprikaschote, rot, roh', 'Red bell pepper, raw'),
			('G480200', 'Paprikaschote, gelb, roh', 'Yellow bell pepper, raw'),
			('G480300', 'Paprikaschote, grün, roh', 'Green bell pepper, raw'),
			('M010100', 'Sahne, 30% Fett', 'Cream, 30% fat'),
			('U010100', 'Rinderhackfleisch', 'Ground beef'),
			('M020200', 'Milchpulver', 'Milk powder'),
			('M020300', 'Milchmischgetränk', 'Milk mixed drink'),
			('M020100', 'Vollmilch frisch', 'Whole milk fresh');
	`);
});

afterAll(() => {
	db.close();
});

describe("suggestBlsFoods", () => {
	test("finds similar foods by name", () => {
		const results = suggestBlsFoods(db, "Paprika", undefined, 3);

		expect(results).toHaveLength(3);
		expect(results[0].name_de).toContain("Paprikaschote");
	});

	test("ranks closer matches higher", () => {
		const results = suggestBlsFoods(db, "Paprikaschote", undefined, 3);

		expect(results[0].name_de).toBe("Paprikaschote, rot, roh");
	});

	test("respects limit parameter", () => {
		const results = suggestBlsFoods(db, "Paprika", undefined, 2);

		expect(results).toHaveLength(2);
	});

	test("uses synonym for matching", () => {
		const synonymMap = buildSynonymMap([["Sahne", "Schlagsahne"]]);
		const results = suggestBlsFoods(db, "Schlagsahne", synonymMap, 3);

		expect(results[0].name_de).toContain("Sahne");
	});

	test("returns empty array when no matches found", () => {
		const results = suggestBlsFoods(db, "xyz123abc", undefined, 3);

		expect(results).toEqual([]);
	});

	test("returns empty array for queries shorter than 2 characters", () => {
		const results = suggestBlsFoods(db, "x", undefined, 3);

		expect(results).toEqual([]);
	});

	test("prefers basic ingredients over processed foods", () => {
		const suggestions = suggestBlsFoods(db, "Milch", undefined, 10);

		expect(suggestions.length).toBeGreaterThan(0);

		// Business requirement: Basic, minimally processed ingredients (e.g., "Vollmilch frisch")
		// should rank higher than heavily processed alternatives (e.g., milk powder, milk drinks)
		// to encourage healthier food choices in meal planning
		const basicMilkIndex = suggestions.findIndex((food) => {
			const lower = food.name_de.toLowerCase();
			return lower.includes("vollmilch") && lower.includes("frisch");
		});
		const milkPowderIndex = suggestions.findIndex((food) =>
			food.name_de.toLowerCase().includes("milchpulver"),
		);
		const milkDrinkIndex = suggestions.findIndex((food) =>
			food.name_de.toLowerCase().includes("milchmischgetränk"),
		);

		// Basic milk should appear, and if processed products appear, they should rank lower
		expect(basicMilkIndex).toBeGreaterThanOrEqual(0);
		expect(suggestions[basicMilkIndex].name_de).toBe("Vollmilch frisch");

		if (milkPowderIndex >= 0) {
			expect(basicMilkIndex).toBeLessThan(milkPowderIndex);
		}

		if (milkDrinkIndex >= 0) {
			expect(basicMilkIndex).toBeLessThan(milkDrinkIndex);
		}
	});
});

// Real BLS 4.0 codes and names: the ranking rules rely on their structure
// (first letter = food group, last two digits = preparation).
describe("suggestBlsFoods with BLS codes (issue 020)", () => {
	let bls: DatabaseSync;

	beforeAll(() => {
		bls = new DatabaseSync(":memory:");
		bls.exec(`
			CREATE TABLE foods (code TEXT PRIMARY KEY, name_de TEXT NOT NULL, name_en TEXT);
			-- Expected winners come last, so a tie in the score cannot pass a test.
			INSERT INTO foods (code, name_de) VALUES
				('S530000', 'Milchschokolade'),
				('S116000', 'Milchzucker (Laktose)'),
				('M150000', 'Buttermilch'),
				('H154000', 'Kokosmilch/Kokosnussmilch'),
				('M111300', 'Vollmilch frisch, 3,5 % Fett, pasteurisiert'),
				('X822312', 'Grünkernrisotto mit Champignons'),
				('Y564113', 'Hühnerfrikassee mit Champignons'),
				('K701100', 'Champignon roh'),
				('X641000', 'Herzoginkartoffeln gebacken'),
				('K240400', 'Kartoffelkloß (aus rohen Kartoffeln) Trockenprodukt'),
				('X6A1010', 'Kartoffeln mit Schale gekocht'),
				('K110100', 'Kartoffel geschält, roh'),
				('C424000', 'Buchweizen Mehl'),
				('C114000', 'Weizen Keim'),
				('Q220000', 'Weizenkeimöl'),
				('C214100', 'Weizen Mehl, Type 405'),
				('Y562032', 'Hähnchenbrustfilet gebraten'),
				('V416100', 'Hähnchen Brustfilet, roh'),
				('G081100', 'Schnittlauch roh'),
				('G492100', 'Bärlauch roh'),
				('G470100', 'Porree/Lauch, roh'),
				('S550000', 'Sahneschokolade'),
				('M173800', 'Schlagsahne mind. 30 % Fett'),
				('G490162', 'Knoblauch gebacken'),
				('G490152', 'Knoblauch gedünstet'),
				('G490100', 'Knoblauch roh');
		`);
	});

	afterAll(() => {
		bls.close();
	});

	const codes = (query: string, limit = 5) =>
		suggestBlsFoods(bls, query, undefined, limit).map((f) => f.code);
	const rank = (query: string, code: string) => codes(query, 20).indexOf(code);

	test("milk ranks before chocolate and milk sugar", () => {
		const milk = rank("Milch", "M111300");
		expect(milk).toBeGreaterThanOrEqual(0);
		expect(milk).toBeLessThan(rank("Milch", "S530000"));
		expect(milk).toBeLessThan(rank("Milch", "S116000"));
	});

	test("coconut milk is still found when asked for", () => {
		expect(codes("Kokosmilch")[0]).toBe("H154000");
	});

	test("the raw food ranks before dishes containing it, plural included", () => {
		expect(codes("Champignons")[0]).toBe("K701100");
	});

	test("a plural finds the singular word, not dishes with the plural", () => {
		expect(codes("Kartoffeln")[0]).toBe("K110100");
	});

	test("a compound split in two words is found", () => {
		expect(codes("Hähnchenbrustfilet")[0]).toBe("V416100");
		expect(codes("Weizenmehl")[0]).toBe("C214100");
	});

	test("a slash alternative counts as the head, other compounds do not", () => {
		expect(codes("Lauch")[0]).toBe("G470100");
	});

	test("a compound ending with the query beats sweets", () => {
		expect(rank("Sahne", "M173800")).toBeLessThan(rank("Sahne", "S550000"));
	});

	test("raw ranks before prepared variants", () => {
		expect(codes("Knoblauch")[0]).toBe("G490100");
	});
});

describe("codePenalty", () => {
	test("raw basic food has no penalty", () => {
		expect(codePenalty("G490100")).toBe(1);
	});

	test("prepared variant has a small penalty", () => {
		expect(codePenalty("G490162")).toBeCloseTo(1.2);
	});

	test("dishes, cakes and chocolate rank lower", () => {
		for (const code of ["X822300", "Y564100", "D312700", "S530000"]) {
			expect(codePenalty(code)).toBeGreaterThanOrEqual(2);
		}
	});

	test("white sugar and cocoa are not treated as sweets", () => {
		expect(codePenalty("S111000")).toBe(1);
		expect(codePenalty("S713000")).toBe(1);
	});
});

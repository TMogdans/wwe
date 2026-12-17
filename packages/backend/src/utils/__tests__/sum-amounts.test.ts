import { describe, expect, it } from "vitest";
import { sumAmounts } from "../sum-amounts.js";

const e = (amount: string, unit = "") => ({ amount, unit });

describe("sumAmounts", () => {
	describe("same unit", () => {
		it("adds grams", () => {
			expect(sumAmounts([e("800", "g"), e("500", "g")])).toBe("1300 g");
		});

		it("adds three entries", () => {
			expect(sumAmounts([e("1", "EL"), e("2", "EL"), e("3", "EL")])).toBe(
				"6 EL",
			);
		});

		it("adds counts without a unit", () => {
			expect(sumAmounts([e("2"), e("3")])).toBe("5");
		});

		it("counts a bare number and Stück together", () => {
			expect(sumAmounts([e("3"), e("1", "Stück")])).toBe("4 Stück");
			expect(sumAmounts([e("2", "Stück"), e("2")])).toBe("4 Stück");
		});

		it("treats unit spelling case-insensitively", () => {
			expect(sumAmounts([e("2", "Stück"), e("1", "stück")])).toBe("3 Stück");
		});

		it("keeps a single entry as it is", () => {
			expect(sumAmounts([e("250", "g")])).toBe("250 g");
		});
	});

	describe("related units", () => {
		it("converts kg and g into the largest unit present", () => {
			expect(sumAmounts([e("1", "kg"), e("300", "g")])).toBe("1,3 kg");
		});

		it("switches to the larger unit when it comes later", () => {
			expect(sumAmounts([e("300", "g"), e("1", "kg")])).toBe("1,3 kg");
			expect(sumAmounts([e("250", "ml"), e("1", "l")])).toBe("1,25 l");
		});

		it("converts l and ml", () => {
			expect(sumAmounts([e("1", "l"), e("250", "ml")])).toBe("1,25 l");
		});

		it("knows Liter, L and dl as volume units", () => {
			expect(sumAmounts([e("1", "Liter"), e("1", "L"), e("5", "dl")])).toBe(
				"2,5 l",
			);
			expect(sumAmounts([e("2", "dl"), e("100", "ml")])).toBe("3 dl");
		});

		it("does not mix weight and volume", () => {
			expect(sumAmounts([e("100", "g"), e("100", "ml")])).toBe(
				"100 g + 100 ml",
			);
		});
	});

	describe("unit variants", () => {
		it("adds singular and plural forms and picks the fitting one", () => {
			expect(sumAmounts([e("1", "Zehe"), e("2", "Zehen")])).toBe("3 Zehen");
			expect(sumAmounts([e("1", "Dosen")])).toBe("1 Dose");
		});

		it("adds written-out spoons to their abbreviation", () => {
			expect(sumAmounts([e("1", "Esslöffel"), e("1", "EL")])).toBe("2 EL");
		});
	});

	describe("incompatible units", () => {
		it("lists them side by side without estimating", () => {
			expect(sumAmounts([e("100", "g"), e("2", "EL")])).toBe("100 g + 2 EL");
		});

		it("keeps the order of first appearance", () => {
			expect(
				sumAmounts([e("2", "EL"), e("100", "g"), e("1", "EL"), e("50", "g")]),
			).toBe("3 EL + 150 g");
		});
	});

	describe("amount strings", () => {
		it("reads fractions", () => {
			expect(sumAmounts([e("1/2", "TL"), e("1/2", "TL")])).toBe("1 TL");
		});

		it("reads mixed numbers", () => {
			expect(sumAmounts([e("1 1/2", "EL"), e("1/2", "EL")])).toBe("2 EL");
		});

		it("reads decimal comma and decimal point", () => {
			expect(sumAmounts([e("0,5", "kg"), e("0.25", "kg")])).toBe("0,75 kg");
		});

		it("reads a unit glued to the number", () => {
			expect(sumAmounts([e("100g"), e("200", "g")])).toBe("300 g");
		});

		it("rounds to two decimals without float noise", () => {
			expect(sumAmounts([e("0.1", "l"), e("0.2", "l")])).toBe("0,3 l");
			expect(sumAmounts([e("1/3", "EL"), e("1/3", "EL")])).toBe("0,67 EL");
		});

		it("does not add what it cannot read as a number", () => {
			expect(sumAmounts([e("1-2", "Stück"), e("2", "Stück")])).toBe(
				"1-2 Stück + 2 Stück",
			);
			expect(sumAmounts([e("Handvoll"), e("Handvoll")])).toBe(
				"Handvoll + Handvoll",
			);
		});
	});

	describe("without amount", () => {
		it("gives no number when no entry has an amount", () => {
			expect(sumAmounts([e(""), e("")])).toBe("");
		});

		it("marks an amountless entry next to a summed one", () => {
			expect(sumAmounts([e("100", "g"), e("")])).toBe("100 g + etwas");
		});

		it("keeps a unit given without amount", () => {
			expect(sumAmounts([e("", "Prise")])).toBe("Prise");
		});

		it("returns an empty string for no entries", () => {
			expect(sumAmounts([])).toBe("");
		});
	});
});

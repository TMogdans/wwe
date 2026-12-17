import { describe, expect, it } from "vitest";
import { formatShoppingList } from "../shopping-list-text.js";

const item = (name: string, total: string) => ({ name, total, entries: [] });

describe("formatShoppingList", () => {
	it("writes one line per ingredient with its summed amount", () => {
		expect(
			formatShoppingList([
				item("Mehl", "1300 g"),
				item("Salz", "1 TL + etwas"),
			]),
		).toBe("Mehl, 1300 g\nSalz, 1 TL + etwas");
	});

	it("leaves out the comma when there is no amount", () => {
		expect(formatShoppingList([item("Pfeffer", "")])).toBe("Pfeffer");
	});
});

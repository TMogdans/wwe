import { describe, expect, it } from "vitest";
import {
	isMetadataOpenByDefault,
	summarizeMetadata,
} from "../metadata-summary.js";

const empty = { servings: "", course: "", timeRequired: "" };

describe("summarizeMetadata", () => {
	it("shows only the heading when nothing is filled in", () => {
		expect(summarizeMetadata(empty)).toBe("Rezeptdaten");
	});

	it("shows servings, course and time in order", () => {
		expect(
			summarizeMetadata({
				servings: "4",
				course: "dinner",
				timeRequired: "30 Minuten",
			}),
		).toBe("Rezeptdaten · 4 Portionen · dinner · 30 Minuten");
	});

	it("uses the singular for one serving", () => {
		expect(summarizeMetadata({ ...empty, servings: "1" })).toBe(
			"Rezeptdaten · 1 Portion",
		);
	});

	it("keeps free-text servings as typed", () => {
		expect(summarizeMetadata({ ...empty, servings: "4 Personen" })).toBe(
			"Rezeptdaten · 4 Personen",
		);
	});

	it("skips empty and whitespace-only values", () => {
		expect(
			summarizeMetadata({ servings: "  ", course: "dinner", timeRequired: "" }),
		).toBe("Rezeptdaten · dinner");
	});
});

describe("isMetadataOpenByDefault", () => {
	it("is open for a new recipe", () => {
		expect(isMetadataOpenByDefault(true)).toBe(true);
	});

	it("is collapsed when editing an existing recipe", () => {
		expect(isMetadataOpenByDefault(false)).toBe(false);
	});
});

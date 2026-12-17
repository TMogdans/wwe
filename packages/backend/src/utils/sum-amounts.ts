import { parseAmount } from "./parse-amount.js";

export interface AmountEntry {
	amount: string;
	unit: string;
}

// Units that convert into each other. factor = size in the family's base unit.
const MEASURES: Record<
	string,
	{ family: string; factor: number; display: string }
> = {
	g: { family: "mass", factor: 1, display: "g" },
	kg: { family: "mass", factor: 1000, display: "kg" },
	ml: { family: "volume", factor: 1, display: "ml" },
	dl: { family: "volume", factor: 100, display: "dl" },
	l: { family: "volume", factor: 1000, display: "l" },
	liter: { family: "volume", factor: 1000, display: "l" },
};

// Spellings of the same unit. Only for units that occur in the collection;
// everything else matches by case-insensitive spelling.
const VARIANTS: Record<string, { singular: string; plural: string }> = {
	zehe: { singular: "Zehe", plural: "Zehen" },
	zehen: { singular: "Zehe", plural: "Zehen" },
	dose: { singular: "Dose", plural: "Dosen" },
	dosen: { singular: "Dose", plural: "Dosen" },
	scheibe: { singular: "Scheibe", plural: "Scheiben" },
	scheiben: { singular: "Scheibe", plural: "Scheiben" },
	prise: { singular: "Prise", plural: "Prisen" },
	priese: { singular: "Prise", plural: "Prisen" },
	el: { singular: "EL", plural: "EL" },
	esslöffel: { singular: "EL", plural: "EL" },
	tl: { singular: "TL", plural: "TL" },
	teelöffel: { singular: "TL", plural: "TL" },
};

type Part =
	| {
			kind: "measure";
			total: number;
			largest: { factor: number; display: string };
	  }
	| {
			kind: "unit";
			total: number;
			display: string;
			variant?: { singular: string; plural: string };
	  }
	| { kind: "text"; text: string };

const GLUED_UNIT = /^(\d+(?:[.,]\d+)?)\s*([A-Za-zÄÖÜäöüß.]+)$/;

function formatNumber(value: number): string {
	return String(Math.round(value * 100) / 100).replace(".", ",");
}

function formatPart(part: Part): string {
	switch (part.kind) {
		case "measure":
			return `${formatNumber(part.total / part.largest.factor)} ${part.largest.display}`;
		case "unit": {
			const unit = part.variant
				? part.total === 1
					? part.variant.singular
					: part.variant.plural
				: part.display;
			return unit
				? `${formatNumber(part.total)} ${unit}`
				: formatNumber(part.total);
		}
		case "text":
			return part.text;
	}
}

/**
 * Sums the amounts of one ingredient across recipes: same unit adds up, g/kg and
 * ml/dl/l convert into the largest unit present, everything else stays side by
 * side in order of first appearance. Nothing is estimated (no EL → g).
 */
export function sumAmounts(entries: AmountEntry[]): string {
	const parts: Part[] = [];
	const byKey = new Map<string, Part>();
	let amountless = false;

	for (const entry of entries) {
		const amountText = entry.amount.trim();
		let unit = entry.unit.trim();

		if (!amountText) {
			if (unit) parts.push({ kind: "text", text: unit });
			else amountless = true;
			continue;
		}

		let value = parseAmount(amountText);
		if (value === null && !unit) {
			const glued = amountText.match(GLUED_UNIT);
			if (glued) {
				value = parseAmount(glued[1]);
				unit = glued[2];
			}
		}
		if (value === null) {
			parts.push({ kind: "text", text: `${amountText} ${unit}`.trim() });
			continue;
		}

		const lower = unit.toLowerCase();
		const measure = MEASURES[lower];
		if (measure) {
			const key = `measure:${measure.family}`;
			const existing = byKey.get(key);
			if (existing?.kind === "measure") {
				existing.total += value * measure.factor;
				if (measure.factor > existing.largest.factor)
					existing.largest = measure;
			} else {
				const part: Part = {
					kind: "measure",
					total: value * measure.factor,
					largest: measure,
				};
				byKey.set(key, part);
				parts.push(part);
			}
			continue;
		}

		// A bare count and "Stück" are the same thing.
		const isCount = lower === "" || lower === "stück";
		const variant = VARIANTS[lower];
		const key = isCount
			? "unit:count"
			: `unit:${variant ? variant.singular.toLowerCase() : lower}`;
		const existing = byKey.get(key);
		if (existing?.kind === "unit") {
			existing.total += value;
			if (isCount && unit && !existing.display) existing.display = unit;
		} else {
			const part: Part = { kind: "unit", total: value, display: unit, variant };
			byKey.set(key, part);
			parts.push(part);
		}
	}

	const texts = parts.map(formatPart);
	if (amountless && texts.length > 0) texts.push("etwas");
	return texts.join(" + ");
}

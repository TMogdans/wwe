import { DatabaseSync } from "node:sqlite";
import { distance } from "fastest-levenshtein";
import type { SynonymMap } from "../schemas/shopping-list.js";

export interface NutrientValue {
	code: string;
	name: string;
	value: number;
	unit: string;
}

export interface BlsFood {
	code: string;
	name_de: string;
	name_en: string | null;
}

let cachedDb: DatabaseSync | null = null;

export function openDatabase(dbPath: string): DatabaseSync {
	if (cachedDb) return cachedDb;
	cachedDb = new DatabaseSync(dbPath, { readOnly: true });
	return cachedDb;
}

export function closeDatabase(): void {
	if (cachedDb) {
		cachedDb.close();
		cachedDb = null;
	}
}

export function getNutrients(
	db: DatabaseSync,
	blsCode: string,
	nutrientCodes: string[],
): NutrientValue[] {
	if (nutrientCodes.length === 0) return [];

	const placeholders = nutrientCodes.map(() => "?").join(",");
	const stmt = db.prepare(`
		SELECT nv.nutrient_code, nd.name_de, nv.value, nd.unit
		FROM nutrient_values nv
		JOIN nutrient_definitions nd ON nv.nutrient_code = nd.code
		WHERE nv.food_code = ? AND nv.nutrient_code IN (${placeholders})
	`);

	const rows = stmt.all(blsCode, ...nutrientCodes) as Array<{
		nutrient_code: string;
		name_de: string;
		value: number;
		unit: string;
	}>;

	return rows.map((row) => ({
		code: row.nutrient_code,
		name: row.name_de,
		value: row.value,
		unit: row.unit,
	}));
}

export function getFood(db: DatabaseSync, blsCode: string): BlsFood | null {
	const stmt = db.prepare(
		"SELECT code, name_de, name_en FROM foods WHERE code = ?",
	);
	const row = stmt.get(blsCode) as
		| {
				code: string;
				name_de: string;
				name_en: string | null;
		  }
		| undefined;
	return row ?? null;
}

export function searchFoods(
	db: DatabaseSync,
	query: string,
	limit = 20,
): BlsFood[] {
	const stmt = db.prepare(
		"SELECT code, name_de, name_en FROM foods WHERE name_de LIKE ? LIMIT ?",
	);
	return stmt.all(`%${query}%`, limit) as BlsFood[];
}

// Substring match bonus factor: reduces distance by 90% when ingredient is contained in food name
// This ensures substring matches rank higher than similar-length unrelated words
const SUBSTRING_MATCH_BONUS = 0.1;

// A single word of the BLS name may differ by this share of the query length
// (plural, spelling: "Champignons"/"Champignon", "Brokkoli"/"Broccoli").
const WORD_TOLERANCE = 0.25;

// Factor for a match on the first word of the BLS name.
const HEAD_WORD_FACTOR = 0.5;

// Factor when the first word only ends with the query ("Schlagsahne").
const HEAD_SUFFIX_FACTOR = 0.7;

// Penalty keywords: words that indicate processed/complex products
// These products should rank lower than basic ingredients
const PENALTY_KEYWORDS = [
	"pulver", // Milchpulver, Kakaopulver
	"getränk", // Milchmischgetränk
	"drink", // alternative to getränk
	"backteig", // Milchbackteig
	"teig", // general baked goods
	"dessert", // desserts
	"eis", // ice cream
	"reis", // milk rice, apple rice
	"küchlein", // small cakes
	"gesüßt", // sweetened products
	"süß", // sweet variants
	"aromatisiert", // flavored
	"zubereitung", // preparations
	"fermentiert", // fermented
	"gebraten", // fried
	"frittiert", // deep-fried
	"angereichert", // enriched
];

// BLS code structure: the first letter is the food group, the last two digits
// the preparation ("00" = raw/unprocessed, "32" = cooked, "62" = baked ...).
// A recipe ingredient is almost always a basic food, so dishes, cakes,
// alcoholic drinks and sweets rank behind it unless the query asks for them.
const CODE_GROUP_PENALTIES: { prefix: string; penalty: number }[] = [
	{ prefix: "X", penalty: 2.0 }, // dishes (Gerichte)
	{ prefix: "Y", penalty: 2.0 }, // dishes (Gerichte)
	{ prefix: "D", penalty: 2.0 }, // cakes, pastries
	{ prefix: "P", penalty: 1.5 }, // alcoholic drinks
	{ prefix: "S3", penalty: 2.0 }, // candy
	{ prefix: "S4", penalty: 2.0 }, // candied fruit, marzipan
	{ prefix: "S5", penalty: 2.0 }, // chocolate
	{ prefix: "S6", penalty: 2.0 }, // pralines
	{ prefix: "S116", penalty: 2.0 }, // milk sugar
	{ prefix: "S117", penalty: 2.0 }, // malt sugar
	{ prefix: "S118", penalty: 2.0 }, // fruit sugar
];

// Prepared variants (cooked, fried, frozen-and-baked) rank slightly behind
// the raw food: recipes list ingredients before cooking.
const PREPARED_PENALTY = 1.2;

/** Penalty factor from the BLS code (1.0 = none). */
export function codePenalty(code: string): number {
	let penalty = 1.0;
	for (const rule of CODE_GROUP_PENALTIES) {
		if (code.startsWith(rule.prefix)) {
			penalty = Math.max(penalty, rule.penalty);
		}
	}
	if (!code.endsWith("00")) {
		penalty *= PREPARED_PENALTY;
	}
	return penalty;
}

const SPEC_WORDS = new Set(["mind.", "i.", "tr.", "fett", "roh", "%", "-"]);

function isSpecToken(word: string): boolean {
	return /\d/.test(word) || SPEC_WORDS.has(word.toLowerCase());
}

/**
 * Calculate penalties for a BLS food name based on keywords and complexity
 * @param foodName - The name of the BLS food entry
 * @returns Object with keyword and complexity penalty factors (1.0 = no penalty)
 */
function calculatePenalties(foodName: string): {
	keyword: number;
	complexity: number;
} {
	const lower = foodName.toLowerCase();

	// Keyword penalty: 2.0x if food contains processed/complex keywords
	const hasKeyword = PENALTY_KEYWORDS.some((kw) => lower.includes(kw));
	const keywordPenalty = hasKeyword ? 2.0 : 1.0;

	// Complexity penalty: more words = more processed/specific
	// Split on spaces, commas, slashes
	// Fat-content and grade specs ("mind. 3,5 % Fett i. Tr.") and "roh" describe
	// the basic food itself and do not count.
	const wordCount = foodName
		.split(/[\s,/]+/)
		.filter((w) => w.length > 0 && !isSpecToken(w)).length;

	// No penalty for 1-2 words, +15% per additional word
	const complexityPenalty = wordCount > 2 ? 1.0 + (wordCount - 2) * 0.15 : 1.0;

	return { keyword: keywordPenalty, complexity: complexityPenalty };
}

/**
 * Distance between a recipe ingredient and a BLS food name (both lowercase).
 * Besides the whole name it compares single words, so "champignons" finds
 * "Champignon roh" and "brokkoli" finds "Broccoli roh". BLS names start with
 * the food itself ("Tomate roh", "Leberpastete mit Champignons"), so a match
 * on the first word counts double.
 */
export function nameDistance(query: string, foodLower: string): number {
	const exactMatch = query.length * SUBSTRING_MATCH_BONUS;
	let dist = distance(query, foodLower);
	if (foodLower.includes(query)) {
		dist = Math.min(dist, exactMatch);
	}

	const words = foodLower.split(/[\s,/()-]+/).filter((w) => w.length > 0);
	// BLS splits compounds ("Hähnchen Brustfilet", "Weizen Mehl"), so two
	// neighbouring words are also compared as one.
	const joined = words.slice(1).map((w, i) => words[i] + w);
	const tolerance = Math.max(1, Math.floor(query.length * WORD_TOLERANCE));
	const near = (word: string) => distance(query, word) <= tolerance;
	for (const word of [...words, ...joined]) {
		const wordDist = distance(query, word);
		if (wordDist <= tolerance) {
			dist = Math.min(dist, exactMatch + wordDist);
		}
	}

	// The head is the first word, with "/" alternatives ("Porree/Lauch").
	// A head that starts with the query is the food itself. A head that only
	// ends with it is ambiguous: "Schlagsahne" is cream, "Schnittlauch" is not
	// leek. It gets a smaller bonus.
	const headToken = foodLower.split(/[\s,(]+/)[0] ?? "";
	const heads = headToken.split("/");
	if (words.length > 1) heads.push(words[0] + words[1]);
	if (heads.some((h) => h.startsWith(query) || near(h))) {
		dist *= HEAD_WORD_FACTOR;
	} else if (heads.some((h) => h.endsWith(query))) {
		dist *= HEAD_SUFFIX_FACTOR;
	}
	return dist;
}

export function suggestBlsFoods(
	db: DatabaseSync,
	ingredientName: string,
	synonymMap?: SynonymMap,
	limit = 5,
): BlsFood[] {
	const lowerName = ingredientName.toLowerCase();
	const canonical = synonymMap?.get(lowerName) ?? ingredientName;

	// Require at least 2 characters for meaningful fuzzy matching
	if (lowerName.length < 2 && canonical.length < 2) {
		return [];
	}

	// Pre-filter: Get candidates using SQL LIKE to reduce search space
	// Use first 3 characters (or all if shorter) to find potential matches
	const searchTerm =
		canonical.length >= 3 ? canonical.substring(0, 3) : canonical;

	const stmt = db.prepare(
		"SELECT code, name_de, name_en FROM foods WHERE LOWER(name_de) LIKE ? LIMIT 500",
	);
	let candidates = stmt.all(`%${searchTerm}%`) as BlsFood[];

	// If no candidates found and we used synonym, try with original name
	if (candidates.length === 0 && canonical !== ingredientName) {
		const altTerm =
			ingredientName.length >= 3
				? ingredientName.substring(0, 3)
				: ingredientName;
		candidates = stmt.all(`%${altTerm}%`) as BlsFood[];
	}

	// Calculate distances on the filtered candidate set
	const scored = candidates.map((food) => {
		const foodLower = food.name_de.toLowerCase();

		const distOriginal = nameDistance(lowerName, foodLower);
		const distCanonical =
			canonical !== ingredientName
				? nameDistance(canonical.toLowerCase(), foodLower)
				: Number.POSITIVE_INFINITY;

		// Use better distance
		let bestDist = Math.min(distOriginal, distCanonical);

		// Apply penalties for processed/complex foods
		const penalties = calculatePenalties(food.name_de);
		bestDist =
			bestDist *
			penalties.keyword *
			penalties.complexity *
			codePenalty(food.code);

		return { food, distance: bestDist };
	});

	// Sort by distance (best matches first)
	scored.sort((a, b) => a.distance - b.distance);

	// Filter: keep only foods with at least 50% common characters
	// The substring bonus ensures good matches have low distance,
	// so we can use a stricter threshold
	const maxDistance = Math.max(lowerName.length, canonical.length);
	const filtered = scored.filter((s) => s.distance <= maxDistance * 0.5);

	// Take top N
	return filtered.slice(0, limit).map((s) => s.food);
}

/** Reads "2", "0,5", "0.5", "1/2" and "1 1/2"; anything else is null. */
export function parseAmount(amount: string): number | null {
	const trimmed = amount.trim();
	if (!trimmed) return null;

	// Handle fractions like "1/2"
	const fractionMatch = trimmed.match(/^(\d+)\/(\d+)$/);
	if (fractionMatch) {
		return Number(fractionMatch[1]) / Number(fractionMatch[2]);
	}

	// Handle mixed numbers like "1 1/2"
	const mixedMatch = trimmed.match(/^(\d+)\s+(\d+)\/(\d+)$/);
	if (mixedMatch) {
		return (
			Number(mixedMatch[1]) + Number(mixedMatch[2]) / Number(mixedMatch[3])
		);
	}

	const num = Number(trimmed.replace(",", "."));
	return Number.isNaN(num) ? null : num;
}

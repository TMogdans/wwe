import type { RecipeMetadata } from "../components/MetadataForm.js";

/** Whether the metadata section starts expanded: only for a new recipe. */
export function isMetadataOpenByDefault(isNew: boolean): boolean {
	return isNew;
}

function formatServings(servings: string): string {
	const value = servings.trim();
	if (!/^\d+$/.test(value)) return value;
	return value === "1" ? "1 Portion" : `${value} Portionen`;
}

/** Short one-line summary shown while the section is collapsed. */
export function summarizeMetadata(
	metadata: Pick<RecipeMetadata, "servings" | "course" | "timeRequired">,
): string {
	const parts = [
		"Rezeptdaten",
		formatServings(metadata.servings),
		metadata.course.trim(),
		metadata.timeRequired.trim(),
	];
	return parts.filter((part) => part !== "").join(" · ");
}

// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MetadataForm, type RecipeMetadata } from "../MetadataForm.js";

const metadata: RecipeMetadata = {
	timeRequired: "30 Minuten",
	course: "dinner",
	servings: "4",
	tags: "",
	source: "",
	author: "",
	prepTime: "",
	cookTime: "",
	difficulty: "",
	cuisine: "",
	diet: "",
	description: "",
};

function form(isNew: boolean, data: RecipeMetadata = metadata) {
	return (
		<MetadataForm
			name=""
			onNameChange={() => {}}
			isNew={isNew}
			metadata={data}
			onMetadataChange={() => {}}
			courseOptions={["dinner", "dessert"]}
		/>
	);
}

function details(container: HTMLElement): HTMLDetailsElement {
	const el = container.querySelector("details.metadata-form");
	if (!el) throw new Error("no details element");
	return el as HTMLDetailsElement;
}

afterEach(cleanup);

describe("MetadataForm collapsing (issue 015)", () => {
	it("is open for a new recipe", () => {
		const { container } = render(form(true));
		expect(details(container).open).toBe(true);
	});

	it("is collapsed when editing and summarizes the data", () => {
		const { container } = render(form(false));
		expect(details(container).open).toBe(false);
		expect(container.querySelector("summary")?.textContent).toBe(
			"Rezeptdaten · 4 Portionen · dinner · 30 Minuten",
		);
	});

	it("stays open after the user opened it and the data changes", () => {
		const { container, rerender } = render(form(false));
		details(container).open = true;
		rerender(form(false, { ...metadata, servings: "6" }));
		expect(details(container).open).toBe(true);
		expect(container.querySelector("summary")?.textContent).toContain(
			"6 Portionen",
		);
	});
});

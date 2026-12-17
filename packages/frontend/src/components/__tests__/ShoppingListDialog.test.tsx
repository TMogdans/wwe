// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AggregatedIngredient } from "../../api.js";
import { ShoppingListDialog } from "../ShoppingListDialog.js";

const items: AggregatedIngredient[] = [
	{ name: "Mehl", total: "1300 g", entries: [] },
	{ name: "Salz", total: "2 TL + etwas", entries: [] },
	{ name: "Pfeffer", total: "", entries: [] },
];

let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
	writeText = vi.fn().mockResolvedValue(undefined);
	Object.defineProperty(navigator, "clipboard", {
		value: { writeText },
		writable: true,
		configurable: true,
	});
});

afterEach(cleanup);

function renderDialog(open = true) {
	return render(
		<ShoppingListDialog open={open} onOpenChange={() => {}} items={items} />,
	);
}

function copyButton() {
	return screen.getByRole("button", { name: /^Kopieren/ });
}

describe("ShoppingListDialog ticks (issue 023)", () => {
	it("copies every ingredient when nothing is unticked", () => {
		renderDialog();
		fireEvent.click(copyButton());
		expect(writeText).toHaveBeenCalledWith(
			"Mehl, 1300 g\nSalz, 2 TL + etwas\nPfeffer",
		);
	});

	it("leaves unticked ingredients out of the copied text", () => {
		renderDialog();
		fireEvent.click(screen.getByRole("checkbox", { name: /Salz/ }));
		fireEvent.click(screen.getByRole("checkbox", { name: /Pfeffer/ }));
		expect(copyButton().textContent).toBe("Kopieren (1 von 3)");
		fireEvent.click(copyButton());
		expect(writeText).toHaveBeenCalledWith("Mehl, 1300 g");
	});

	it("ticking again brings the ingredient back", () => {
		renderDialog();
		const salz = screen.getByRole("checkbox", { name: /Salz/ });
		fireEvent.click(salz);
		fireEvent.click(salz);
		fireEvent.click(copyButton());
		expect(writeText).toHaveBeenCalledWith(
			"Mehl, 1300 g\nSalz, 2 TL + etwas\nPfeffer",
		);
	});

	it("disables copying when everything is unticked", () => {
		renderDialog();
		for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
		expect(copyButton()).toHaveProperty("disabled", true);
	});

	it("starts with all ticked again after reopening", () => {
		const { rerender } = renderDialog();
		fireEvent.click(screen.getByRole("checkbox", { name: /Salz/ }));
		const props = { onOpenChange: () => {}, items };
		rerender(<ShoppingListDialog open={false} {...props} />);
		rerender(<ShoppingListDialog open={true} {...props} />);
		expect(copyButton().textContent).toBe("Kopieren (3 von 3)");
	});
});

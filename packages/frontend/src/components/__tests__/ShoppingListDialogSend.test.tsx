// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AggregatedIngredient } from "../../api.js";
import { ShoppingListDialog } from "../ShoppingListDialog.js";

const items: AggregatedIngredient[] = [
	{ name: "Mehl", total: "1300 g", entries: [] },
	{ name: "Salz", total: "2 TL + etwas", entries: [] },
	{ name: "Pfeffer", total: "", entries: [] },
];

interface Call {
	url: string;
	init?: RequestInit;
}

let calls: Call[];
let targetsResponse: () => Promise<Response>;
let sendResponse: () => Promise<Response>;
let writeText: ReturnType<typeof vi.fn>;

function json(body: unknown, status = 200): Promise<Response> {
	return Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		}),
	);
}

beforeEach(() => {
	calls = [];
	targetsResponse = () => json({ homeAssistant: true });
	sendResponse = () => json({ gesendet: 3 });
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init?: RequestInit) => {
			calls.push({ url, init });
			return url.endsWith("/ziele") ? targetsResponse() : sendResponse();
		}),
	);
	writeText = vi.fn().mockResolvedValue(undefined);
	Object.defineProperty(navigator, "clipboard", {
		value: { writeText },
		writable: true,
		configurable: true,
	});
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function renderDialog() {
	return render(
		<ShoppingListDialog open={true} onOpenChange={() => {}} items={items} />,
	);
}

const SEND = "An Home Assistant senden";

function sendButton() {
	return screen.getByRole("button", {
		name: /Home Assistant senden|Sende|Gesendet/,
	});
}

function sendCalls() {
	return calls.filter((c) => c.url.endsWith("/senden"));
}

describe("ShoppingListDialog send to Home Assistant (issue 023)", () => {
	it("shows no send button when homeAssistant is false", async () => {
		targetsResponse = () => json({ homeAssistant: false });
		renderDialog();
		await waitFor(() => expect(calls.length).toBeGreaterThan(0));
		await new Promise((r) => setTimeout(r, 20));
		expect(screen.queryByRole("button", { name: SEND })).toBeNull();
	});

	it("shows no send button when the targets request fails, copy still works", async () => {
		targetsResponse = () => json({ error: "x" }, 500);
		renderDialog();
		await waitFor(() => expect(calls.length).toBeGreaterThan(0));
		await new Promise((r) => setTimeout(r, 20));
		expect(screen.queryByRole("button", { name: SEND })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: /^Kopieren/ }));
		expect(writeText).toHaveBeenCalled();
	});

	it("shows no send button when the targets request rejects", async () => {
		targetsResponse = () => Promise.reject(new Error("offline"));
		renderDialog();
		await waitFor(() => expect(calls.length).toBeGreaterThan(0));
		await new Promise((r) => setTimeout(r, 20));
		expect(screen.queryByRole("button", { name: SEND })).toBeNull();
	});

	it("sends exactly the ticked ingredients in the contract format", async () => {
		renderDialog();
		await screen.findByRole("button", { name: SEND });
		fireEvent.click(screen.getByRole("checkbox", { name: /Salz/ }));
		fireEvent.click(screen.getByRole("button", { name: SEND }));
		await screen.findByText("Gesendet (3)");
		expect(sendCalls()).toHaveLength(1);
		const { url, init } = sendCalls()[0];
		expect(url).toBe("/api/einkaufsliste/senden");
		expect(init?.method).toBe("POST");
		expect(JSON.parse(init?.body as string)).toEqual({
			eintraege: [{ name: "Mehl", menge: "1300 g" }, { name: "Pfeffer" }],
		});
		expect(init?.body as string).not.toContain('menge":""');
	});

	it("shows the count and locks after success; changing the selection unlocks", async () => {
		renderDialog();
		await screen.findByRole("button", { name: SEND });
		fireEvent.click(sendButton());
		const done = await screen.findByText("Gesendet (3)");
		expect(done).toHaveProperty("disabled", true);
		fireEvent.click(done);
		expect(sendCalls()).toHaveLength(1);
		fireEvent.click(screen.getByRole("checkbox", { name: /Salz/ }));
		expect(sendButton().textContent).toBe(SEND);
		expect(sendButton()).toHaveProperty("disabled", false);
	});

	it("is locked and labelled while sending", async () => {
		let release: (r: Response) => void = () => {};
		sendResponse = () =>
			new Promise<Response>((resolve) => {
				release = resolve;
			});
		renderDialog();
		await screen.findByRole("button", { name: SEND });
		fireEvent.click(sendButton());
		const busy = await screen.findByText("Sende …");
		expect(busy).toHaveProperty("disabled", true);
		fireEvent.click(busy);
		expect(sendCalls()).toHaveLength(1);
		release(new Response(JSON.stringify({ gesendet: 3 }), { status: 200 }));
		await screen.findByText("Gesendet (3)");
	});

	it("shows an alert on failure, keeps copying usable and allows resending", async () => {
		sendResponse = () => json({ error: "x" }, 502);
		renderDialog();
		await screen.findByRole("button", { name: SEND });
		fireEvent.click(sendButton());
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toBe(
			"Senden fehlgeschlagen. Kopieren funktioniert weiter.",
		);
		const copy = screen.getByRole("button", { name: /^Kopieren/ });
		expect(copy).toHaveProperty("disabled", false);
		fireEvent.click(copy);
		expect(writeText).toHaveBeenCalledWith(
			"Mehl, 1300 g\nSalz, 2 TL + etwas\nPfeffer",
		);
		expect(sendButton()).toHaveProperty("disabled", false);
		sendResponse = () => json({ gesendet: 3 });
		fireEvent.click(sendButton());
		await screen.findByText("Gesendet (3)");
		expect(sendCalls()).toHaveLength(2);
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("disables the send button without selection", async () => {
		renderDialog();
		await screen.findByRole("button", { name: SEND });
		for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
		expect(sendButton()).toHaveProperty("disabled", true);
		expect(sendCalls()).toHaveLength(0);
	});
});

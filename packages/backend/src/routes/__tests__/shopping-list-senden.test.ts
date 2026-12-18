import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createShoppingListRouter } from "../shopping-list.js";

interface Received {
	method?: string;
	contentType?: string;
	body: string;
}

type Behavior = "ok" | "error" | "hang";

let servers: http.Server[] = [];

async function startWebhook(behavior: Behavior = "ok") {
	const received: Received[] = [];
	const server = http.createServer((req, res) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			received.push({
				method: req.method,
				contentType: req.headers["content-type"],
				body,
			});
			if (behavior === "hang") return;
			res.statusCode = behavior === "ok" ? 200 : 500;
			res.end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	servers.push(server);
	const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
	return { server, url, received };
}

function buildApp(webhookUrl: string | undefined, timeoutMs?: number) {
	const app = express();
	app.use(express.json());
	app.use(
		"/api/einkaufsliste",
		createShoppingListRouter("/nonexistent", { webhookUrl, timeoutMs }),
	);
	return app;
}

afterEach(async () => {
	for (const server of servers) {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
	servers = [];
});

describe("GET /api/einkaufsliste/ziele", () => {
	it("reports homeAssistant true with a URL", async () => {
		const res = await request(buildApp("http://127.0.0.1:1/x")).get(
			"/api/einkaufsliste/ziele",
		);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ homeAssistant: true });
	});

	it("reports false when unset, empty or blank, and never exposes the URL", async () => {
		for (const url of [undefined, "", "   "]) {
			const res = await request(buildApp(url)).get("/api/einkaufsliste/ziele");
			expect(res.body).toEqual({ homeAssistant: false });
		}
		const withUrl = await request(buildApp("http://127.0.0.1:1/geheim")).get(
			"/api/einkaufsliste/ziele",
		);
		expect(JSON.stringify(withUrl.body)).not.toContain("geheim");
	});
});

describe("POST /api/einkaufsliste/senden", () => {
	it("forwards trimmed entries to the webhook and returns the count", async () => {
		const hook = await startWebhook("ok");
		const res = await request(buildApp(hook.url))
			.post("/api/einkaufsliste/senden")
			.send({
				eintraege: [
					{ name: "  Mehl ", menge: " 1300 g " },
					{ name: "Salz" },
					{ name: "Pfeffer", menge: "" },
					{ name: "Zucker", menge: "   " },
				],
			});
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ gesendet: 4 });
		expect(hook.received).toHaveLength(1);
		expect(hook.received[0].method).toBe("POST");
		expect(hook.received[0].contentType).toContain("application/json");
		expect(hook.received[0].body).toBe(
			'{"eintraege":[{"name":"Mehl","menge":"1300 g"},{"name":"Salz"},{"name":"Pfeffer"},{"name":"Zucker"}]}',
		);
	});

	it("answers 503 without any network call when no URL is configured", async () => {
		const hook = await startWebhook("ok");
		for (const url of [undefined, ""]) {
			const res = await request(buildApp(url))
				.post("/api/einkaufsliste/senden")
				.send({ eintraege: [{ name: "Mehl" }] });
			expect(res.status).toBe(503);
			expect(res.body.error).toBeTypeOf("string");
		}
		expect(hook.received).toHaveLength(0);
	});

	it("answers 502 when the webhook replies non-2xx, without leaking the URL", async () => {
		const hook = await startWebhook("error");
		const res = await request(buildApp(hook.url))
			.post("/api/einkaufsliste/senden")
			.send({ eintraege: [{ name: "Mehl" }] });
		expect(res.status).toBe(502);
		expect(JSON.stringify(res.body)).not.toContain(hook.url);
		expect(JSON.stringify(res.body)).not.toContain("127.0.0.1");
	});

	it("answers 502 when the webhook is unreachable, without leaking the URL", async () => {
		const hook = await startWebhook("ok");
		hook.server.closeAllConnections();
		await new Promise<void>((resolve) => hook.server.close(() => resolve()));
		const res = await request(buildApp(hook.url))
			.post("/api/einkaufsliste/senden")
			.send({ eintraege: [{ name: "Mehl" }] });
		expect(res.status).toBe(502);
		expect(JSON.stringify(res.body)).not.toContain(hook.url);
		expect(JSON.stringify(res.body)).not.toContain("127.0.0.1");
	});

	it("answers 502 after the timeout when the webhook never replies", async () => {
		const hook = await startWebhook("hang");
		const started = Date.now();
		const res = await request(buildApp(hook.url, 200))
			.post("/api/einkaufsliste/senden")
			.send({ eintraege: [{ name: "Mehl" }] });
		expect(res.status).toBe(502);
		expect(Date.now() - started).toBeLessThan(2000);
		expect(hook.received).toHaveLength(1);
		expect(JSON.stringify(res.body)).not.toContain(hook.url);
	});

	it("accepts exactly 200 entries and names of exactly 200 characters", async () => {
		const hook = await startWebhook("ok");
		const eintraege = Array.from({ length: 200 }, (_, i) => ({
			name: i === 0 ? "a".repeat(200) : `Zutat ${i}`,
			menge: i === 0 ? "b".repeat(200) : undefined,
		}));
		const res = await request(buildApp(hook.url))
			.post("/api/einkaufsliste/senden")
			.send({ eintraege });
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ gesendet: 200 });
	});

	const invalid: Record<string, unknown> = {
		"empty list": { eintraege: [] },
		"missing list": {},
		"empty name": { eintraege: [{ name: "" }] },
		"blank name": { eintraege: [{ name: "   " }] },
		"201 entries": {
			eintraege: Array.from({ length: 201 }, (_, i) => ({ name: `Z${i}` })),
		},
		"name too long": { eintraege: [{ name: "a".repeat(201) }] },
		"menge too long": { eintraege: [{ name: "Mehl", menge: "b".repeat(201) }] },
	};

	for (const [label, body] of Object.entries(invalid)) {
		it(`answers 400 and sends nothing for ${label}`, async () => {
			const hook = await startWebhook("ok");
			const res = await request(buildApp(hook.url))
				.post("/api/einkaufsliste/senden")
				.send(body as object);
			expect(res.status).toBe(400);
			expect(hook.received).toHaveLength(0);
		});
	}

	it("keeps POST / working next to /senden", async () => {
		const res = await request(buildApp("http://127.0.0.1:1/x"))
			.post("/api/einkaufsliste")
			.send({ slugs: [] });
		expect(res.status).not.toBe(404);
	});
});

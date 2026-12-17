import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDatabase } from "../../nutrition/bls.js";
import { createNutritionRouter } from "../nutrition.js";

describe("nutrition routes", () => {
	let app: express.Express;
	let tempDir: string;

	beforeEach(async () => {
		tempDir = await mkdtemp(path.join(tmpdir(), "wwe-nutrition-test-"));
		app = express();
		app.use(express.json());
		app.use("/api/naehrwerte", createNutritionRouter(tempDir));

		// Create a test recipe
		await writeFile(
			path.join(tempDir, "Test Rezept.cook"),
			">> servings: 2\n\n@Hackfleisch{500%g} anbraten. @Zwiebeln{2%Stück} hacken.",
		);

		// Create test BLS database
		const db = new DatabaseSync(path.join(tempDir, "bls.sqlite"));
		db.exec(`
			CREATE TABLE foods (
				code TEXT PRIMARY KEY,
				name_de TEXT NOT NULL,
				name_en TEXT
			);
			CREATE TABLE nutrient_definitions (
				code TEXT PRIMARY KEY,
				name_de TEXT NOT NULL,
				unit TEXT NOT NULL
			);
			CREATE TABLE nutrient_values (
				food_code TEXT NOT NULL,
				nutrient_code TEXT NOT NULL,
				value REAL NOT NULL,
				PRIMARY KEY (food_code, nutrient_code)
			);

			INSERT INTO foods VALUES ('U010100', 'Rind Hackfleisch, roh', 'Beef mince, raw');
			INSERT INTO foods VALUES ('G480100', 'Speisezwiebel roh', 'Onion raw');

			INSERT INTO nutrient_definitions VALUES ('ENERCC', 'Energie (Kilokalorien)', 'kcal');
			INSERT INTO nutrient_definitions VALUES ('PROT625', 'Protein', 'g');
			INSERT INTO nutrient_definitions VALUES ('FAT', 'Fett', 'g');

			INSERT INTO nutrient_values VALUES ('U010100', 'ENERCC', 224);
			INSERT INTO nutrient_values VALUES ('U010100', 'PROT625', 19.1);
			INSERT INTO nutrient_values VALUES ('U010100', 'FAT', 16.4);
			INSERT INTO nutrient_values VALUES ('G480100', 'ENERCC', 28);
			INSERT INTO nutrient_values VALUES ('G480100', 'PROT625', 1.2);
			INSERT INTO nutrient_values VALUES ('G480100', 'FAT', 0.3);
		`);
		db.close();

		// Create mapping
		await writeFile(
			path.join(tempDir, "naehrwerte-mapping.json"),
			JSON.stringify({
				Hackfleisch: { code: "U010100" },
				Zwiebeln: { code: "G480100", gramsPer: { Stück: 150 } },
			}),
		);

		// Create nutrient config
		await writeFile(
			path.join(tempDir, "naehrwerte.json"),
			JSON.stringify({ nutrients: ["ENERCC", "PROT625", "FAT"] }),
		);
	});

	afterEach(async () => {
		closeDatabase();
		await rm(tempDir, { recursive: true });
	});

	it("GET /:slug returns nutritional data", async () => {
		const res = await request(app).get("/api/naehrwerte/Test%20Rezept");
		expect(res.status).toBe(200);
		expect(res.body.servings).toBe(2);
		expect(res.body.coverage).toBe(1);
		expect(res.body.ingredients).toHaveLength(2);
		expect(res.body.total).toHaveLength(3);
		expect(res.body.perServing).toHaveLength(3);
	});

	it("calculates correct total values", async () => {
		const res = await request(app).get("/api/naehrwerte/Test%20Rezept");
		// Hackfleisch 500g: 224*5=1120 kcal, Zwiebeln 2*150g=300g: 28*3=84 kcal
		// Total: 1204 kcal
		const totalEnergy = res.body.total.find(
			(n: { code: string }) => n.code === "ENERCC",
		);
		expect(totalEnergy.value).toBeCloseTo(1204, 0);
		expect(totalEnergy.unit).toBe("kcal");
	});

	it("calculates per-serving values", async () => {
		const res = await request(app).get("/api/naehrwerte/Test%20Rezept");
		// Total 1204 kcal / 2 servings = 602
		const perServingEnergy = res.body.perServing.find(
			(n: { code: string }) => n.code === "ENERCC",
		);
		expect(perServingEnergy.value).toBeCloseTo(602, 0);
	});

	it("respects servings query parameter", async () => {
		const res = await request(app).get(
			"/api/naehrwerte/Test%20Rezept?servings=4",
		);
		expect(res.body.servings).toBe(4);
		// Total stays the same but per-serving halves
		const perServingEnergy = res.body.perServing.find(
			(n: { code: string }) => n.code === "ENERCC",
		);
		expect(perServingEnergy.value).toBeCloseTo(301, 0);
	});

	it("returns 404 for unknown recipe", async () => {
		const res = await request(app).get("/api/naehrwerte/Nicht%20Vorhanden");
		expect(res.status).toBe(404);
	});

	it("handles unmapped ingredients gracefully", async () => {
		// Recipe with unmapped ingredient
		await writeFile(
			path.join(tempDir, "Unknown.cook"),
			">> servings: 1\n\n@Geheimzutat{100%g} rühren.",
		);

		const res = await request(app).get("/api/naehrwerte/Unknown");
		expect(res.status).toBe(200);
		expect(res.body.coverage).toBe(0);
		expect(res.body.ingredients[0].matched).toBe(false);
	});

	describe("coverage without amounts", () => {
		it("leaves ingredients without amount out of the coverage", async () => {
			await writeFile(
				path.join(tempDir, "Gewuerzt.cook"),
				">> servings: 1\n\n@Hackfleisch{500%g} mit @Salz{} und @Oregano{} würzen.",
			);
			const res = await request(app).get("/api/naehrwerte/Gewuerzt");
			expect(res.body.coverage).toBe(1);
			expect(res.body.ingredients).toHaveLength(3);
		});

		it("still counts an ingredient with amount that has no mapping", async () => {
			await writeFile(
				path.join(tempDir, "Halb.cook"),
				">> servings: 1\n\n@Hackfleisch{500%g} mit @Geheimzutat{100%g} und @Salz{}.",
			);
			const res = await request(app).get("/api/naehrwerte/Halb");
			expect(res.body.coverage).toBe(0.5);
		});

		it("reports 0 when no ingredient has an amount", async () => {
			await writeFile(
				path.join(tempDir, "Nur Gewuerz.cook"),
				">> servings: 1\n\n@Salz{} und @Pfeffer{}.",
			);
			const res = await request(app).get("/api/naehrwerte/Nur%20Gewuerz");
			expect(res.status).toBe(200);
			expect(res.body.coverage).toBe(0);
		});
	});

	it("works without mapping file", async () => {
		const { unlink } = await import("node:fs/promises");
		await unlink(path.join(tempDir, "naehrwerte-mapping.json"));

		const res = await request(app).get("/api/naehrwerte/Test%20Rezept");
		expect(res.status).toBe(200);
		expect(res.body.coverage).toBe(0);
	});

	describe("synonyms (issue 022)", () => {
		const energyOf = (body: { total: { code: string; value: number }[] }) =>
			body.total.find((n) => n.code === "ENERCC")?.value;

		beforeEach(async () => {
			await writeFile(
				path.join(tempDir, "synonyme.json"),
				JSON.stringify([["Zwiebeln", "Zwiebel"]]),
			);
			await writeFile(
				path.join(tempDir, "Synonym Rezept.cook"),
				">> servings: 2\n\n@Hackfleisch{500%g} anbraten. @Zwiebel{2%Stück} hacken.",
			);
		});

		it("resolves an ingredient through its synonym like the canonical name", async () => {
			const canonical = await request(app).get("/api/naehrwerte/Test%20Rezept");
			const synonym = await request(app).get(
				"/api/naehrwerte/Synonym%20Rezept",
			);

			expect(synonym.status).toBe(200);
			expect(synonym.body.coverage).toBe(1);
			const zwiebel = synonym.body.ingredients.find(
				(i: { name: string }) => i.name === "Zwiebel",
			);
			expect(zwiebel).toMatchObject({
				matched: true,
				blsCode: "G480100",
				grams: 300,
			});
			expect(energyOf(synonym.body)).toBeCloseTo(1204, 0);
			expect(energyOf(synonym.body)).toBe(energyOf(canonical.body));
		});

		it("lets no ingredient fall through both calculation and suggestions", async () => {
			const calc = await request(app).get("/api/naehrwerte/Synonym%20Rezept");
			const sugg = await request(app).get(
				"/api/naehrwerte/Synonym%20Rezept/suggestions",
			);

			const suggested = new Set(
				sugg.body.map((s: { ingredient: string }) => s.ingredient),
			);
			for (const ing of calc.body.ingredients) {
				expect(
					ing.matched || suggested.has(ing.name),
					`${ing.name} is neither matched nor suggested`,
				).toBe(true);
			}
			// Resolved through its synonym, so it needs no suggestion.
			expect(suggested.has("Zwiebel")).toBe(false);
		});

		it("picks up an edited synonyme.json without a restart", async () => {
			const before = await request(app).get("/api/naehrwerte/Synonym%20Rezept");
			expect(before.body.coverage).toBe(1);

			await writeFile(path.join(tempDir, "synonyme.json"), JSON.stringify([]));

			const after = await request(app).get("/api/naehrwerte/Synonym%20Rezept");
			expect(after.body.coverage).toBe(0.5);
		});
	});

	describe("GET /:slug/suggestions", () => {
		it("returns suggestions for unmapped ingredients", async () => {
			const res = await request(app).get(
				"/api/naehrwerte/Test%20Rezept/suggestions",
			);
			expect(res.status).toBe(200);

			expect(res.body).toBeInstanceOf(Array);
			if (res.body.length > 0) {
				expect(res.body[0]).toHaveProperty("ingredient");
				expect(res.body[0]).toHaveProperty("suggestions");
				expect(res.body[0]).toHaveProperty("units");
			}
		});

		it("returns 404 for non-existent recipe", async () => {
			const res = await request(app).get(
				"/api/naehrwerte/nonexistent/suggestions",
			);
			expect(res.status).toBe(404);
		});

		it("returns 503 when BLS database not available", async () => {
			// Remove BLS database
			const { unlink } = await import("node:fs/promises");
			await unlink(path.join(tempDir, "bls.sqlite"));

			const res = await request(app).get(
				"/api/naehrwerte/Test%20Rezept/suggestions",
			);
			expect(res.status).toBe(503);
			expect(res.body).toHaveProperty("error");
		});
	});

	describe("POST /mapping", () => {
		it("creates new mapping", async () => {
			const { readFile } = await import("node:fs/promises");

			const response = await request(app)
				.post("/api/naehrwerte/mapping")
				.send({
					ingredientName: "Paprika",
					blsCode: "G480100",
				})
				.expect(200);

			expect(response.body).toHaveProperty("success", true);

			const content = await readFile(
				path.join(tempDir, "naehrwerte-mapping.json"),
				"utf-8",
			);
			const mapping = JSON.parse(content);
			expect(mapping.Paprika).toEqual({ code: "G480100" });
		});

		it("adds mapping with gramsPer", async () => {
			const { readFile } = await import("node:fs/promises");

			await request(app)
				.post("/api/naehrwerte/mapping")
				.send({
					ingredientName: "Zwiebel",
					blsCode: "G480200",
					gramsPer: { Stueck: 150 },
				})
				.expect(200);

			const content = await readFile(
				path.join(tempDir, "naehrwerte-mapping.json"),
				"utf-8",
			);
			const mapping = JSON.parse(content);
			expect(mapping.Zwiebel).toEqual({
				code: "G480200",
				gramsPer: { Stueck: 150 },
			});
		});

		it("sorts mappings alphabetically", async () => {
			const { readFile } = await import("node:fs/promises");

			await request(app)
				.post("/api/naehrwerte/mapping")
				.send({
					ingredientName: "Apfel",
					blsCode: "O100",
				})
				.expect(200);

			const content = await readFile(
				path.join(tempDir, "naehrwerte-mapping.json"),
				"utf-8",
			);
			const keys = Object.keys(JSON.parse(content));
			expect(keys).toEqual(["Apfel", "Hackfleisch", "Zwiebeln"]);
		});

		it("validates request body", async () => {
			await request(app)
				.post("/api/naehrwerte/mapping")
				.send({ ingredientName: "" })
				.expect(400);
		});
	});
});

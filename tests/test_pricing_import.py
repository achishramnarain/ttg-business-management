import json
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CATALOGUE_PATH = ROOT / "src" / "data" / "pricing-workbook.json"


class PricingWorkbookImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workbook = json.loads(CATALOGUE_PATH.read_text(encoding="utf-8"))
        cls.catalogue = cls.workbook["catalogue"]

    def test_import_audits_every_populated_source_row_and_merged_range(self):
        self.assertEqual(
            [sheet["name"] for sheet in self.workbook["sheets"]],
            ["EXT PRICING", "AXX PRICING", "ERIC FIBRE", "CLEAR ACCESS"],
        )
        self.assertEqual(self.workbook["sheets"][-1]["mergedRanges"], ["A1:B2"])
        self.assertEqual(sum(len(sheet["rows"]) for sheet in self.workbook["sheets"]), 403)
        self.assertEqual(len(self.workbook["rowAudit"]), 403)
        self.assertEqual(self.workbook["unmappedPriceRows"], [])
        self.assertTrue(self.workbook["pricingContextRows"])
        self.assertTrue(
            all(
                item["cell"] in {
                    cell["address"]
                    for row in next(
                        sheet for sheet in self.workbook["sheets"] if sheet["name"] == item["sheet"]
                    )["rows"]
                    if row["row"] == item["row"]
                    for cell in row["cells"].values()
                }
                for item in self.workbook["pricingContextRows"]
            )
        )
        self.assertTrue(
            all(
                any(
                    product["source"]["sheet"] == note["sheet"]
                    and any(
                        context["row"] == note["row"]
                        and note["cell"].rstrip("0123456789") in context["cells"]
                        for context in product["source"]["contextNotes"]
                    )
                    for product in self.catalogue
                )
                for note in self.workbook["pricingContextRows"]
            )
        )
        self.assertEqual(
            {entry["disposition"] for entry in self.workbook["rowAudit"]},
            {
                "catalogue_offer",
                "table_header",
                "section_or_title",
                "pricing_context",
                "context_note",
            },
        )
        for sheet in self.workbook["sheets"]:
            audited_rows = [
                row for row in self.workbook["rowAudit"] if row["sheet"] == sheet["name"]
            ]
            self.assertEqual(
                [row["row"] for row in audited_rows],
                [row["row"] for row in sheet["rows"]],
            )
            for audit in audited_rows:
                source_row = next(row for row in sheet["rows"] if row["row"] == audit["row"])
                self.assertEqual(
                    audit["sourceCells"],
                    [cell["address"] for cell in source_row["cells"].values()],
                )

    def test_catalogue_contains_only_product_rows_with_source_provenance(self):
        self.assertEqual(len(self.catalogue), 294)
        self.assertEqual(
            {
                sheet["name"]: sum(
                    item["source"]["sheet"] == sheet["name"] for item in self.catalogue
                )
                for sheet in self.workbook["sheets"]
            },
            {
                "EXT PRICING": 28,
                "AXX PRICING": 32,
                "ERIC FIBRE": 64,
                "CLEAR ACCESS": 170,
            },
        )
        for product in self.catalogue:
            with self.subTest(product=product["id"]):
                source = product["source"]
                self.assertIn(
                    source["sheet"], {sheet["name"] for sheet in self.workbook["sheets"]}
                )
                self.assertGreater(source["row"], 0)
                self.assertTrue(source["sectionHeading"])
                self.assertTrue(source["cells"])
                self.assertTrue(all(cell["address"] for cell in source["cells"].values()))
                self.assertFalse(re.search(r"\btable\s*\d+\b", product["name"], re.IGNORECASE))
                self.assertNotEqual(product["name"].strip().casefold(), "pricing")

    def test_formulas_ambiguities_commission_and_wholesale_are_not_guessed(self):
        formulas = [
            cell
            for sheet in self.workbook["sheets"]
            for row in sheet["rows"]
            for cell in row["cells"].values()
            if cell["formula"]
        ]
        self.assertEqual(len(formulas), 10)
        self.assertEqual(len(self.workbook["ambiguities"]), 48)
        self.assertTrue(
            any(
                price["classification"] == "ambiguous"
                for product in self.catalogue
                for price in product["prices"]
            )
        )
        commission_prices = [
            price
            for product in self.catalogue
            for price in product["prices"]
            if price["kind"] == "commission"
        ]
        self.assertTrue(commission_prices)
        self.assertTrue(
            all(
                price["classification"] == "commission" and not price["quotableReference"]
                for price in commission_prices
            )
        )
        eric_prices = [
            price
            for product in self.catalogue
            if product["source"]["sheet"] == "ERIC FIBRE"
            for price in product["prices"]
        ]
        self.assertTrue(eric_prices)
        self.assertTrue(
            all(
                price["classification"] in ("wholesale_partner_cost", "ambiguous")
                for price in eric_prices
            )
        )

    def test_side_by_side_tables_do_not_leak_neighbor_cells_or_price_basis(self):
        openserve_ftth = next(
            item
            for item in self.catalogue
            if item["source"]["sheet"] == "AXX PRICING"
            and item["source"]["row"] == 9
            and item["service"].endswith("FTTH)")
        )
        openserve_fttb = next(
            item
            for item in self.catalogue
            if item["source"]["sheet"] == "AXX PRICING"
            and item["source"]["row"] == 9
            and item["service"].endswith("FTTB)")
        )
        self.assertEqual(set(openserve_ftth["source"]["cells"]), {"A", "B"})
        self.assertEqual(set(openserve_fttb["source"]["cells"]), {"D", "E", "F"})

        hosted = next(
            item
            for item in self.catalogue
            if item["source"]["sheet"] == "AXX PRICING" and item["source"]["row"] == 22
        )
        self.assertEqual(hosted["prices"][1]["kind"], "once_off")

        uncapped = [
            item
            for item in self.catalogue
            if item["source"]["sheet"] == "AXX PRICING"
            and item["service"] == "Uncapped calling"
        ]
        self.assertEqual(len(uncapped), 6)
        self.assertTrue(all(item["prices"][0]["classification"] == "ambiguous" for item in uncapped))
        self.assertTrue(all(item["prices"][0]["kind"] == "reference" for item in uncapped))
        for item in uncapped:
            price = item["prices"][0]
            self.assertFalse(price["quotableReference"])
            self.assertIn("basis", price["reviewReason"])
            self.assertTrue(
                any(
                    ambiguity["cell"] == price["cell"]
                    for ambiguity in self.workbook["ambiguities"]
                )
            )

    def test_runtime_readiness_migration_checks_rls_relations_and_refreshes_api_cache(self):
        migration = (
            ROOT / "supabase" / "migrations" / "0005_runtime_readiness.sql"
        ).read_text(encoding="utf-8").lower()
        self.assertIn("ttg_runtime_status()", migration)
        self.assertIn("relrowsecurity", migration)
        self.assertIn("quotation_items", migration)
        self.assertIn("tasks", migration)
        self.assertIn("has_table_privilege('authenticated'", migration)
        self.assertIn("grant select, insert, update, delete", migration)
        self.assertIn("notify pgrst, 'reload schema'", migration)
        self.assertIn("has_table_privilege('authenticated'", migration)

        auth_source = (ROOT / "src" / "lib" / "auth.ts").read_text(encoding="utf-8")
        self.assertIn("supabase.auth.getUser()", auth_source)
        self.assertNotIn("ensureSupabaseRuntime(supabase)", auth_source)

        readiness_source = (
            ROOT / "src" / "lib" / "runtime-readiness.ts"
        ).read_text(encoding="utf-8")
        self.assertIn("ttg_runtime_status", readiness_source)
        self.assertIn("PGRST205", readiness_source)
        self.assertIn("PGRST200", readiness_source)

        setup_page = (
            ROOT / "src" / "app" / "setup" / "page.tsx"
        ).read_text(encoding="utf-8")
        self.assertIn("runtime?.ready", setup_page)
        self.assertIn("validIssue === 'profile'", setup_page)
        self.assertIn("!runtime?.ready || issue", setup_page)

        application_page = (
            ROOT / "src" / "app" / "sales" / "applications" / "page.tsx"
        ).read_text(encoding="utf-8")
        self.assertIn("relationUnavailable", application_page)
        self.assertIn("buildQuery(false)", application_page)


if __name__ == "__main__":
    unittest.main()

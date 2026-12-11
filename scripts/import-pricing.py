#!/usr/bin/env python3
"""Import the TTG workbook's real product tables without treating headings as products."""

import argparse
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
NS = {"m": MAIN_NS, "r": REL_NS}
CLEAR_ACCESS_SECTIONS = {
    4, 14, 24, 33, 43, 55, 65, 75, 87, 100, 107, 126, 136, 152, 164, 184, 204, 225, 244, 263
}


def column_name(cell_ref: str) -> str:
    match = re.match(r"[A-Z]+", cell_ref)
    if not match:
        raise ValueError(f"Invalid spreadsheet cell reference: {cell_ref}")
    return match.group(0)


def read_cell(cell: ET.Element, shared_strings: list[str]) -> dict:
    kind = cell.attrib.get("t", "n")
    raw_value = cell.find(f"{{{MAIN_NS}}}v")
    formula_node = cell.find(f"{{{MAIN_NS}}}f")
    raw = raw_value.text if raw_value is not None else None
    formula = formula_node.text if formula_node is not None else None
    if kind == "inlineStr":
        value = "".join(text.text or "" for text in cell.findall(f".//{{{MAIN_NS}}}t"))
        raw = value
    elif raw is None:
        value = None
    elif kind == "s":
        value = shared_strings[int(raw)]
    elif kind == "b":
        value = raw == "1"
    elif kind in ("str", "e"):
        value = raw
    else:
        try:
            numeric = float(raw)
            value = int(numeric) if numeric.is_integer() else numeric
        except ValueError:
            value = raw
    workbook_value = raw
    if kind in ("s", "inlineStr"):
        workbook_value = value
    return {
        "address": cell.attrib["r"],
        "value": value,
        "rawValue": workbook_value,
        "rawWorkbookValue": raw,
        "formula": formula,
        "cellType": kind,
        "styleIndex": int(cell.attrib["s"]) if cell.attrib.get("s") else None,
    }


def visible_value(cell: dict | None) -> str:
    if not cell or cell["value"] is None:
        return ""
    return str(cell["value"]).strip()


def price_kind(label: str) -> str:
    value = label.casefold()
    if "commission" in value or "comission" in value:
        return "commission"
    if "installation" in value or re.search(r"once[\s-]*off", value) or "nrc" in value or "non recurring" in value:
        return "once_off"
    if "cash" in value or "capital" in value:
        return "cash"
    if "month to month" in value or "month-to-month" in value:
        return "monthly"
    if "term" in value:
        return "contract_term"
    if re.fullmatch(r"\s*\d+\s*month(?:s)?\s*", value):
        return "monthly"
    if "monthly" in value or "rental" in value or "mrc" in value or "recurring" in value:
        return "monthly"
    return "reference"


def category_for(heading: str, product: str) -> str:
    context = f"{heading} {product}".casefold()
    if any(token in context for token in ("printer", "duplicator", "comcolour")):
        return "Print & document"
    if any(token in context for token in ("cctv", "camera")):
        return "Security"
    if any(token in context for token in ("telephone", "extension", "voip", "sip", "pbx", "calling")):
        return "Voice & telephony"
    if any(token in context for token in ("advisory", "subscription", "enterprise")):
        return "Advisory"
    if any(token in context for token in ("5g", "fibre", "broadband", "gpon", "ftth", "fttb", "network", "wan")):
        return "Connectivity"
    return "Other services"


def create_catalog(workbook: dict) -> list[dict]:
    catalogue = []
    ambiguities = workbook["ambiguities"]

    def add_product(sheet: str, row: int, category: str, heading: str, name: str,
                    source_cells: dict, price_columns: list[tuple[str, str]],
                    attributes: dict | None = None, context_notes: list[dict] | None = None,
                    price_class: str = "retail") -> None:
        name = name.strip()
        if not name or not any(source_cells.values()):
            return
        prices = []
        for column, header in price_columns:
            cell = source_cells.get(column)
            if not cell or cell["value"] in ("", None):
                continue
            kind = price_kind(header)
            raw_value = cell["value"]
            missing_price_basis = kind == "reference" and header.strip().casefold() == "price"
            ambiguous = isinstance(raw_value, str) and (
                re.search(r"\b(?:POA|N/?A)\b", raw_value, re.IGNORECASE)
                or re.search(r"R\s*[\d,.\s]+\+", raw_value, re.IGNORECASE)
                or re.search(r"R\s*\d[\d,]*,\d{2}\b", raw_value, re.IGNORECASE)
            )
            price = {
                "label": header,
                "kind": kind,
                "cell": cell["address"],
                "value": cell["value"],
                "rawValue": cell["rawValue"],
                "formula": cell["formula"],
                "amount": cell["value"] if isinstance(cell["value"], (int, float)) else None,
                "classification": (
                    "commission" if kind == "commission"
                    else "ambiguous" if ambiguous or missing_price_basis
                    else price_class
                ),
                "reviewReason": (
                    "The source column is labelled Price without specifying monthly or once-off basis."
                    if missing_price_basis
                    else "The source value is not a clear numeric price."
                    if ambiguous
                    else None
                ),
                "quotableReference": (
                    price_class == "retail"
                    and kind != "commission"
                    and not ambiguous
                    and not missing_price_basis
                ),
            }
            prices.append(price)
            if missing_price_basis:
                ambiguities.append({
                    "sheet": sheet,
                    "row": row,
                    "column": column,
                    "cell": cell["address"],
                    "value": visible_value(cell),
                    "reason": "The source column is labelled Price without specifying monthly or once-off basis.",
                })
        if not prices:
            return
        product_category = category or category_for(heading, name)
        source = {
            "sheet": sheet,
            "row": row,
            "sectionHeading": heading.strip(),
            "cells": source_cells,
            "contextNotes": context_notes or [],
        }
        source_id = f"{sheet}::{row}::{len(catalogue) + 1}"
        catalogue.append({
            "id": source_id,
            "name": name,
            "category": product_category,
            "service": heading.strip(),
            "source": source,
            "attributes": attributes or {},
            "prices": prices,
            "priceClass": price_class,
        })

    sheets = {sheet["name"]: sheet for sheet in workbook["sheets"]}

    # EXT PRICING: row 2 is the real price-column header. Single-cell A rows are
    # section headings, not products. H is agent commission, never quote price.
    sheet = sheets["EXT PRICING"]
    heading = "EXT PRICING"
    price_headers = {column: visible_value(cell) for column, cell in sheet["rowsByNumber"][2]["cells"].items()}
    for row in sheet["rows"]:
        cells = row["cells"]
        if row["row"] == 2:
            continue
        product_name = visible_value(cells.get("A"))
        populated_prices = [column for column in "BCDEFGH" if cells.get(column) and cells[column]["value"] not in (None, "")]
        if product_name and not populated_prices and len([c for c in cells.values() if c["value"] not in (None, "")]) == 1:
            heading = product_name
            continue
        if not product_name or not populated_prices:
            continue
        add_product(
            "EXT PRICING", row["row"], category_for(heading, product_name), heading, product_name,
            cells, [(column, price_headers.get(column, f"Column {column}")) for column in populated_prices],
        )

    # AXX PRICING is a collection of separate side-by-side tables. These row
    # ranges come from their actual visible headers, not generic row heuristics.
    sheet = sheets["AXX PRICING"]
    by_row = sheet["rowsByNumber"]
    for row_number in range(2, 7):
        cells = by_row[row_number]["cells"]
        add_product("AXX PRICING", row_number, "Connectivity", "MTN/Vodacom 5G",
                    visible_value(cells.get("B")),
                    {column: cells[column] for column in ("A", "B") if column in cells},
                    [("A", "Monthly")],
                    {"devicePlan": visible_value(cells.get("B")), "fup": visible_value(by_row[1]["cells"].get("B"))})
    for row_number in range(9, 18):
        cells = by_row[row_number]["cells"]
        if cells.get("A") and cells.get("B"):
            add_product("AXX PRICING", row_number, "Connectivity", "Openserve Fibre (FTTH)",
                        visible_value(cells["B"]),
                        {column: cells[column] for column in ("A", "B") if column in cells},
                        [("A", "Monthly")],
                        {"speed": visible_value(cells["B"]), "accessType": "FTTH"})
        if cells.get("D") and cells.get("E"):
            add_product("AXX PRICING", row_number, "Connectivity", "Openserve Fibre (FTTB)",
                        visible_value(cells["E"]),
                        {column: cells[column] for column in ("D", "E", "F") if column in cells},
                        [("D", "Monthly"), *([("F", "Installation")] if cells.get("F") else [])],
                        {"speed": visible_value(cells["E"]), "accessType": "FTTB"})
    for header_row, start, end, table_heading in [
        (21, 22, 24, "Hosted extensions and TMS"),
        (26, 27, 28, "SIP Trunk PBX"),
        (30, 31, 31, "TTG VoIP data package"),
        (34, 35, 35, "Smartphone App"),
        (37, 38, 43, "Uncapped calling"),
    ]:
        headers = by_row[header_row]["cells"]
        heading = visible_value(headers.get("A"))
        if heading.casefold() == "product":
            heading = table_heading
        for row_number in range(start, end + 1):
            cells = by_row[row_number]["cells"]
            if not visible_value(cells.get("A")):
                continue
            if header_row == 37:
                product_name = visible_value(cells.get("A"))
                prices = [("B", visible_value(headers.get("B")))]
                attributes = {"additionalInfo": visible_value(cells.get("C"))}
                product_cells = {column: cells[column] for column in ("A", "B", "C") if column in cells}
            else:
                product_name = visible_value(cells.get("A"))
                prices = [
                    (column, visible_value(headers.get(column)))
                    for column in ("B", "C")
                    if headers.get(column)
                ]
                attributes = {}
                product_cells = {column: cells[column] for column in ("A", "B", "C") if column in cells}
            add_product("AXX PRICING", row_number, category_for(heading, product_name),
                        heading, product_name, product_cells, prices, attributes)

    # ERIC FIBRE contains explicit Description / Term / MRC / NRC tables.
    # Every MRC/NRC is wholesale partner cost, not customer-facing pricing.
    sheet = sheets["ERIC FIBRE"]
    heading = "Fibre Service"
    header = {}
    for row in sheet["rows"]:
        cells = row["cells"]
        row_text = [visible_value(cells.get(column)) for column in ("A", "B", "C", "D")]
        if row["row"] == 1:
            continue
        if visible_value(cells.get("A")) and not any(cells.get(column) for column in ("B", "C", "D")):
            title = visible_value(cells["A"])
            if title.lower() not in ("column1", "description"):
                heading = title
            continue
        if "description" in " ".join(row_text).casefold() and "mrc" in " ".join(row_text).casefold():
            header = {column: visible_value(cell) for column, cell in cells.items()}
            continue
        name = visible_value(cells.get("A"))
        if not name or not header or name.casefold().startswith("column"):
            continue
        if not any(cells.get(column) and cells[column]["value"] not in (None, "") for column in ("B", "C", "D")):
            continue
        add_product(
            "ERIC FIBRE", row["row"], "Connectivity", heading, name, cells,
            [(column, header.get(column, f"Column {column}")) for column in ("C", "D") if cells.get(column)],
            {"contractTerm": visible_value(cells.get("B"))},
            price_class="wholesale_partner_cost",
        )

    # CLEAR ACCESS uses a sequence of section title + context notes + actual
    # two-column tables. Only explicit Monthly / Once Off headers create prices.
    sheet = sheets["CLEAR ACCESS"]
    heading = "CLEAR ACCESS"
    context_notes = []
    header = None
    category_column = "A"
    for row in sheet["rows"]:
        row_number = row["row"]
        cells = row["cells"]
        title = visible_value(cells.get("A"))
        if row_number == 1:
            continue
        if row_number in CLEAR_ACCESS_SECTIONS:
            heading = title
            context_notes = []
            header = None
            continue
        values = {column: visible_value(cell) for column, cell in cells.items()}
        joined = " ".join(values.values())
        has_price_header = any(token in joined.casefold() for token in ("monthly", "once off fee", "once-off fee"))
        if has_price_header:
            header = values
            category_column = next(
                (column for column, value in values.items() if any(token in value.casefold() for token in ("mbps", "product", "description"))),
                "A",
            )
            continue
        if not header:
            if joined:
                context_notes.append({"row": row_number, "cells": cells})
            continue
        product_name = visible_value(cells.get(category_column))
        value_columns = [
            column for column in cells
            if column != category_column and cells[column]["value"] not in (None, "")
        ]
        if product_name and value_columns:
            prices = [(column, header.get(column, f"Column {column}")) for column in value_columns]
            descriptor = product_name
            if category_column == "A" and re.fullmatch(r"\d+(?:\.\d+)?", descriptor):
                descriptor = f"{descriptor} Mbps"
            add_product(
                "CLEAR ACCESS", row_number, "Connectivity", heading, descriptor, cells, prices,
                {"serviceDetail": product_name}, list(context_notes),
            )
        elif joined:
            context_notes.append({"row": row_number, "cells": cells})

    return catalogue


def audit_source_rows(workbook: dict) -> list[dict]:
    offers_by_row = {}
    for product in workbook["catalogue"]:
        key = (product["source"]["sheet"], product["source"]["row"])
        offers_by_row.setdefault(key, []).append(product["id"])

    header_rows = {
        "EXT PRICING": {2},
        "AXX PRICING": {1, 8, 21, 26, 30, 34, 37},
    }
    audit = []
    for sheet in workbook["sheets"]:
        for row in sheet["rows"]:
            cells = row["cells"]
            values = [visible_value(cell) for cell in cells.values()]
            values_lower = [value.casefold() for value in values]
            row_offers = offers_by_row.get((sheet["name"], row["row"]), [])

            if row_offers:
                disposition = "catalogue_offer"
            elif row["row"] in header_rows.get(sheet["name"], set()):
                disposition = "table_header"
            elif (
                sheet["name"] == "ERIC FIBRE"
                and "description" in " ".join(values_lower)
                and "mrc" in " ".join(values_lower)
            ) or values_lower and all(value.startswith("column") for value in values_lower):
                disposition = "table_header"
            elif sheet["name"] == "CLEAR ACCESS" and (
                ("monthly" in values_lower and any("mbps" in value for value in values_lower))
                or "once off fee" in values_lower
            ):
                disposition = "table_header"
            elif any(re.search(r"once[\s-]*off", value, re.IGNORECASE) for value in values):
                disposition = "pricing_context"
            elif len(values) == 1 and not re.fullmatch(r"[\d.]+", values[0]):
                disposition = "section_or_title"
            else:
                disposition = "context_note"

            audit.append({
                "sheet": sheet["name"],
                "row": row["row"],
                "disposition": disposition,
                "offerIds": row_offers,
                "sourceCells": [cell["address"] for cell in cells.values()],
            })
    return audit


def find_unmapped_price_rows(workbook: dict) -> tuple[list[dict], list[dict]]:
    catalogue_rows = {
        (product["source"]["sheet"], product["source"]["row"])
        for product in workbook["catalogue"]
    }
    candidates = []
    context_notes = []
    for sheet in workbook["sheets"]:
        for row in sheet["rows"]:
            if (sheet["name"], row["row"]) in catalogue_rows:
                continue
            for cell in row["cells"].values():
                value = cell["value"]
                visible = visible_value(cell)
                price_like_text = bool(
                    re.fullmatch(r"\s*\d+(?:\.\d+)?\s*", visible)
                    or re.search(r"\b(?:POA|N/?A)\b", visible, re.IGNORECASE)
                    or re.search(r"(?<![A-Za-z])R\s*\d", visible, re.IGNORECASE)
                )
                if (
                    price_like_text
                    and re.search(r"\b(?:install(?:ation)?|NRC|\d+\s*months?)\b", visible, re.IGNORECASE)
                ):
                    context_notes.append({
                        "sheet": sheet["name"],
                        "row": row["row"],
                        "cell": cell["address"],
                        "value": visible,
                        "reason": "Pricing or contract note is preserved as context and is not assigned to a catalogue price column.",
                    })
                    continue
                if isinstance(value, (int, float)):
                    candidates.append({
                        "sheet": sheet["name"],
                        "row": row["row"],
                        "cell": cell["address"],
                        "value": str(value),
                        "reason": "Numeric value outside a recognized catalogue product row",
                    })
                elif cell["formula"] and value is None:
                    candidates.append({
                        "sheet": sheet["name"],
                        "row": row["row"],
                        "cell": cell["address"],
                        "value": f"={cell['formula']}",
                        "reason": "Formula without a cached value outside a recognized catalogue product row",
                    })
                elif isinstance(value, str) and (
                    re.fullmatch(r"\s*\d+(?:\.\d+)?\s*", value)
                    or re.search(r"\b(?:POA|N/?A)\b", value, re.IGNORECASE)
                    or re.search(r"(?<![A-Za-z])R\s*\d", value, re.IGNORECASE)
                ):
                    if re.search(r"once[\s-]*off", value, re.IGNORECASE):
                        continue
                    candidates.append({
                        "sheet": sheet["name"],
                        "row": row["row"],
                        "cell": cell["address"],
                        "value": value,
                        "reason": "Price-like value outside a recognized catalogue product row",
                    })
    return candidates, context_notes


def build_audit_report(workbook: dict) -> str:
    sheet_rows = []
    for sheet in workbook["sheets"]:
        sheet_offers = [item for item in workbook["catalogue"] if item["source"]["sheet"] == sheet["name"]]
        dispositions = {}
        for row in workbook["rowAudit"]:
            if row["sheet"] == sheet["name"]:
                dispositions[row["disposition"]] = dispositions.get(row["disposition"], 0) + 1
        sheet_rows.append(
            f"| {sheet['name']} | {len(sheet['rows'])} | {len(sheet_offers)} | "
            f"{sum(row['disposition'] == 'catalogue_offer' for row in workbook['rowAudit'] if row['sheet'] == sheet['name'])} | "
            f"{dispositions.get('table_header', 0)} | "
            f"{dispositions.get('section_or_title', 0) + dispositions.get('pricing_context', 0) + dispositions.get('context_note', 0)} |"
        )

    category_counts = {}
    section_counts = {}
    for item in workbook["catalogue"]:
        category_counts[item["category"]] = category_counts.get(item["category"], 0) + 1
        key = (item["source"]["sheet"], item["service"])
        section_counts[key] = section_counts.get(key, 0) + 1
    category_rows = "\n".join(f"| {name} | {count} |" for name, count in sorted(category_counts.items()))
    section_rows = "\n".join(
        f"| {sheet} | {section} | {count} |"
        for (sheet, section), count in sorted(section_counts.items())
    )
    ambiguity_counts = {}
    for item in workbook["ambiguities"]:
        ambiguity_counts[item["sheet"]] = ambiguity_counts.get(item["sheet"], 0) + 1
    ambiguity_rows = "\n".join(
        f"| {sheet['name']} | {ambiguity_counts.get(sheet['name'], 0)} |"
        for sheet in workbook["sheets"]
    )

    formula_count = sum(
        bool(cell["formula"])
        for sheet in workbook["sheets"]
        for row in sheet["rows"]
        for cell in row["cells"].values()
    )
    context_rows = "\n".join(
        f"| {item['sheet']} | {item['cell']} | {item['value']} | {item['reason']} |"
        for item in workbook["pricingContextRows"]
    ) or "| — | — | — | No contextual pricing notes found. |"
    return f"""# TTG pricing workbook import audit

Source file: `{workbook['sourceFile']}`. Generated by `scripts/import-pricing.py`; source cells, cached values, formulas, merged ranges, and row-by-row dispositions remain in `src/data/pricing-workbook.json`.

## Workbook coverage

| Worksheet | Populated source rows | Offers | Offer-bearing rows | Header rows | Context/title rows |
|---|---:|---:|---:|---:|---:|
{chr(10).join(sheet_rows)}
| **Total** | **{sum(len(sheet['rows']) for sheet in workbook['sheets'])}** | **{len(workbook['catalogue'])}** | **{sum(row['disposition'] == 'catalogue_offer' for row in workbook['rowAudit'])}** | **{sum(row['disposition'] == 'table_header' for row in workbook['rowAudit'])}** | **{sum(row['disposition'] not in ('catalogue_offer', 'table_header') for row in workbook['rowAudit'])}** |

- {sum(len(sheet['mergedRanges']) for sheet in workbook['sheets'])} merged range(s); {formula_count} formula cell(s) retained with their expressions and workbook-cached results.
- Every one of the {len(workbook['rowAudit'])} populated source rows has a recorded disposition and exact source-cell references.
- {len(workbook['unmappedPriceRows'])} unclassified price-like values outside catalogue offer rows.
- {len(workbook['pricingContextRows'])} pricing/contract note(s) are preserved verbatim as context, linked to the affected section offers, and excluded from catalogue prices until their applicability is confirmed.

## Contextual pricing notes requiring applicability confirmation

| Worksheet | Source cell | Exact source value | Treatment |
|---|---|---|---|
{context_rows}

## Offers by category

| Category | Offers |
|---|---:|
{category_rows}

## Offers by actual workbook section

| Worksheet | Section heading | Offers |
|---|---|---:|
{section_rows}

## Values requiring staff review

| Worksheet | Review items |
|---|---:|
{ambiguity_rows}
| **Total** | **{len(workbook['ambiguities'])}** |

Review items include POA/N/A, open-ended amounts, inconsistent currency separators, formula values without cached results, and the six AXX `Price` values whose source heading does not state monthly or once-off basis. No such value is normalized into a customer sell price.

## Interpretation safeguards

- **EXT PRICING:** product rows are grouped under the actual hardware, CCTV, advisory, printers, and telephone service headings. Agent commission column H is retained as internal provenance and excluded from customer price selection.
- **AXX PRICING:** side-by-side FTTH and FTTB rows carry only their own A/B or D/E/F cells. Monthly and once-off prices follow their exact column labels; the `Price` column for uncapped calling remains a flagged reference because cadence is unspecified.
- **ERIC FIBRE:** MRC and NRC remain explicitly classified as wholesale partner costs; term remains product metadata.
- **CLEAR ACCESS:** only rows beneath explicit Mbps/Monthly or Once Off Fee headers become offers. Section and pricing-note rows stay context-only.
- Customer monthly and once-off prices are separately entered by staff as approved TTG selling prices. Workbook source prices are references only and never prefill the customer sell-price fields.
"""


def load_workbook(path: Path) -> dict:
    with zipfile.ZipFile(path) as book:
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        relationships = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
        targets = {
            entry.attrib["Id"]: entry.attrib["Target"]
            for entry in relationships.findall(f"{{{PKG_REL_NS}}}Relationship")
        }
        shared_strings = []
        if "xl/sharedStrings.xml" in book.namelist():
            strings = ET.fromstring(book.read("xl/sharedStrings.xml"))
            shared_strings = [
                "".join(text.text or "" for text in item.findall(f".//{{{MAIN_NS}}}t"))
                for item in strings.findall(f"{{{MAIN_NS}}}si")
            ]
        sheets = []
        for sheet in workbook.findall("m:sheets/m:sheet", NS):
            target = targets[sheet.attrib[f"{{{REL_NS}}}id"]].lstrip("/")
            if not target.startswith("xl/"):
                target = f"xl/{target}"
            root = ET.fromstring(book.read(target))
            dimension = root.find("m:dimension", NS)
            merged = root.find("m:mergeCells", NS)
            rows, rows_by_number = [], {}
            for row in root.findall(f".//{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row"):
                cells = {}
                for cell in row.findall(f"{{{MAIN_NS}}}c"):
                    decoded = read_cell(cell, shared_strings)
                    if decoded["value"] is not None or decoded["formula"]:
                        cells[column_name(decoded["address"])] = decoded
                row_number = int(row.attrib["r"])
                if cells:
                    row_data = {"row": row_number, "cells": cells}
                    rows.append(row_data)
                    rows_by_number[row_number] = row_data
            sheets.append({
                "name": sheet.attrib["name"],
                "dimension": dimension.attrib.get("ref") if dimension is not None else None,
                "mergedRanges": [cell.attrib["ref"] for cell in merged] if merged is not None else [],
                "rows": rows,
                "rowsByNumber": rows_by_number,
            })

    result = {"sourceFile": path.name, "sheets": sheets, "ambiguities": []}
    for sheet in sheets:
        for row in sheet["rows"]:
            for column, cell in row["cells"].items():
                value = visible_value(cell)
                if cell["formula"] and cell["value"] is None:
                    reason = "Formula has no cached workbook value; calculate the sheet before importing"
                elif re.search(r"\b(?:POA|N/?A)\b", value, re.IGNORECASE):
                    reason = "Not an exact numeric price"
                elif re.search(r"R\s*[\d,.\s]+\+", value, re.IGNORECASE):
                    reason = "Open-ended amount; confirm the final price"
                elif re.search(r"R\s*\d[\d,]*,\d{2}\b", value, re.IGNORECASE):
                    reason = "Comma separators are ambiguous; confirm intended amount"
                else:
                    continue
                result["ambiguities"].append({
                    "sheet": sheet["name"],
                    "row": row["row"],
                    "column": column,
                    "cell": cell["address"],
                    "value": value if value else f"={cell['formula']}",
                    "reason": reason,
                })
    result["catalogue"] = create_catalog(result)
    result["rowAudit"] = audit_source_rows(result)
    result["unmappedPriceRows"], result["pricingContextRows"] = find_unmapped_price_rows(result)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="Path to the source .xlsx file")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("src/data/pricing-workbook.json"),
        help="Generated JSON path (default: src/data/pricing-workbook.json)",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=Path("docs/PRICING-IMPORT-REPORT.md"),
        help="Generated row-audit report path (default: docs/PRICING-IMPORT-REPORT.md)",
    )
    args = parser.parse_args()
    if not args.input.is_file():
        parser.error(f"Workbook not found: {args.input}")
    workbook = load_workbook(args.input)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(workbook, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(build_audit_report(workbook), encoding="utf-8")
    print(f"Imported {len(workbook['sheets'])} source sheets from {args.input.name}")
    for sheet in workbook["sheets"]:
        print(
            f"  {sheet['name']}: {len(sheet['rows'])} populated source rows, "
            f"{len(sheet['mergedRanges'])} merged ranges"
        )
    print(f"Parsed {len(workbook['catalogue'])} products/services from actual pricing tables")
    print(f"Flagged {len(workbook['ambiguities'])} ambiguous/non-numeric values")
    print(f"Audited {len(workbook['rowAudit'])} populated source rows into {args.report}")
    print("Source headings, cell references, raw values, and formulas are preserved.")


if __name__ == "__main__":
    main()

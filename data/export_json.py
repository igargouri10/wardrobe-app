"""Write the size_chart mart to public/data/size_charts.json for the app.

Run after `dbt build`. CI runs both and fails if the committed JSON differs.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent
DB = ROOT / "target" / "wardrobe.duckdb"
OUT = ROOT.parent / "public" / "data" / "size_charts.json"
MEASURES = ["chest", "waist", "hips", "inseam", "foot"]


def main() -> int:
    con = duckdb.connect(str(DB), read_only=True)
    cur = con.execute("select * from main.size_chart order by brand, line, garment, fit, size_order")
    cols = [d[0] for d in cur.description]
    rows = []
    for rec in cur.fetchall():
        r = dict(zip(cols, rec))
        measures = {
            m: [r[f"{m}_min_cm"], r[f"{m}_max_cm"]]
            for m in MEASURES
            if r[f"{m}_min_cm"] is not None
        }
        rows.append({
            "brand": r["brand"], "line": r["line"], "garment": r["garment"], "fit": r["fit"],
            "sizeLabel": r["size_label"], "sizeOrder": r["size_order"], "measures": measures,
            "sourceUrl": r["source_url"], "checkedOn": str(r["checked_on"]),
        })
    checked = max((r["checkedOn"] for r in rows), default="")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"generatedAt": checked, "rows": rows}, indent=1) + "\n")
    print(f"wrote {len(rows)} sizes to {OUT.relative_to(ROOT.parent)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

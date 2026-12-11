"""
Read one size chart file (image or PDF) with the same AI call the upload
routes use, and print the table. Nothing is saved. For the S1-03 acceptance
check: run it on real brand charts and compare every value by hand.

Each run is one paid Claude call. It needs the app settings (DATABASE_URL,
SECRET_KEY, CLAUDE_API_KEY), so run it where the API runs. Copy the file
into the api container first, for example:

    docker compose -f docker-compose.lightsail.yml cp chart.pdf api:/tmp/chart.pdf
    docker compose -f docker-compose.lightsail.yml exec -T api \\
        python scripts/b2b/extract_size_chart.py /tmp/chart.pdf --category top --audience women

Options: --category (required), --audience (default all), --size-system
(EU, UK, US...). The model is Settings.b2b_size_chart_model
(B2B_SIZE_CHART_MODEL, else CLAUDE_FAST_MODEL).
"""

import argparse
import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("file", type=Path)
    parser.add_argument("--category", required=True)
    parser.add_argument("--audience", default="all")
    parser.add_argument("--size-system", default=None)
    args = parser.parse_args()

    from app.core.b2b_errors import B2BError
    from app.core.config import get_settings
    from app.services import size_chart_service as charts

    meta = charts.chart_meta(
        name=args.file.name[:100],
        category=args.category,
        audience=args.audience,
        size_system=args.size_system,
        kind="body",
    )
    try:
        cells, kind, dropped = await charts.read_chart(args.file.read_bytes(), meta)
    except B2BError as exc:
        print(f"{exc.status_code} {exc.code}: {exc.message}", file=sys.stderr)
        return 1

    columns = [m for m in charts.MEASUREMENTS if any(c.measurement == m for c in cells)]
    sizes = {}
    for cell in cells:
        low, high = cell.min_cm, cell.max_cm
        sizes.setdefault(cell.size_label, {})[cell.measurement] = (
            f"{low}" if low == high else f"{low}-{high}"
        )
    print(f"model {get_settings().b2b_size_chart_model}; kind {kind}; dropped cells {dropped}")
    print("\t".join(["size"] + columns))
    for label, values in sizes.items():
        print("\t".join([label] + [values.get(m, "-") for m in columns]))
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))

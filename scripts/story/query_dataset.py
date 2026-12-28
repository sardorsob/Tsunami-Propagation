"""Query the verified Atlas dataset without editing it."""

import argparse
import json
import sys
from collections.abc import Sequence


def _limit(value: str) -> int:
    number = int(value)
    if not 1 <= number <= 50:
        raise argparse.ArgumentTypeError("must be an integer from 1 to 50")
    return number


def _offset(value: str) -> int:
    number = int(value)
    if number < 0:
        raise argparse.ArgumentTypeError("must be a nonnegative integer")
    return number


def _report_filters(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--place", help="phrase in the source report's place name")
    parser.add_argument("--source", choices=("ntwc", "ncei"), help="filter by report source")


def _station_filters(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--station-id", help="exact station ID including leading zeros")
    parser.add_argument("--station-name", help="phrase in the original or reviewed station name")


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.story.query_dataset",
        description="Query the local, verified Atlas dataset. Results are JSON.",
    )
    parser.add_argument(
        "--dataset",
        choices=("v1", "v2"),
        default="v2",
        help="verified local snapshot (default v2, original v1)",
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("describe", help="show the dataset version, restrictions and counts")
    events = commands.add_parser("events", help="list or search events")
    events.add_argument("--query", metavar="TEXT", help="filter events by text")
    events.add_argument("--date-from", metavar="YYYY-MM-DD", help="first UTC origin date")
    events.add_argument("--date-to", metavar="YYYY-MM-DD", help="last UTC origin date")
    _report_filters(events)
    _station_filters(events)
    events.add_argument(
        "--limit", type=_limit, help="1–50 events (default 20 with filters, all for query alone)"
    )
    events.add_argument("--offset", type=_offset, default=0, help="skip matches (default 0)")
    for command, help_text in (
        ("reports", "list an event's source reports"),
        ("places", "list an event's places"),
        ("stations", "list an event's stations"),
    ):
        page = commands.add_parser(command, help=help_text)
        page.add_argument("event_id", metavar="EVENT_ID")
        page.add_argument(
            "--limit", type=_limit, default=20, help="rows per page (1–50; default 20)"
        )
        page.add_argument("--offset", type=_offset, default=0, help="rows to skip (default 0)")
        if command == "stations":
            _station_filters(page)
        else:
            _report_filters(page)

    coverage = commands.add_parser(
        "coverage",
        help="show a station's full coverage record (may be large)",
        description="Return one complete coverage record. The JSON result may be large.",
    )
    coverage.add_argument("event_id", metavar="EVENT_ID")
    coverage.add_argument("station_id", metavar="STATION_ID")
    args = parser.parse_args(argv)

    from pipeline import atlas_dataset

    try:
        atlas = atlas_dataset.load(args.dataset)
        commands_by_name = {
            "describe": atlas.describe,
            "events": atlas.events,
            "reports": atlas.reports,
            "places": atlas.places,
            "stations": atlas.stations,
            "coverage": atlas.coverage,
        }
        filters = {k: v for k, v in vars(args).items() if k not in ("command", "dataset")}
        result = commands_by_name[args.command](**filters)
        print(json.dumps(result, allow_nan=False))
    except ValueError as error:
        print(f"{parser.prog}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

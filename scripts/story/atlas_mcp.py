"""Serve the verified local Atlas snapshot to a trusted MCP client over stdio."""

import argparse
import asyncio
import logging
import sys
from collections.abc import Callable
from importlib import import_module

from pipeline import atlas_dataset


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dataset",
        choices=("v1", "v2"),
        default="v2",
        help="verified local snapshot (default v2, original v1)",
    )
    args = parser.parse_args()
    try:
        # Keep the CLI and type checks independent of the optional SDK.
        server_module = import_module("mcp.server")
        stdio = import_module("mcp.server.stdio")
        types = import_module("mcp.types")
    except ImportError:
        print("Atlas MCP requires the optional Python MCP SDK v1; see the README.", file=sys.stderr)
        return 1

    try:
        atlas = atlas_dataset.load(args.dataset)
    except ValueError as error:
        print(f"Atlas MCP: {error}", file=sys.stderr)
        return 1

    server = server_module.Server(
        "local-tsunami-atlas",
        instructions=(
            f"Local {args.dataset} historical data only. Never use for warnings. "
            "Start with events. Use place for reported locations, station_name or station_id "
            "for inventory. Keep all matches and check UTC origins before choosing an event. "
            "For pages, repeat filters and advance offset by rows returned until total. "
            "Use describe for coverage. Distinguish reports, durations, maxima and estimates. "
            "Use only a trusted local client; clients may forward responses. "
            "Public release and arrival comparison are not allowed."
        ),
    )
    annotations = types.ToolAnnotations(readOnlyHint=True, openWorldHint=False)
    event = {"event_id": {"type": "string", "description": "Event ID returned by events."}}
    page: dict[str, object] = {
        "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 20},
        "offset": {"type": "integer", "minimum": 0, "default": 0},
    }
    text = {"type": ["string", "null"], "maxLength": 128, "minLength": 1}
    report_filters = {
        "place": {
            **text,
            "description": "Phrase in a report's place text. Ignores case, accents and separators.",
        },
        "source": {
            "enum": ["ntwc", "ncei", None],
            "default": None,
            "description": "Reporting source. Must match the same report as place.",
        },
    }
    station_filters = {
        "station_id": {
            **text,
            "pattern": "^[A-Za-z0-9]+$",
            "description": "Exact case-sensitive station ID as text. Keep leading zeros.",
        },
        "station_name": {
            **text,
            "description": "Phrase in the source name or reviewed display name. Accents optional.",
        },
    }
    day = {"type": ["string", "null"], "format": "date", "maxLength": 10}
    methods: dict[str, Callable[..., atlas_dataset.Row]] = {}
    tools: list[object] = []

    def register(
        name: str,
        method: Callable[..., atlas_dataset.Row],
        description: str,
        properties: dict[str, object],
        *required: str,
    ) -> None:
        methods[name] = method
        tools.append(
            types.Tool(
                name=name,
                description=description,
                inputSchema={
                    "type": "object",
                    "properties": properties,
                    "required": list(required),
                    "additionalProperties": False,
                },
                annotations=annotations,
            )
        )

    register("describe", atlas.describe, "Describe the snapshot, restrictions and row counts.", {})
    register(
        "events",
        atlas.events,
        "Find event IDs by earthquake label, report place, source, station or UTC origin dates. "
        "All filters must match. Report and station matches are independent within the event. "
        "Each matches group gives the count and first example. Repeat those filters on reports "
        "or stations for all rows. New filters page by 20. Without filters or with query alone, "
        "supply limit for smaller replies.",
        {
            "query": {
                "type": ["string", "null"],
                "maxLength": 128,
                "default": None,
                "description": "Label or ID. V2 also accepts year, UTC date or NOAA event ID.",
            },
            "date_from": {**day, "description": "First UTC origin date, inclusive (YYYY-MM-DD)."},
            "date_to": {**day, "description": "Last UTC origin date, inclusive (YYYY-MM-DD)."},
            **report_filters,
            **station_filters,
            **page,
            "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 50},
        },
    )
    register(
        "reports",
        atlas.reports,
        "Find source reports within one event, including reports without positions or timing. "
        "Retain native clocks and flags. Arrival and maximum components differ.",
        {**event, **report_filters, **page},
        "event_id",
    )
    register(
        "places",
        atlas.places,
        "List positions within an event. Report filters follow explicit site IDs only. "
        "For unplaced reports use reports.",
        {**event, **report_filters, **page},
        "event_id",
    )
    register(
        "stations",
        atlas.stations,
        "Find station files within one event. Use the station_id with coverage. "
        "An empty page means no matching files here.",
        {**event, **station_filters, **page},
        "event_id",
    )
    register(
        "coverage",
        atlas.coverage,
        "Get one native coverage record. It may be large. Check the time basis.",
        {**event, "station_id": {"type": "string", "description": "ID returned by stations."}},
        "event_id",
        "station_id",
    )

    async def list_tools() -> list[object]:
        return tools

    async def call_tool(name: str, arguments: dict[str, object]) -> object:
        method = methods.get(name)
        if method is None:
            error = "Unknown Atlas tool."
        else:
            try:
                return method(**arguments)
            except ValueError as invalid:
                error = str(invalid)  # The reader reports only static validation messages.
                if error == "Unknown event ID.":
                    error += " Call events and copy an event_id."
                elif error == "Unknown station ID for this event.":
                    error += " Call stations with this event_id and copy a station_id."
            except TypeError:
                error = "Invalid arguments; check the tool's input schema."
        return types.CallToolResult(
            isError=True, content=[types.TextContent(type="text", text=error)]
        )

    server.list_tools()(list_tools)
    # The reader checks raw value types; SDK schema errors can echo caller input.
    server.call_tool(validate_input=False)(call_tool)

    async def serve() -> None:
        async with stdio.stdio_server() as (read, write):
            await server.run(read, write, server.create_initialization_options())

    # SDK diagnostics may echo malformed requests. Leave startup errors above on stderr.
    logging.getLogger("mcp").setLevel(logging.CRITICAL)
    asyncio.run(serve())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""The optional Atlas server works over the SDK's local stdio transport."""

import asyncio
import json
import subprocess
import sys
from pathlib import Path

import pytest
from test_atlas_dataset import write_snapshot

ROOT = Path(__file__).resolve().parents[2]
MODULE = "scripts.story.atlas_mcp"


def _bootstrap(folder: Path, digest: str) -> str:
    return (
        "import runpy; from pathlib import Path; from pipeline import atlas_dataset; "
        f"atlas_dataset.V1_DATASET_DIR = Path({str(folder)!r}); "
        f"atlas_dataset.V1_MANIFEST_SHA256 = {digest!r}; "
        f"runpy.run_module({MODULE!r}, run_name='__main__')"
    )


def test_public_schemas_need_neither_sdk_nor_snapshot(tmp_path: Path) -> None:
    # Python -S uses the standard library only. Point both snapshots at missing paths.
    command = (
        "import runpy; from pathlib import Path; from pipeline import atlas_dataset as a; "
        f"a.V1_DATASET_DIR=a.V2_DATASET_DIR=Path({str(tmp_path)!r}); "
        f"runpy.run_module({MODULE!r}, run_name='__main__')"
    )
    result = subprocess.run(
        [sys.executable, "-B", "-S", "-c", command, "--schemas"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=10,
        check=True,
    )
    assert not result.stderr
    assert str(ROOT) not in result.stdout and str(tmp_path) not in result.stdout
    assert result.stdout == (ROOT / "app/scripts/mcp-tools.json").read_text()
    document = json.loads(result.stdout)
    assert document["schema_version"] == 1
    assert len(document["tools"]) == 6
    for tool in document["tools"]:
        output = tool["outputSchema"]
        assert {"dataset_version", "restrictions", "evidence_state"} <= set(output["required"])
        assert tool["inputSchema"]["additionalProperties"] is False


def test_sdk_is_optional_with_a_safe_startup_error() -> None:
    result = subprocess.run(
        [sys.executable, "-B", "-E", "-S", "-m", MODULE],
        cwd=ROOT,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    assert result.returncode != 0
    assert result.stdout == ""
    assert "SDK" in result.stderr
    assert str(ROOT) not in result.stderr
    assert "Traceback" not in result.stderr


def test_missing_snapshot_never_starts_the_server(tmp_path: Path) -> None:
    pytest.importorskip("mcp")
    folder = tmp_path.resolve() / "missing"
    result = subprocess.run(
        [sys.executable, "-B", "-c", _bootstrap(folder, ""), "--dataset", "v1"],
        cwd=ROOT,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )
    assert result.returncode != 0
    assert result.stdout == ""
    assert "snapshot" in result.stderr.lower()
    assert str(folder) not in result.stderr
    assert "Traceback" not in result.stderr


def test_sdk_stdio_round_trip(tmp_path: Path) -> None:
    mcp = pytest.importorskip("mcp")
    folder = tmp_path.resolve() / "snapshot"
    params = mcp.StdioServerParameters(
        command=sys.executable,
        args=["-B", "-c", _bootstrap(folder, write_snapshot(folder)), "--dataset", "v1"],
        cwd=ROOT,
    )

    async def run() -> None:
        async with (
            asyncio.timeout(15),
            mcp.stdio_client(params) as (read, write),
            mcp.ClientSession(read, write) as session,
        ):
            initial = await session.initialize()
            assert initial.capabilities.resources is None
            assert initial.capabilities.prompts is None
            result = await session.list_tools()
            tools = {tool.name: tool for tool in result.tools}
            assert tools.keys() == {
                "describe",
                "events",
                "reports",
                "places",
                "stations",
                "coverage",
            }
            assert all(tool.annotations.readOnlyHint is True for tool in tools.values())
            assert "large" in tools["coverage"].description.lower()

            schemas = json.loads((ROOT / "app/scripts/mcp-tools.json").read_text())
            for spec in schemas["tools"]:
                tool = tools[spec["name"]]
                assert tool.inputSchema == spec["inputSchema"]
                assert tool.outputSchema == spec["outputSchema"]
                assert tool.description == spec["description"]
            event_fields = tools["events"].inputSchema["properties"]
            assert {"place", "station_id", "station_name", "source", "date_from", "date_to"} <= (
                event_fields.keys()
            )
            assert all(t.annotations.openWorldHint is False for t in tools.values())
            for tool, fields in [
                ("reports", {"place", "source"}),
                ("places", {"place", "source"}),
                ("stations", {"station_name", "station_id"}),
            ]:
                assert fields <= tools[tool].inputSchema["properties"].keys()
                assert tools[tool].inputSchema["required"] == ["event_id"]
            filters = {
                "place": "TEST_Gáuge",
                "source": "ncei",
                "date_from": "2011-03-11",
                "date_to": "2011-03-11",
                "station_id": "045",
            }
            found = await session.call_tool("events", filters)
            assert not found.isError
            assert found.structuredContent["total"] == 1
            hit = found.structuredContent["rows"][0]
            assert hit["matches"]["reports"]["report_id"] == "r2"
            assert hit["matches"]["stations"]["station_id"] == "045"
            scope = {"event_id": hit["event_id"], "place": "Test gauge", "source": "ncei"}
            reports = await session.call_tool("reports", scope)
            places = await session.call_tool("places", scope)
            assert reports.structuredContent["rows"][0]["site_id"] == "009"
            assert places.structuredContent["rows"][0]["site_id"] == "009"
            empty = await session.call_tool("events", {**filters, "source": "ntwc"})
            assert not empty.isError and empty.structuredContent["rows"] == []
            by_name = await session.call_tool(
                "stations", {"event_id": "001", "station_name": "Dart"}
            )
            assert by_name.structuredContent["rows"][0]["station_id"] == "045"
            for tool, bad, hint in [
                ("events", {"date_to": "private-canary"}, "YYYY-MM-DD"),
                ("events", {"station_id": 45}, "station ID"),
                ("events", {"station_name": ["private-canary"]}, "name"),
                ("places", {"event_id": "001", "place": "_"}, "name"),
                ("stations", {"event_id": "private-canary"}, "events"),
                ("coverage", {"event_id": "001", "station_id": "private-canary"}, "stations"),
                ("reports", {"event_id": "001", "source": "private-canary"}, "ntwc"),
            ]:
                failure = await session.call_tool(tool, bad)
                assert failure.isError and failure.structuredContent is None
                assert hint in failure.content[0].text
                assert "private-canary" not in failure.model_dump_json()

            (folder / "manifest.json").write_bytes(b"changed after verified startup")
            description = await session.call_tool("describe")
            assert not description.isError
            assert description.structuredContent["counts"]["reports"] == 3
            events = await session.call_tool("events", {"query": "tohoku"})
            assert not events.isError
            assert events.structuredContent["rows"][0]["event_id"] == "001"
            reports = await session.call_tool(
                "reports", {"event_id": "001", "source": "ntwc", "limit": 1, "offset": 1}
            )
            assert not reports.isError
            assert reports.structuredContent["rows"][0]["report_id"] == "r3"
            places = await session.call_tool("places", {"event_id": "002"})
            assert not places.isError
            assert places.structuredContent["rows"] == []
            stations = await session.call_tool("stations", {"event_id": "001", "offset": 1})
            assert not stations.isError
            assert stations.structuredContent["rows"][0]["station_id"] == "046"
            coverage = await session.call_tool("coverage", {"event_id": "001", "station_id": "045"})
            assert not coverage.isError
            assert coverage.structuredContent["coverage"] == {
                "event_id": "001",
                "station_id": "045",
                "records_schema_version": "1",
                "support": [{"strict_coverage": None}],
                "coverage_spans": [],
                "gap_blocks": [],
            }

            for arguments in (
                {"event_id": "001", "limit": True},
                {"event_id": "001", "limit": 1.0},
                {"event_id": "001", "offset": False},
                {"event_id": "001", "offset": "1"},
                {"event_id": "001", "source": str(folder)},
                {"event_id": "001", "path": str(folder)},
                {"event_id": str(folder)},
                {},
            ):
                rejected = await session.call_tool("reports", arguments)
                assert rejected.isError
                assert rejected.structuredContent is None
                assert str(folder) not in rejected.model_dump_json()
                assert "Traceback" not in rejected.model_dump_json()

    asyncio.run(run())

"""The static MCP examples must describe the same calls as the local Python CLI."""

import json
import re
import runpy
import shlex
from html import unescape
from pathlib import Path
from unittest.mock import patch

import pytest

from pipeline import atlas_dataset
from scripts.story import atlas_mcp, query_dataset

ROOT = Path(__file__).resolve().parents[2]


def test_developer_examples_match_cli_and_tool_schemas() -> None:
    schema = pytest.importorskip("jsonschema")
    specs = {s["name"]: s for s in atlas_mcp.tool_schemas()}
    guide = runpy.run_path(str(ROOT / "app/scripts/developer_docs.py"))["mcp_guide"]
    article = guide("https://example.org", specs.values())
    blocks = re.findall(r'<details class="example">(.*?)</details>', article, re.S)
    seen: set[str] = set()
    for block in blocks:
        call, command = [unescape(s) for s in re.findall(r"<pre [^>]+><code>(.*?)</code>", block)]
        params = json.loads(call)
        name = params["name"]
        seen.add(name)
        schema.validate(params["arguments"], specs[name]["inputSchema"])
        words = shlex.split(command)
        assert words[:4] == ["python", "-m", "scripts.story.query_dataset", name]
        # Exercise argparse without requiring research files in a public checkout.
        with patch.object(atlas_dataset, "load", autospec=True) as load:
            method = getattr(load.return_value, name)
            method.return_value = {}
            assert query_dataset.main(words[3:]) == 0
            method.assert_called_once()
            passed = method.call_args.kwargs
            defaults = {"offset": 0, "limit": None if name == "events" else 20}
            for key, value in passed.items():
                assert value == params["arguments"].get(key, defaults.get(key))
            assert params["arguments"].items() <= passed.items()
    assert seen == specs.keys()

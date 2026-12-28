"""Static developer examples. Only public metadata and the exported schemas enter the build."""

# ruff: noqa: E501  # Prose and links in the static article.
import json
import shlex
from html import escape

TOHOKU = "official20110311054624120_30"

# The question and one argument set drive both examples.
EXAMPLES = [
    (
        "events",
        "What is the event ID for Tōhoku?",
        {"query": "Tohoku"},
        "Confirm the origin date and copy the event_id. A search can match more than one earthquake.",
    ),
    (
        "describe",
        "Which snapshot am I using?",
        {},
        "Check schema_version, counts and restrictions. V2 also lists cohorts and limitations.",
    ),
    (
        "events",
        "Which events have a Crescent City report?",
        {
            "place": "Crescent City",
            "source": "ntwc",
            "date_from": "2011-03-11",
            "date_to": "2011-03-11",
        },
        "Both dates include the whole UTC day. Remove them to search all years. The source and place must match the same report.",
    ),
    (
        "reports",
        "What did the source report for Crescent City?",
        {"event_id": TOHOKU, "place": "Crescent City", "source": "ntwc"},
        "Read report_id, source_id and source_sha256 for provenance. Keep reported_minutes, estimate_minutes and maximum-wave times separate. A missing duration stays null.",
    ),
    (
        "places",
        "Where did the source locate that report?",
        {"event_id": TOHOKU, "place": "Crescent City", "source": "ntwc"},
        "Match the event_id and site_id. A report without a recorded position stays in reports. A nearby gauge may be a different instrument.",
    ),
    (
        "stations",
        "Which San Francisco station has a file for the Maule earthquake?",
        {"event_id": "official20100227063411530_30", "station_name": "San Francisco"},
        "Compare the original name with display_name. Use the exact station_id string, including leading zeros, with the same event_id.",
    ),
    (
        "coverage",
        "What coverage does station 9414290 have for Maule?",
        {"event_id": "official20100227063411530_30", "station_id": "9414290"},
        "Inspect coverage.records_schema_version before reading the native support fields. Coverage can be large and contains no waveforms.",
    ),
    (
        "events",
        "Which Kamchatka earthquake has a file for DART 21419?",
        {"query": "Kamchatka 2025-07-29", "station_id": "21419"},
        "Use v2. Station matches describe inventory for this event. They do not establish which instrument supplied a report.",
    ),
    (
        "stations",
        "How do I read a later page of Kamchatka files?",
        {"event_id": "us6000qw60", "offset": 60, "limit": 10},
        "Use v2. This skips 60 entries and returns the next ten in snapshot order.",
    ),
    (
        "coverage",
        "Can I align the DART 21419 calendar with UTC?",
        {"event_id": "us6000qw60", "station_id": "21419"},
        "Use v2. The 86 Kamchatka files have an unresolved time basis. Keep the recorded calendar separate from UTC.",
    ),
]


def _example(name, question, args, note):
    call = json.dumps({"name": name, "arguments": args}, separators=(",", ":"))
    command = ["python", "-m", "scripts.story.query_dataset", name]
    for key, value in args.items():
        if key != "event_id" and not (name == "coverage" and key == "station_id"):
            command.append("--" + key.replace("_", "-"))
        command.append(str(value))
    return f"""<details class="example">
<summary><strong>{name}</strong> · {escape(question)}</summary>
<p>{escape(note)}</p>
<pre data-copy="MCP call"><code>{escape(call, quote=False)}</code></pre>
<pre data-copy="CLI command"><code>{escape(shlex.join(command), quote=False)}</code></pre>
</details>"""


def _parameters(tool):
    spec = tool["inputSchema"]
    fields = [
        f"<code>{key}</code>" + (" (required)" if key in spec["required"] else "")
        for key in spec["properties"]
    ]
    return f"<li><strong>{tool['name']}</strong> — {', '.join(fields) or 'no arguments'}</li>"


def mcp_guide(repo, tools):
    setup = {
        "mcpServers": {
            "tsunami-atlas": {
                "command": "/path/to/Tsunami-Propagation/.venv/bin/python",
                "args": ["-m", "scripts.story.atlas_mcp"],
                "cwd": "/path/to/Tsunami-Propagation",
            }
        }
    }
    examples = "".join(_example(*entry) for entry in EXAMPLES)
    parameters = "".join(_parameters(tool) for tool in tools)
    return f"""
<div class="kicker">Local research · Python and MCP</div>
<h1>Local tsunami MCP server</h1>
<p>Search 106 selected earthquakes, 3,594 historical reports and 347 station entries.
The six read-only tools use a verified research snapshot on your computer.
This website has no hosted MCP endpoint.</p>
<p>Without the snapshot you can still use the <a href="/developers/">public event catalog</a>
and inspect the <a href="/developers/mcp-tools.json">tool schemas</a>.</p>
<nav aria-label="On this page"><a href="#setup">Setup</a><a href="#tools">Example calls</a>
<a href="#reference">Parameters and results</a><a href="#errors">Troubleshooting</a></nav>
<h2 id="setup">Set up a local client</h2>
<p>Use macOS or Linux, Python 3.12 or 3.13, uv and the <a href="{repo}">project checkout</a>.
The checkout alone lacks the <a href="{repo}/blob/main/docs/data/atlas-dataset-v2.md">verified v2 snapshot</a>.
Use a fully local client and model. Do not forward results to hosted services.</p>
<p>From the project root, install the optional MCP SDK and check the snapshot with the CLI.</p>
<pre data-copy="setup commands"><code>uv sync --locked --inexact --group mcp
.venv/bin/python -m scripts.story.query_dataset describe</code></pre>
<p>For a client that accepts <code>mcpServers</code> and <code>cwd</code>, replace both
<code>/path/to/Tsunami-Propagation</code> placeholders with the absolute checkout path.
Otherwise set the command, arguments and working directory in your client.</p>
<pre data-copy="client configuration"><code>{json.dumps(setup, indent=2)}</code></pre>
<p>The client starts the process over standard input and output. After initialization, check
<code>tools/list</code> and call <code>describe</code>. For the original 49 earthquakes,
append <code>"--dataset", "v1"</code> to the server arguments or put <code>--dataset v1</code>
before the CLI command name.</p>
<h2 id="tools">Choose a question</h2>
<p>Open a question for the JSON parameters to pass to <code>tools/call</code> and an equivalent
terminal command. Run commands from the checkout with Python 3.12 or 3.13.
The CLI uses the standard library.</p>
{examples}
<h2 id="reference">Parameters and results</h2>
<ul>{parameters}</ul>
<p>Enter up to 128 characters per name. <code>place</code> searches report text.
<code>station_name</code> searches archive names and reviewed aliases.
Both ignore case and accents. Keep IDs as strings. Use <code>date_from</code> and <code>date_to</code> for inclusive UTC origin dates. V2 also accepts UTC dates,
years and NOAA event IDs in <code>query</code>.</p>
<p>Each success includes <code>dataset_version</code>, <code>evidence_state</code> and
<code>restrictions</code> in <code>structuredContent</code>. Lists return <code>rows</code>
and <code>total</code>. A filtered event can include <code>matches.reports</code> and
<code>matches.stations</code> with a count and the first matching identifiers.
Repeat the filters on the corresponding tool to see all matches.</p>
<p>Pages return <code>limit</code> and <code>offset</code>. Request 1–50 rows and start at offset 0.
Keep the filters fixed and add the number of rows received to the offset.
Stop at <code>total</code> or an empty page. Pages default to 20 rows.
With no filters or with <code>query</code> alone, <code>events</code> returns all matches
unless you request a page.</p>
<p>Download the <a href="/developers/mcp-tools.json">input and response schemas</a>
or inspect them locally without an SDK or snapshot.</p>
<pre data-copy="schema command"><code>python -m scripts.story.atlas_mcp --schemas</code></pre>
<h2 id="errors">Troubleshoot a query</h2>
<ul>
<li><strong>Missing SDK</strong> — repeat the install command and check the client’s Python path.</li>
<li><strong>Missing or changed snapshot</strong> — check the selected version and the
verified build inputs. Startup stops on a failed check.</li>
<li><strong>Unknown ID</strong> — copy <code>event_id</code> from <code>events</code>,
then <code>station_id</code> from that event’s <code>stations</code>. An empty list is a valid result.</li>
<li><strong>Invalid arguments</strong> — check <code>isError</code> and the text message.
Use real UTC dates in YYYY-MM-DD order, <code>ntwc</code> or <code>ncei</code> for source
and integers for pagination. The CLI writes errors to stderr and exits with a nonzero status.</li>
</ul>
<h2>Read the evidence</h2>
<p>The <a href="{repo}/blob/main/docs/data/atlas-dataset.md">v1 dictionary</a> covers the original 49 events.
The <a href="{repo}/blob/main/docs/data/atlas-dataset-v2.md">v2 dictionary</a> explains the 57 later events
through October 2026. Only 217 of 1,683 newer reports have complete positive travel durations.
The selections differ. Keep source reports, published estimates, contours and model clocks separate.</p>
<p><a href="{repo}/blob/main/docs/data-sources.md">Source ledger and reuse limits ↗</a> ·
<a href="https://sardorsob.github.io/Tsunami-Propagation/mcp/">Station coverage walkthrough ↗</a></p>
<script type="module" src="/developers/copy.js"></script>"""

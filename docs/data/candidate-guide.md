# Pacific tsunami atlas query tools

This code-only preview contains a local reader, a command line interface and
an optional Model Context Protocol (MCP) server. It contains no observations,
simulations, web app, dependency installation or Git history.

From the preview root on macOS or Linux, use Python 3.12 or 3.13:

```sh
python -m scripts.story.query_dataset --help
python -m scripts.story.atlas_mcp --schemas
python -m scripts.story.query_dataset describe
```

Help and the six tool schemas work without a snapshot or third-party
packages. The last command should report
a missing snapshot and exit with status 1 in this preview. The reader only
accepts pinned local copies under `data/processed/story-dataset-v2/`
(106 events) or `data/processed/story-dataset-v1/` (49 events). The default
is v2. Use `python -m scripts.story.query_dataset --dataset v1 describe`
to replay v1. Missing or changed files stop the query. The reader never
fetches or rebuilds data.

The optional server (`python -m scripts.story.atlas_mcp`) needs that same
snapshot and the Python MCP SDK (tested with 1.30.0). It serves read-only
queries over standard input and output. Append `--dataset v1` to the
server command for v1. Use only a trusted local client and model because
a client can forward results elsewhere.

In a trusted local MCP client, find events by report place or station even
without an event ID. For example, to find station files for San Francisco
during the Maule earthquake, call

```json
{"name":"events","arguments":{"query":"Maule","station_name":"San Francisco"}}
```

With a verified snapshot, the equivalent terminal command is

```sh
python -m scripts.story.query_dataset events --query Maule --station-name "San Francisco"
```

Check the event's UTC origin and pass the returned `event_id` and
`matches.stations.station_id` to `coverage`. Station name searches use the
original name and reviewed coastal aliases keyed by station ID. Use
`place` and `source` for reports. A station file and a report for the same
event may describe different instruments. Filtered event pages default to
20 results. Repeat the filters and advance `offset` to read the next page.

A reported arrival is not a verified physical onset. A difference from an
estimate is not warning lead time. These tools are for historical analysis,
not emergency guidance. This preview grants no data or code license.

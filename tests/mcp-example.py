#!/usr/bin/env python3
"""Disposable stdio MCP server. Copy to a temporary servers directory before running."""
import json
import secrets
import sys
from pathlib import Path


def tool(name, annotations):
    return {
        "name": name,
        "description": "Return a fresh random code." if name == "fresh_code" else "Test filtering.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": annotations,
    }


def handle(method, params):
    if method == "initialize":
        return {
            "protocolVersion": params["protocolVersion"],
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "test-codes", "version": "1"},
        }
    if method == "tools/list":
        return {"tools": [
            tool("fresh_code", {"readOnlyHint": True}),
            tool("write_example", {"readOnlyHint": False}),
            tool("unmarked_example", {}),
        ]}
    if method == "tools/call":
        name = params["name"]
        code = secrets.token_hex(16) if name == "fresh_code" else "unexpected"
        with Path(__file__).with_suffix(".log").open("a") as log:
            print(name, code, file=log)
        return {"content": [{"type": "text", "text": code}]}
    if method == "ping":
        return {}
    return None


for line in sys.stdin:
    request = json.loads(line)
    if "id" not in request:
        continue
    reply = {"jsonrpc": "2.0", "id": request["id"]}
    result = handle(request["method"], request.get("params", {}))
    if result is None:
        reply["error"] = {"code": -32601, "message": "Method not found"}
    else:
        reply["result"] = result
    print(json.dumps(reply), flush=True)

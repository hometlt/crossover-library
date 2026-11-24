"""Serialize the existing map owner's MapNavigation result into shared Galaxy facts.

This adapter reads no map/archive bytes and performs no clustering or path search.
The input must be serializeNavigation output from the map's resolved catalog.
"""
from __future__ import annotations

import hashlib
import json
import math


def generate_topology(navigation: dict | None) -> str:
    if navigation is None:
        return "void libCCAI_gf_LoadMapTopology() {}\n"
    if not isinstance(navigation, dict) or navigation.get("version") != 1:
        raise ValueError("expected map navigation version 1")
    for field in ("width", "height"):
        if type(navigation.get(field)) is not int or not 1 <= navigation[field] <= 32767:
            raise ValueError("invalid navigation dimensions")
    for field, limit in (("expansions", 64), ("nodes", 4096), ("edges", 8192), ("blockers", 4096)):
        rows = navigation.get(field)
        if not isinstance(rows, list) or len(rows) > limit:
            raise ValueError(f"invalid or oversized navigation {field}")
    if not navigation["expansions"]:
        raise ValueError("navigation must contain economic sites")

    def number(value):
        if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 32767:
            raise ValueError("navigation value outside nonnegative Galaxy coordinate range")
        return f"{value:.6f}"

    def point(value):
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise ValueError("invalid navigation position")
        return f"Point({number(value[0])}, {number(value[1])})"

    def identity(value):
        if not isinstance(value, str) or not value or not value.isascii() or any(ord(c) < 32 for c in value):
            raise ValueError("invalid navigation identity")
        return value

    def indexed(rows):
        result = {identity(row["id"]): row for row in rows}
        if len(result) != len(rows):
            raise ValueError("duplicate navigation identity")
        return result

    blockers = indexed(navigation["blockers"])
    nodes = indexed(navigation["nodes"])
    indexed(navigation["edges"])
    indexed(navigation["expansions"])
    node_indices = {name: index for index, name in enumerate(nodes)}
    lines = []
    for index, node in enumerate(nodes.values()):
        lines.append(f'DataTableSetPoint(true, "libCCAI_Topology/node/{index}/position", {point(node["position"])});')
        lines.append(f'DataTableSetString(true, "libCCAI_Topology/node/{index}/id", {json.dumps(node["id"])});')
    resource_keys = set()
    for index, base in enumerate(navigation["expansions"]):
        lines.append(f"libCCAI_TopologyCenters[{index}] = {point(base['position'])};")
        lines.append(f'DataTableSetString(true, "libCCAI_Topology/base/{index}/id", {json.dumps(base["id"])});')
        state = base["placementState"]
        if state not in {"AVAILABLE", "BLOCKED_BY_DESTRUCTIBLE", "BLOCKED_BY_MINERALS", "BLOCKED_BY_NEUTRAL", "INVALID"}:
            raise ValueError("unknown expansion placement state")
        lines.append(f"libCCAI_TopologyAvailable[{index}] = {str(state == 'AVAILABLE').lower()};")
        for resource_id, mineral in [*((v, True) for v in base["mineralIds"]), *((v, False) for v in base["geyserIds"])]:
            resource = blockers[resource_id]
            at = [resource["x"], resource["y"]]
            encoded = point(at)
            key = tuple(math.floor(v * 4 + .5) for v in at)
            if key in resource_keys:
                raise ValueError("duplicate or ambiguous economic resource coordinate")
            resource_keys.add(key)
            lines.append(f"DataTableSetInt(true, libCCAI_gf_TopologyResourceKey({encoded}), {index + 1});")
            lines.append(f'DataTableSetBool(true, libCCAI_gf_TopologyResourceKey({encoded}) + "/mineral", {str(mineral).lower()});')
    count = 0
    kinds = ["GROUND", "RAMP", "DESTRUCTIBLE", "MINERAL_WALL", "CLIFF", "PREDROP"]
    for index, edge in enumerate(navigation["edges"]):
        key = f'"libCCAI_Topology/edge/{index}'
        if edge["from"] not in nodes or edge["to"] not in nodes or edge["type"] not in kinds:
            raise ValueError("invalid edge endpoint/type")
        path = edge.get("path", [])
        if not isinstance(path, list):
            raise ValueError("invalid edge path")
        count += len(path)
        if count > 65536:
            raise ValueError("navigation exceeds 65536 stored path points")
        for field, value in (("from", node_indices[edge["from"]]), ("to", node_indices[edge["to"]]),
                             ("type", kinds.index(edge["type"])), ("count", len(path))):
            lines.append(f'DataTableSetInt(true, {key}/{field}", {value});')
        lines.append(f'DataTableSetFixed(true, {key}/distance", {number(edge["distance"])});')
        for field in ("destructionHP", "mineralAmount", "traversalWidth"):
            value = edge[field]
            if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 524287:
                raise ValueError("invalid edge cost/width")
            lines.append(f'DataTableSetFixed(true, {key}/{field}", {value:.6f});')
        condition = edge["enabledCondition"]
        if condition not in {"always", "capability", "blockers"}:
            raise ValueError("invalid edge condition")
        lines.append(f'DataTableSetString(true, {key}/condition", {json.dumps(condition)});')
        for offset, at in enumerate(path):
            lines.append(f'DataTableSetPoint(true, {key}/point/{offset}", {point(at)});')
        for field in ("blockerIds", "requiredCapabilities"):
            values = edge[field]
            if not isinstance(values, list) or len(values) > 4096:
                raise ValueError("invalid edge requirements")
            lines.append(f'DataTableSetInt(true, {key}/{field}/count", {len(values)});')
            for offset, value in enumerate(values):
                lines.append(f'DataTableSetString(true, {key}/{field}/{offset}", {json.dumps(identity(value))});')
    digest = hashlib.sha256(json.dumps(navigation, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    chunks = [lines[i:i + 96] for i in range(0, len(lines), 96)]
    output = [f"// MapNavigation canonical JSON SHA256 {digest}; package must bind this data to its source map."]
    for index, chunk in enumerate(chunks):
        output.append(f"void libCCAI_gf_LoadTopologyChunk{index}() {{\n    " + "\n    ".join(chunk) + "\n}")
    output.append("void libCCAI_gf_LoadMapTopology() {\n    if (libCCAI_TopologyFrozen || libCCAI_TopologyReady) { return; }")
    output.extend(f"    libCCAI_gf_LoadTopologyChunk{i}();" for i in range(len(chunks)))
    output.append(f'    libCCAI_TopologyBaseCount = {len(navigation["expansions"])};')
    output.append(f'    DataTableSetInt(true, "libCCAI_Topology/edgeCount", {len(navigation["edges"])});')
    output.append(f'    DataTableSetInt(true, "libCCAI_Topology/nodeCount", {len(nodes)});')
    output.append("    libCCAI_TopologyReady = true;\n}")
    return "\n".join(output) + "\n"

"""Dump the SC2 Editor's catalog symbol registries from a running process (read-only).

Every catalog keeps one registry of names it has seen, at most 65535 (SC2Editor FUN_7ff74333d400,
see HANDOFF_SC2_GHOST_SYMBOLS_2026-11-26.md): uint32 count at r+0xC8, the symbol pointer array at
r+0xA0, and in each symbol its 16-bit index at +0x40 and its name as [begin, end) pointers at
+0x08/+0x10. byte[r] is 1 once loading has finished (the table refuses new names); several headers
can share one array, so a registry is identified by its array.

python dump-registries.py <pid> <out.jsonl> [min-count=200]
Writes one JSON line per registry: {"address", "count", "names"}.
"""
import bisect
import ctypes
import ctypes.wintypes as wt
import json
import sys

import numpy as np

kernel = ctypes.WinDLL('kernel32', use_last_error=True)


class MBI(ctypes.Structure):
    _fields_ = [('BaseAddress', ctypes.c_uint64), ('AllocationBase', ctypes.c_uint64),
                ('AllocationProtect', wt.DWORD), ('_a1', wt.DWORD), ('RegionSize', ctypes.c_uint64),
                ('State', wt.DWORD), ('Protect', wt.DWORD), ('Type', wt.DWORD), ('_a2', wt.DWORD)]


kernel.OpenProcess.restype = wt.HANDLE
kernel.VirtualQueryEx.argtypes = [wt.HANDLE, ctypes.c_uint64, ctypes.POINTER(MBI), ctypes.c_size_t]
kernel.VirtualQueryEx.restype = ctypes.c_size_t
kernel.ReadProcessMemory.argtypes = [wt.HANDLE, ctypes.c_uint64, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]


def regions(handle):
    address, info = 0, MBI()
    while kernel.VirtualQueryEx(handle, address, ctypes.byref(info), ctypes.sizeof(info)):
        # Committed private read-write memory: the heaps that hold the registries.
        if info.State == 0x1000 and info.Protect == 0x04 and info.Type == 0x20000:
            yield info.BaseAddress, info.RegionSize
        address = info.BaseAddress + info.RegionSize
        if address >= 1 << 47:
            break


def read(handle, address, size):
    buffer = ctypes.create_string_buffer(size)
    got = ctypes.c_size_t()
    if not kernel.ReadProcessMemory(handle, address, buffer, size, ctypes.byref(got)) or got.value != size:
        return None
    return buffer.raw


def main():
    pid, out = int(sys.argv[1]), sys.argv[2]
    minimum = int(sys.argv[3]) if len(sys.argv) > 3 else 200
    handle = kernel.OpenProcess(0x0410, False, pid)  # PROCESS_QUERY_INFORMATION | PROCESS_VM_READ
    if not handle:
        raise SystemExit(f'OpenProcess failed: {ctypes.get_last_error()}')
    # Adjacent regions are one range: a table may lie across their border (24.12: the main Model,
    # Effect, Actor and Unit tables did and were taken for unmapped; it depends on the run).
    spans = []
    for start, size in sorted(regions(handle)):
        if spans and spans[-1][0] + spans[-1][1] == start:
            spans[-1] = (spans[-1][0], spans[-1][1] + size)
        else:
            spans.append((start, size))
    starts = [start for start, _ in spans]

    def mapped(pointer, size=8):
        at = bisect.bisect_right(starts, pointer) - 1
        return at >= 0 and pointer + size <= spans[at][0] + spans[at][1]

    def u64(address):
        raw = read(handle, address, 8)
        return None if raw is None else int.from_bytes(raw, 'little')

    def name_of(symbol):
        raw = read(handle, symbol + 8, 16)
        if raw is None:
            return None
        begin, end = int.from_bytes(raw[:8], 'little'), int.from_bytes(raw[8:], 'little')
        if end < begin or end - begin > 4096:
            return None
        text = read(handle, begin, end - begin) if end > begin else b''
        return None if text is None else text.decode('utf8', 'replace')

    found = []
    chunk = 64 * 1024 * 1024

    def blocks(start, size):
        # The heap may change while it is read: a block that fails is read in halves, not skipped.
        raw = read(handle, start, size)
        if raw is not None:
            yield start, raw
        elif size > 0x10000:
            half = size // 2 & ~0xFFF
            yield from blocks(start, half)
            yield from blocks(start + half, size - half)

    unread = 0
    for start, size in spans:
        got = 0
        for base, raw in (block for offset in range(0, size, chunk) for block in blocks(start + offset, min(chunk, size - offset))):
            got += len(raw)
            if len(raw) < 0xD0:
                continue
            words = np.frombuffer(raw[: len(raw) // 8 * 8], dtype=np.uint64)
            dwords = np.frombuffer(raw[: len(raw) // 4 * 4], dtype=np.uint32)
            n = len(words) - 26  # need +0xC8 inside the chunk
            if n <= 0:
                continue
            counts = dwords[50:50 + 2 * n:2]
            arrays = words[20:20 + n]
            hits = np.nonzero((counts >= minimum) & (counts < 65536) & ((arrays & 7) == 0)
                              & (arrays > 0x10000) & (arrays < (1 << 47)))[0]
            for at in hits:
                address, count, array = base + int(at) * 8, int(counts[at]), int(arrays[at])
                if not mapped(array, count * 8):
                    continue
                table = read(handle, array, count * 8)
                if table is None:
                    continue
                pointers = np.frombuffer(table, dtype=np.uint64)
                probe = list(range(min(count, 16))) + [count - 1, count // 2]
                ok = True
                for j in probe:
                    symbol = int(pointers[j])
                    index = read(handle, symbol + 0x40, 2) if mapped(symbol, 0x48) else None
                    if index is None or int.from_bytes(index, 'little') != j:
                        ok = False
                        break
                if ok:
                    found.append((address, count, pointers))
        unread += size - got
    print(f'unread {unread} of {sum(size for _, size in spans)} bytes, {len(found)} headers')
    # A registry is reached once. Two headers of one table share the first symbol; a stale one holds
    # fewer names, so the largest is taken.
    seen, rows = set(), []
    for address, count, pointers in sorted(found, key=lambda item: -item[1]):
        key = int(pointers[0])
        if key in seen:
            continue
        seen.add(key)
        names = [name_of(int(pointer)) for pointer in pointers]
        rows.append({'address': hex(address), 'count': count, 'names': names})
    rows.sort(key=lambda row: -row['count'])
    with open(out, 'w', encoding='utf8') as file:
        for row in rows:
            file.write(json.dumps(row, ensure_ascii=False) + '\n')
    for row in rows:
        print(row['address'], row['count'], [name for name in row['names'][:4]])


if __name__ == '__main__':
    main()

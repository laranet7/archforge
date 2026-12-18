#!/usr/bin/env python3
"""Explicit local, read-only HTTP benchmark. Standard library; no redirects/proxies."""
import argparse
import concurrent.futures
import http.client
import ipaddress
import json
import math
import statistics
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

def target(url):
    parsed = urlsplit(url)
    if parsed.scheme != 'http' or parsed.username is not None or parsed.password is not None or parsed.fragment:
        raise ValueError('Use http:// with a literal loopback IP and no credentials or fragment.')
    try:
        address = ipaddress.ip_address(parsed.hostname or '')
        port = parsed.port if parsed.port is not None else 80
    except ValueError as error:
        raise ValueError('Invalid loopback address or port.') from error
    if not address.is_loopback or port < 1:
        raise ValueError('Only literal IPv4/IPv6 loopback targets are allowed.')
    return str(address), port, (parsed.path or '/') + ('?' + parsed.query if parsed.query else '')

def one(host, port, path):
    start = time.perf_counter()
    connection = http.client.HTTPConnection(host, port, timeout=3)
    try:
        connection.request('GET', path, headers={'User-Agent':'ArchForge-Local-Benchmark/1','Connection':'close','Accept':'*/*'})
        response = connection.getresponse()
        # Measure arrival of response headers, not body download time or server CPU.
        return str(response.status), (time.perf_counter()-start)*1000
    except (OSError, http.client.HTTPException, ValueError):
        return 'error', None
    finally:
        connection.close()

def run(url, rps, seconds, concurrency):
    if not (1 <= rps <= 100 and 1 <= seconds <= 30 and 1 <= concurrency <= 20):
        raise ValueError('Limits: 1–100 RPS, 1–30 seconds, 1–20 concurrent requests.')
    host, port, path = target(url)
    statuses = Counter()
    durations = []
    pending = set()
    start = time.perf_counter()
    end = start + seconds
    def collect(done):
        for future in done:
            status, duration = future.result()
            statuses[status] += 1
            if status.startswith('2') and duration is not None:
                durations.append(duration)
    with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool:
        for i in range(rps*seconds):
            due = start + i/rps
            now = time.perf_counter()
            if now >= end: break
            if due > now: time.sleep(due-now)
            done = {future for future in pending if future.done()}
            collect(done); pending -= done
            # Do not accumulate a client-side queue or burst when concurrency is full.
            if len(pending) >= concurrency: continue
            pending.add(pool.submit(one, host, port, path))
        collect(concurrent.futures.as_completed(pending))
    remaining = end - time.perf_counter()
    if remaining > 0: time.sleep(remaining)
    elapsed = max(.001, time.perf_counter()-start)
    durations.sort()
    return {'version':'archforge-load-report-v1','durationSeconds':elapsed,'requestedRps':rps,
            'requests':sum(statuses.values()),'success':len(durations),
            'meanMs':statistics.mean(durations) if durations else None,
            'p95Ms':durations[math.ceil(.95*len(durations))-1] if durations else None,
            'statuses':dict(statuses)}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', required=True, help='Explicit local HTTP GET target (loopback IP only).')
    parser.add_argument('--rps', type=int, default=10)
    parser.add_argument('--seconds', type=int, default=5)
    parser.add_argument('--concurrency', type=int, default=4)
    parser.add_argument('--output', default='archforge-load-report.json')
    parser.add_argument('--confirm-authorized', action='store_true', help='Confirm permission to load-test the chosen endpoint.')
    args = parser.parse_args()
    if not args.confirm_authorized: parser.error('Explicit --confirm-authorized is required.')
    try: report = run(args.url, args.rps, args.seconds, args.concurrency)
    except ValueError as error: parser.error(str(error))
    with Path(args.output).open('x', encoding='utf-8') as file:
        json.dump(report, file, indent=2)
    print(f"Saved {args.output}; {report['success']}/{report['requests']} successful requests.")
if __name__ == '__main__': main()

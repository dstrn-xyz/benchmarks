<p align="center">
  <a href="https://framework.dstrn.xyz" target="_blank"><img src="https://raw.githubusercontent.com/dstrn-xyz/docs/refs/heads/main/.images/text_logo.png" width="400"></a>
</p>
<p align="center">
a fully integrated javascript application framework built around architectural consistency, deterministic behavior, and performance.
</p>

<p align="center">
  <a href="https://github.com/dstrn-xyz/framework/actions"><img src="https://github.com/dstrn-xyz/framework/actions/workflows/tests.yml/badge.svg" alt="build status"></a>
  <img src="https://img.shields.io/badge/version-0.21.0-d3ac5f" alt="version">
  <a href="https://raw.githubusercontent.com/dstrn-xyz/docs/refs/heads/main/LICENSE"><img src="https://img.shields.io/badge/license-apache%202.0-blue.svg" alt="license"></a>
  <img src="https://img.shields.io/badge/established_in-2019-d3ac5f" alt="established in 2019">
  <a href="https://dstrn.xyz"><img src="https://img.shields.io/badge/copyright-dstrn-d46a6a" alt="copyright"></a>
</p>

## about benchmarks

benchmark suite for dframework: internal subsystem and request cycle benchmarks (`npm run bench`), cross framework comparisons (`npm run compare`), and chart generation (`npm run graphs`). tabular results in [RESULTS.md](RESULTS.md), load generation and verification details in [METHODOLOGY.md](METHODOLOGY.md).
  
> [!NOTE] 
these numbers are not an absolute reference. hardware, node version, scheduler, and thermal state change results, so run the suite on your own machine before using them to judge production performance.

categories:

- **http benchmarks**: servers forked in isolated child processes under wrk (100 connections, pipelining 10). request cycle decomposition (json, tracked routes, dynamic params, query parsing), fullstack scenarios (middleware, sessions, templates in jit and aot modes), with plain-middleware and async-no-session controls.
- **micro benchmarks**: subsystem throughput at nanosecond granularity: router (static/dynamic/deep/404, 100 to 500 route tables), middleware dispatch, validation, orm hydration and query compilation, view rendering (cold jit, warmed jit, aot).
- **memory pressure**: heap/rss/external deltas over 1000 iteration batches plus sustained growth over 10 000 renders after gc.
- **cross-framework comparisons**: dframework vs node.js http, fastify, h3, hono, express, hyperexpress, uwebsockets, next.js on `/json` and `/ssr`, pipelined and non pipelined, each framework in its fastest recommended configuration for the identical result, single run (ordering indicative, margins not the claim).

## quick start

prerequisites: node.js v22+, wrk (`brew install wrk` on macos, `sudo apt install wrk` on linux). run on an idle machine; results vary with hardware, scheduler, node version, and thermal state.

```bash
cd dframework-benchmarks
npm ci            # benchmark dependencies
npm run setup     # clones tagged dframework into framework-source/, verifies wrk (pin with DFW_FRAMEWORK_REF=<tag-or-sha>)
npm run bench     # internal benchmarks
npm run compare   # cross-framework comparison (interactive selection by default)
npm run graphs    # comparison charts from results
```

quick profiles shortcut timing for smoke runs: `npm run bench -- --quick`, `npm run compare -- --quick`.

## running comparisons

```bash
npm run compare                                                   # interactive menu + live view
npm run compare -- --frameworks=dframework,uws --mode=json --quick
npm run compare -- --frameworks=dframework,hyperexpress --warmup=15 --duration=15 --concurrency=100
```

options: `--frameworks` (comma separated ids, `-f`), `--concurrency` (default 100, `-c`), `--threads` (default 4, `-t`), `--warmup` (default 15s, `-w`), `--duration` (default 15s per stage, `-d`), `--mode` (`both`/`json`/`ssr`, `-m`, shortcuts `--json`/`--ssr`), `--quick` (5s warmup/5s test, `-q`).

each framework runs warmup (both depths), then non pipelined (depth 1), then pipelined (depth 10), with peak rss tracked per stage. header and ssr parity are verified before measurement and abort the run on mismatch. artifacts land in `outputs/comparisons/<framework>.json`, stamped with run id, framework sha/version, node and wrk versions, competitor versions, and load parameters.

## running subsystem benchmarks

```bash
npm run bench                 # all internal benchmarks
npm run bench -- router       # filtered by name
npm run bench -- --quick      # quick profile
```

artifacts land in `outputs/results/results.json`.

## generating graphs

```bash
npm run graphs
npm run graphs -- --mode=pipelined --frameworks=dframework,hyperexpress
npm run graphs -- --mode=non_pipelined
```

options: `--mode` (`pipelined`/`non_pipelined`, shortcuts `--pipelined`/`--non-pipelined`), `--frameworks`, `--run=<runId>`. charts are generated only from files matching one run id and load configuration, and land in `outputs/graphs/comparison_<target>_<mode>_<throughput>.png`.

## headline comparison

<table>
<tr>
<td width="40%">

![frameworks comparison](assets/images/comparison.png)

</td>
<td width="60%" valign="top">

json pipelined (depth 10): dframework 1.32m req/s (93.7MB peak rss), uwebsockets 1.07m, hyperexpress 953.7k; node http based frameworks (node-http, fastify, h3, hono) cluster at 182k to 221k req/s. non pipelined (depth 1) the native transports cluster at the loopback bound (dframework 226.1k, uwebsockets 212.7k, hyperexpress 210.8k), so no lead is claimed there.

ssr (100 item loop): the bottleneck shifts to js execution and html string building. dframework's integrated view engine delivers 56.6k req/s pipelined / 52.6k non pipelined, ahead of marko on other engines (17.3k to 33.5k pipelined). full tables in [RESULTS.md](RESULTS.md); cross-framework tables publish no latency percentiles.

</td>
</tr>
</table>

## key findings

- **pipelining**: amortizing socket syscalls is the whole game at depth 10, 1.32m req/s json and 1.40m req/s compiled text for dframework. at depth 1, loopback round trips bound everyone.
- **templates**: cold jit is parse bound; warmed jit and production aot are within noise of each other at steady state in the published run, so no aot advantage is claimed there. over http, template scenarios sit at 144k to 173k req/s regardless of mode or middleware.
- **router**: latency follows path depth, not table size (100 vs 500 routes indistinguishable, ~555ns); misses abort early (178ns).
- **middleware**: dispatch itself costs ~50ns per layer in isolation. the http request cycle controls establish that header-mutating middleware (cors `res.set`, 562k vs 1.14m plain control) is the expensive part, not dispatch.
- **async**: the async-no-session control (251.6k) matches session+ json (230.6k), establishing the promise lifecycle, not the session lookup, as the async cost.
- **memory**: +74.2KB heap after gc over 10 000 template renders; no retention growth.

<a name="license"></a>

# license

[apache 2.0](https://github.com/dstrn-xyz/docs/blob/main/LICENSE)

developed by dstrn. copyright 2019-2026 dstrn.

# benchmark methodology and architecture

load generation, verification, and process isolation for the dframework benchmarks. results in [RESULTS.md](RESULTS.md), running instructions in [README.md](README.md).

## measurement protocol

each framework is measured in its fastest recommended configuration for the identical result (same `/json` payload, same byte exact `/ssr` render). per framework tuning its recommended setup provides (e.g. a response schema, disabled etag generation) is part of the measurement, not an asymmetry to remove. load parameters are identical across frameworks (comparison defaults: concurrency 100, 4 client threads, 15s warmup and 15s measurement per stage; `--quick` shortens both to 5s).

each comparison is a single run: published numbers indicate ordering, small gaps read as ties, and only wide margins support a lead claim.

## load generation and loopback constraints

the client must not be the bottleneck, though on a single machine setup it is difficult. client and server still share one machine over loopback (127.0.0.1), which imposes two regimes:

- **non pipelined (depth 1)**: each connection is a synchronous request/response ping pong. by little's law (throughput = concurrency / latency), throughput is bounded by end to end round trip time: socket syscalls, kernel loopback traversal, event loop wakeups, and scheduling on shared cores dominate even when server execution takes microseconds. depth 1 therefore is bottlenecked and measures loopback latency and scheduler responsiveness more than server capacity.
- **pipelined (depth 10)**: batched writes amortize syscalls and round trips, so the server saturates its routing/serialization pipeline and client cpu stays low. depth 10 measures transport throughput, router efficiency, and memory under saturation.

both modes are preserved because they measure different things. on this shared-machine setup, wrk mean latency includes client side stalls and percentiles are histogram quantized at sub millisecond scale, so latency is a coarse estimate (missing percentiles render as `n/a`, never literal zero) and throughput (counted completions behind error gating) is the reliable measure. separated load generation on a direct link would remove the contention and is not available here.

## verification and parity

before measurement, every selected framework is checked and a failure aborts the run with the framework named (no framework is silently dropped; examined count is asserted equal to selected count):

- **header parity** (`/json` and `/ssr`): status 200, content-type (`application/json` / `text/html`), content-length present and equal to the body byte length, date header parseable. connection, keep-alive, transfer-encoding, and etag parity are not gated.
- **ssr parity**: the dframework view engine render and the marko render are byte compared, and `/ssr` fetched over http from every forked framework is byte compared against that reference; one differing byte aborts the run naming the framework and offset. the committed compiled template at `src/compare/templates/ssr.marko.js` is the marko source of truth (no `.marko` source retained, no build step regenerates it).

## process isolation and memory tracking

all servers run as isolated forked child processes. comparison children get `--expose-gc` and receive gc requests over ipc between stages; the comparison host does not run under `--expose-gc`. request cycle bench servers likewise answer gc/memory over ipc, so their figures are measured in the server child. the microbenchmark runner (`npm run bench`) runs with `--expose-gc`, so host gc applies there only.

per framework lifecycle: startup and port binding over ipc, then warmup at both depths (full warmup duration each), then settle with ipc gc, then measured stages, then graceful termination before the next framework. peak rss per stage is seeded at zero at stage start (never carried between stages), sampled during the stage from ipc memory reports polled every 250ms plus `ps` queries at stage boundaries; a stage with no sample records no peak.

## run identity, errors, and closed loop validation

each comparison run clears prior outputs, generates a run id, and stamps every artifact with it plus framework source sha/version, node and wrk versions, installed competitor versions (including marko), and full load parameters. framework source resolves in order: `DFW_FRAMEWORK_PATH` override, setup pinned `framework-source/` checkout, installed `node_modules/@dstrn/framework`, or sibling `../dframework` (see `src/lib/imports.js`).

wrk errors are stored per stage. a stage is rejected, failing its framework pass and exiting the comparison nonzero, when its error rate exceeds 1% of completed requests, when it completes zero requests, or when closed loop validation fails. validation applies little's law: implied in flight (latency * throughput, mean and median recorded separately) must not exceed concurrency * depth (2% tolerance). when the lower implied value exceeds the bound the stage is inconsistent and rejected; when only the higher exceeds it, the latency series diverge, throughput stands, and latency is recorded as missing instead of published. warmup stages are unmeasured and unguarded.

graphs are generated only from files matching exactly one run id and load configuration with the exact target fields present.

## running

defaults: comparison concurrency 100, 4 threads, 15s warmup/15s measurement (`--quick`: 5s/5s); subsystem http scenarios 2s warmup/5s measurement at concurrency 100, pipelining 10 (quick: 5s/5s), microbenchmark repetitions 3 (1 under `--quick`). full commands and options in [README.md](README.md).

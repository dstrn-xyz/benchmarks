# benchmark results

complete results for the dframework suite: cross-framework comparisons, http request cycle benchmarks, subsystem micro benchmarks, and memory pressure benchmarks. load generation and verification details in [METHODOLOGY.md](METHODOLOGY.md), suite configuration in [README.md](README.md).

## benchmark environment

```txt
cpu: Apple M5 (10-core CPU, 10-core GPU, 16-core Neural Engine)
ram: 32GB Unified RAM
os: macOS 26.6.2 (25G83)
node: v22.9.0
dframework: v0.21.0
wrk: 4.2.0
```

runs published here: 15s warmup, 15s measurement, concurrency 100, pipelining 10 and compare 15s warmup, 15s measurement per stage, concurrency 100, 4 threads, both modes. each comparison is a single run, so numbers indicate ordering rather than absolutes and small gaps read as ties (see METHODOLOGY.md).

## cross framework comparison

every framework runs in its fastest recommended configuration for the identical result (same `/json` payload, same byte exact `/ssr` render), under identical load (wrk, 100 connections, 4 client threads). non pipelined is depth 1 (round trip latency), pipelined is depth 10 (transport throughput). peak rss is tracked per stage. latency cells marked n/a were dropped by closed loop validation as unreliable (see METHODOLOGY.md); throughput is unaffected.

### json mode

minimal payload `{ message: 'Hello, World!' }`, including each framework's recommended serialization fast path where its setup provides one (e.g. fastify response schema).

| framework    | non pipelined (req/s) | non pipelined latency | non pipelined peak rss | pipelined (req/s) | pipelined latency | pipelined peak rss |
| ------------ | --------------------- | --------------------- | ---------------------- | ----------------- | ----------------- | ------------------ |
| dframework   | 226.1k                | 0.43ms                | 88.6MB                 | 1.32m             | 0.36ms            | 93.7MB             |
| uws          | 212.7k                | 0.46ms                | 57.7MB                 | 1.07m             | 0.50ms            | 57.8MB             |
| hyperexpress | 210.8k                | 0.47ms                | 69.5MB                 | 953.7k            | 0.55ms            | 71.7MB             |
| node-http    | 140.0k                | n/a                   | 104.2MB                | 220.5k            | 3.74ms            | 106.0MB            |
| fastify      | 132.9k                | n/a                   | 105.8MB                | 206.4k            | 4.13ms            | 107.4MB            |
| h3-router    | 122.7k                | n/a                   | 107.1MB                | 191.2k            | 4.65ms            | 109.8MB            |
| hono         | 121.7k                | n/a                   | 105.4MB                | 182.3k            | 5.01ms            | 107.1MB            |
| express      | 29.5k                 | n/a                   | 219.9MB                | 35.1k             | n/a               | 222.0MB            |
| next         | 7.0k                  | n/a                   | 323.2MB                | 9.1k              | n/a               | 329.1MB            |

native transports exceed 950k req/s pipelined while node http based frameworks plateau at 182k to 221k req/s on stream wrapping and parser overhead, regardless of handler minimality. non pipelined, the native transports cluster at the loopback round trip bound (211k to 226k req/s), so no lead is claimed there.

### ssr mode

html document with a 100 item iteration loop. dframework renders via its integrated view engine; all others render the byte identical page with marko (verified byte exact, see METHODOLOGY.md).

| framework    | non pipelined (req/s) | non pipelined latency | non pipelined peak rss | pipelined (req/s) | pipelined latency | pipelined peak rss |
| ------------ | --------------------- | --------------------- | ---------------------- | ----------------- | ----------------- | ------------------ |
| dframework   | 52.6k                 | 1.89ms                | 124.5MB                | 56.6k             | 10.22ms           | 127.8MB            |
| uws          | 33.0k                 | 3.03ms                | 93.5MB                 | 33.5k             | 17.38ms           | 95.0MB             |
| node-http    | 29.4k                 | n/a                   | 115.1MB                | 32.7k             | n/a               | 118.1MB            |
| fastify      | 28.4k                 | n/a                   | 116.7MB                | 31.6k             | n/a               | 119.0MB            |
| hono         | 27.5k                 | n/a                   | 132.8MB                | 30.8k             | n/a               | 134.6MB            |
| h3-router    | 24.7k                 | n/a                   | 127.9MB                | 29.3k             | n/a               | 129.6MB            |
| hyperexpress | 32.9k                 | 3.04ms                | 110.0MB                | 22.7k             | 25.36ms           | 115.4MB            |
| express      | 15.4k                 | n/a                   | 222.0MB                | 17.3k             | n/a               | 224.8MB            |
| next         | 5.5k                  | n/a                   | 336.9MB                | 7.1k              | n/a               | 357.0MB            |

rendering is cpu bound js execution, so transport choice barely matters (marko hosts plateau at 22.7k to 33.5k req/s pipelined on native and node transports alike) and the integrated engine leads at 56.6k req/s.

## http request cycle benchmarks

each scenario forks dframework in an isolated child under wrk (100 connections, pipelining 10). percentages are relative to `raw node` (`http.createServer`, minimal json). missing percentiles are `n/a`: wrk histogram quantization at sub-millisecond scale records no percentile rather than a literal zero (see METHODOLOGY.md).

| scenario             | conc | req/sec | avg    | p50    | p95     | p99     | max      | stdev   | rss delta | % of raw node |
| -------------------- | ---- | ------- | ------ | ------ | ------- | ------- | -------- | ------- | --------- | ------------- |
| raw node             | 100  | 214.0k  | 3.51ms | 2.72ms | 4.72ms  | 22.45ms | 212.04ms | 9.24ms  | +37.2MB   | 100.0%        |
| json                 | 100  | 1.35m   | 0.34ms | 0.72ms | n/a     | n/a     | 3.84ms   | 0.23ms  | +0B       | 633.0%        |
| tracked (.track)     | 100  | 488.5k  | 1.10ms | 1.60ms | n/a     | n/a     | 6.07ms   | 0.51ms  | +656.0KB  | 228.3%        |
| 3mw + json           | 100  | 562.1k  | 1.02ms | 1.14ms | n/a     | n/a     | 7.55ms   | 0.49ms  | +0B       | 262.7%        |
| 3mw plain + json (control) | 100  | 1.14m   | 0.32ms | n/a    | n/a     | n/a     | 5.40ms   | 0.32ms  | +0B       | 533.1%        |
| session + json       | 100  | 230.6k  | 2.58ms | 2.93ms | n/a     | n/a     | 12.06ms  | 1.41ms  | +0B       | 107.8%        |
| async no session (control) | 100  | 251.6k  | 2.43ms | 2.56ms | n/a     | n/a     | 14.44ms  | 1.43ms  | +0B       | 117.6%        |
| dynamic :id          | 100  | 882.9k  | 0.62ms | 0.90ms | n/a     | n/a     | 8.40ms   | 0.35ms  | +0B       | 412.6%        |
| query parsing        | 100  | 835.2k  | 0.65ms | 0.92ms | n/a     | n/a     | 5.74ms   | 0.31ms  | +0B       | 390.3%        |
| compiled text        | 100  | 1.40m   | 0.41ms | 0.48ms | n/a     | n/a     | 4.72ms   | 0.23ms  | +0B       | 652.3%        |
| template (jit)       | 100  | 173.2k  | 3.57ms | 3.47ms | 9.43ms  | n/a     | 12.50ms  | 2.06ms  | +0B       | 80.9%         |
| 3mw + template (jit) | 100  | 144.0k  | 4.30ms | 4.02ms | 9.55ms  | 17.86ms | 37.44ms  | 2.67ms  | +0B       | 67.3%         |
| template (aot)       | 100  | 171.0k  | 3.63ms | 3.53ms | 9.65ms  | n/a     | 13.30ms  | 2.10ms  | +0B       | 79.9%         |
| 3mw + template (aot) | 100  | 156.0k  | 3.88ms | 3.67ms | 7.67ms  | 11.25ms | 22.79ms  | 2.21ms  | +0B       | 72.9%         |

- middleware: three plain middleware cost almost nothing (1.14m vs 1.35m json); adding the cors middleware's `res.set` header mutation drops throughput to 562.1k. header mutation forcing dynamic response serialization is the established cost, not dispatch (the plain control isolates it).
- async: `session + json` (230.6k) and the `async no session` control (251.6k) are within ~8% of each other, so the async promise lifecycle is essentially the whole cost and the session lookup itself is marginal. neither reaches the earlier hypothesis that session work dominated.
- dynamic `:id` and query parsing pay string slicing and allocation per request (882.9k / 835.2k) where static paths avoid it. template scenarios stay cpu bound on html generation, so middleware and jit/aot mode move them comparatively little (144k to 173k across all four).

## subsystem micro benchmarks

in process loops under node `--expose-gc`. router and middleware scenarios construct fresh request/response objects inside the timed operation, so they measure inclusive dispatch plus construction.

### router dispatch

| scenario           | ops/sec | avg   | median | p95    | p99    |
| ------------------ | ------- | ----- | ------ | ------ | ------ |
| static O(1) lookup | 2.44m   | 410ns | 377ns  | 461ns  | 1.04us |
| dynamic :id trie   | 1.70m   | 588ns | 548ns  | 673ns  | 1.21us |
| deep dynamic path  | 1.25m   | 801ns | 755ns  | 922ns  | 1.67us |
| 404 miss           | 5.61m   | 178ns | 156ns  | 198ns  | 281ns  |
| 100 routes         | 1.79m   | 557ns | 520ns  | 645ns  | 1.35us |
| 500 routes         | 1.81m   | 554ns | 514ns  | 598ns  | 1.14us |

latency follows path segment depth, not route table size: 100 and 500 routes are indistinguishable (557ns vs 554ns), each segment costs one trie step, and misses abort at the first unmatched segment (178ns).

### middleware pipeline

| scenario      | ops/sec | avg   | median | p95    | p99    |
| ------------- | ------- | ----- | ------ | ------ | ------ |
| 1 middleware  | 3.56m   | 281ns | 207ns  | 249ns  | 415ns  |
| 5 middleware  | 2.05m   | 488ns | 375ns  | 499ns  | 749ns  |
| 10 middleware | 1.36m   | 737ns | 630ns  | 755ns  | 1.21us |
| 5 mutating    | 2.11m   | 475ns | 393ns  | 476ns  | 935ns  |

dispatch costs ~50ns per added layer inclusive of setup, and mutating middleware is indistinguishable from passthrough (monomorphic shapes keep inline caches hot). the http cost of middleware therefore comes from what the middleware does (the request cycle control above isolates header mutation), not from dispatch.

### validation engine

| scenario                | ops/sec | avg    | median | p95    | p99    |
| ----------------------- | ------- | ------ | ------ | ------ | ------ |
| simple 3 rules (pass)   | 2.92m   | 342ns  | 337ns  | 379ns  | 462ns  |
| simple 3 rules (fail)   | 2.22m   | 450ns  | 421ns  | 504ns  | 629ns  |
| complex 10 rules (pass) | 343.0k  | 2.92us | 2.84us | 2.96us | 3.63us |
| complex 10 rules (fail) | 314.1k  | 3.18us | 3.09us | 3.26us | 3.93us |

cost scales linearly with rule count (~368ns per added rule passing); failing inputs pay for error collection (~32% on 3 rules, ~9% on 10).

### orm and query builder

| scenario           | ops/sec | avg      | median   | p95      | p99      |
| ------------------ | ------- | -------- | -------- | -------- | -------- |
| hydrate 1 row      | 8.55m   | 117ns    | 118ns    | 119ns    | 202ns    |
| hydrate 100 rows   | 44.6k   | 22.44us  | 21.63us  | 23.71us  | 56.50us  |
| hydrate 1000 rows  | 4.4k    | 226.97us | 219.17us | 259.76us | 270.47us |
| qb chain .get() (builder only) | 1.15m   | 867ns    | 781ns    | 948ns    | 1.41us |
| sql generation     | 1.46m   | 686ns    | 588ns    | 921ns    | 1.75us |
| toJSON             | 5.53m   | 181ns    | 167ns    | 209ns    | 251ns    |
| toJSON + relations | 6.15m   | 163ns    | 168ns    | 168ns    | 210ns    |

hydration scales at ~227ns per row (property copying dominates). `qb chain .get()` is builder only against a mock database (no sql executes) and must not be read as query time. `toJSON` with relations is no slower than without in this run, so no relation traversal penalty is established.

### template rendering

cold jit (first compile, no cache), warmed jit (cached compiled module), production aot (precompiled `.dc` modules loaded at boot).

**jit mode (cold start, no cache)**

| scenario       | ops/sec | avg      | median   | p95      | p99      |
| -------------- | ------- | -------- | -------- | -------- | -------- |
| static html    | 15.0k   | 66.62us  | 64.63us  | 73.47us  | 92.09us  |
| 20 expressions | 7.6k    | 131.48us | 125.67us | 138.71us | 391.50us |
| foreach 100    | 10.9k   | 91.68us  | 88.09us  | 98.47us  | 230.76us |
| nested layout  | 3.4k    | 290.45us | 285.17us | 314.30us | 569.51us |
| complex page   | 5.2k    | 191.67us | 184.09us | 207.51us | 453.97us |

**jit mode (warmed, cached)**

| scenario       | ops/sec | avg    | median | p95    | p99    |
| -------------- | ------- | ------ | ------ | ------ | ------ |
| static html    | 4.00m   | 250ns  | 250ns  | 292ns  | 375ns  |
| 20 expressions | 844.5k  | 1.18us | 1.13us | 1.29us | 1.46us |
| foreach 100    | 324.1k  | 3.09us | 2.92us | 3.17us | 3.84us |
| nested layout  | 4.12m   | 243ns  | 213ns  | 255ns  | 337ns  |
| complex page   | 269.6k  | 3.71us | 3.63us | 3.88us | 4.63us |

**aot mode (production, precompiled)**

| scenario       | ops/sec | avg     | median   | p95      | p99      |
| -------------- | ------- | ------- | -------- | -------- | -------- |
| static html    | 4.26m   | 235ns   | 216ns    | 258ns    | 382ns    |
| 20 expressions | 828.3k  | 1.21us  | 1.17us   | 1.30us   | 1.51us   |
| foreach 100    | 292.0k  | 3.42us  | 3.34us   | 3.59us   | 4.22us   |
| foreach 1000   | 31.4k   | 31.83us | 30.71us  | 33.30us  | 78.38us  |
| nested layout  | 4.41m   | 227ns   | 207ns    | 249ns    | 332ns    |
| complex page   | 251.0k  | 3.98us  | 3.84us   | 4.18us   | 4.97us   |

cold jit is parse bound (directive scanning, ast, `new Function()`). warmed jit and aot are within noise of each other in this run: aot leads on static/nested, warmed jit leads on foreach/complex, so no aot advantage at steady state is established; both spend their time iterating data and interpolating.

## memory pressure benchmarks

1000 iteration batches (heap/rss/external deltas) plus sustained growth over 10 000 renders. the `1000 request objects` row retains real request objects; it establishes no pooling conclusion.

| scenario               | heap delta | rss delta | external delta |
| ---------------------- | ---------- | --------- | -------------- |
| 1000 request objects (real, retained) | +365.1KB | +0B       | -20.1KB        |
| 1000 router dispatches | +129.6KB   | +272.0KB  | +0B            |
| 1000 template renders  | +50.2KB    | +1.4MB    | -961B          |
| 1000 model hydrations  | +26.4KB    | +112.0KB  | +0B            |

sustained heap growth over 10 000 template renders after gc: +74.2KB, confirming compiled view functions do not retain execution contexts across renders.

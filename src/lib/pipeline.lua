-- copyright 2019-2026 dstrn
-- licensed under the apache license, version 2.0
-- https://www.apache.org/licenses/LICENSE-2.0

init = function(args)
  local depth = tonumber(args[1]) or 1
  local req = wrk.format(nil, wrk.path, nil, nil)
  if depth > 1 then
    local reqs = {}
    for i = 1, depth do
      reqs[i] = req
    end
    pipeline_req = table.concat(reqs)
  else
    pipeline_req = req
  end
end

request = function()
  return pipeline_req
end

done = function(summary, latency, requests)
  local function pct(p)
    local v = latency:percentile(p)
    if v == nil or v < 0 then
      return 0
    end
    return v / 1000
  end
  local p50 = pct(50)
  local p95 = pct(95)
  local p99 = pct(99)
  local max = latency.max / 1000
  local mean = latency.mean / 1000
  local stdev = latency.stdev / 1000

  local total_errors = summary.errors.connect + summary.errors.read + summary.errors.write + summary.errors.status + summary.errors.timeout
  local duration_sec = summary.duration / 1000000
  local rps = 0
  if duration_sec > 0 then
    rps = summary.requests / duration_sec
  end

  io.write(string.format(
    "__METRICS_JSON__{ \"requests\": %d, \"duration\": %f, \"rps\": %f, \"avgMs\": %f, \"medianMs\": %f, \"p95Ms\": %f, \"p99Ms\": %f, \"maxMs\": %f, \"stddevMs\": %f, \"errors\": %d, \"connect\": %d, \"read\": %d, \"write\": %d, \"status\": %d, \"timeout\": %d, \"bytes\": %d }\n",
    summary.requests, duration_sec, rps, mean, p50, p95, p99, max, stdev, total_errors,
    summary.errors.connect, summary.errors.read, summary.errors.write, summary.errors.status, summary.errors.timeout,
    summary.bytes
  ))
end
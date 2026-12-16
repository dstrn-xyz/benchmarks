/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

function parseFlag(arg, nextArg) {
  const prefixLen = arg.startsWith('--') ? 2 : 1;
  const eqIdx = arg.indexOf('=');
  if (eqIdx >= 0) {
    return { key: arg.slice(prefixLen, eqIdx), value: arg.slice(eqIdx + 1), consumedNext: false };
  }
  const key = arg.slice(prefixLen);
  if (nextArg !== undefined && !nextArg.startsWith('-')) {
    return { key, value: nextArg, consumedNext: true };
  }
  return { key, value: true, consumedNext: false };
}

function getEnvValue(key, checkDirect = true) {
  if (checkDirect && process.env[key] !== undefined && process.env[key] !== '') {
    return process.env[key];
  }
  const npmVal = process.env[`npm_config_${key}`];
  if (npmVal !== undefined && npmVal !== '') return npmVal;
  return null;
}

function isTruthy(val) {
  return val === 'true' || val === '1' || val === true;
}

export function parseCliArgs(rawArgs = process.argv.slice(2)) {
  const flags = {};
  const positional = [];

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === '--') continue;

    if (arg.startsWith('-') && arg.length > 1) {
      const parsed = parseFlag(arg, rawArgs[i + 1]);
      flags[parsed.key] = parsed.value;
      if (parsed.consumedNext) i++;
    } else {
      positional.push(arg);
    }
  }

  const get = (keys, envKey = null) => {
    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const k of keyList) {
      if (flags[k] !== undefined) return flags[k];
    }
    if (envKey) {
      const val = getEnvValue(envKey, true);
      if (val !== null) return val;
    }
    for (const k of keyList) {
      const val = getEnvValue(k, false);
      if (val !== null) return val;
    }
    return null;
  };

  const has = (keys, envKey = null) => {
    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const k of keyList) {
      if (flags[k] !== undefined && flags[k] !== false) return true;
    }
    if (envKey && isTruthy(getEnvValue(envKey, true))) return true;
    for (const k of keyList) {
      if (isTruthy(getEnvValue(k, false))) return true;
    }
    return false;
  };

  return { flags, positional, get, has };
}

/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

export const PORT_TIMEOUT_MS = 300000;

// a send to a closed channel reports failure as an async error event on the child rather than a synchronous throw, and an unhandled error event crashes the parent
export function guardChild(child) {
  child.on('error', () => { });
  return child;
}

export function waitForPort(child, { timeoutMs = PORT_TIMEOUT_MS, timeoutMessage, exitMessage } = {}) {
  return new Promise((resolve, reject) => {
    let stderr = '';
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => {
      reject(new Error(timeoutMessage ? timeoutMessage(stderr) : 'timeout waiting for port'));
    }, timeoutMs);
    child.on('message', (msg) => {
      if (msg && msg.type === 'port') {
        clearTimeout(timer);
        resolve(msg.port);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      const message = exitMessage ? exitMessage(code, stderr) : null;
      if (message != null) reject(new Error(message));
    });
  });
}

export function requestGc(child) {
  if (!child || child.exitCode !== null || child.connected === false) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.removeListener('message', handler);
      resolve();
    }, 1000);
    const handler = (msg) => {
      if (msg && msg.type === 'gc_done') {
        clearTimeout(timer);
        child.removeListener('message', handler);
        resolve();
      }
    };
    child.on('message', handler);
    try {
      child.send('gc');
    } catch {
      clearTimeout(timer);
      child.removeListener('message', handler);
      resolve();
    }
  });
}

export function requestMem(child) {
  if (!child || child.exitCode !== null || child.connected === false) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.removeListener('message', handler);
      resolve(null);
    }, 1000);
    const handler = (msg) => {
      if (msg && msg.type === 'mem') {
        clearTimeout(timer);
        child.removeListener('message', handler);
        resolve(msg);
      }
    };
    child.on('message', handler);
    try {
      child.send('mem');
    } catch {
      clearTimeout(timer);
      child.removeListener('message', handler);
      resolve(null);
    }
  });
}

export async function stopChild(child, { timeoutMs = 2000 } = {}) {
  if (!child || child.exitCode !== null) return;
  child.on('error', () => { });
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { }
      resolve();
    }, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.send('done');
    } catch {
      clearTimeout(timer);
      try { child.kill('SIGKILL'); } catch { }
      resolve();
    }
  });
}

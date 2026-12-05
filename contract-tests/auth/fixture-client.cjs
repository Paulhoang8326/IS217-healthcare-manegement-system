const {spawn} = require('node:child_process');
const readline = require('node:readline');

// A broken fixture must fail the run promptly, never hang or shift replies onto another request.
module.exports = (command, args, {name = command, timeoutMs = 20000, env = process.env} = {}) => {
  const child = spawn(command, args, {env, stdio:['pipe','pipe','pipe']});
  const pending = [];
  let failure, stderr = '', closing = false;
  const abort = error => {
    failure ||= error;
    for (const request of pending.splice(0)) {
      clearTimeout(request.timer);
      request.reject(failure);
    }
    child.kill();
  };
  child.on('error', error => abort(new Error(`${name} fixture failed to start: ${error.message}`)));
  child.stdin.on('error', error => abort(new Error(`${name} fixture input failed: ${error.message}`)));
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8192); });
  child.on('close', (code, signal) => {
    if (!closing || pending.length) abort(new Error(`${name} fixture exited ${code ?? signal}: ${stderr}`));
  });
  readline.createInterface({input:child.stdout}).on('line', line => {
    const request = pending.shift();
    if (!request) return;
    clearTimeout(request.timer);
    try { request.resolve(JSON.parse(line)); }
    catch (error) {
      pending.unshift(request);
      abort(new Error(`${name} fixture returned invalid JSON: ${error.message}`));
    }
  });
  return {
    request(action) {
      if (failure) return Promise.reject(failure);
      if (closing) return Promise.reject(new Error(`${name} fixture is closed`));
      return new Promise((resolve,reject) => {
        const timer = setTimeout(() => abort(new Error(`${name} fixture timed out after ${timeoutMs}ms: ${action}`)), timeoutMs);
        pending.push({resolve,reject,timer});
        child.stdin.write(action+'\n', error => { if (error) abort(error); });
      });
    },
    close() { closing = true; child.stdin.end(); },
    abort,
  };
};

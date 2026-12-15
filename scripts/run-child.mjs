import { spawn } from "node:child_process";

// Children run in their own process group so a timeout can kill descendants
// (compiler workers etc.) rather than leaving them running after the hook.
const running = new Set();

export function killAll() {
  for (const child of running) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // Already exited.
    }
  }
}

export function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      ...options,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    running.add(child);
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => {
      running.delete(child);
      resolve({ ok: false, output: String(error) });
    });
    child.on("close", (code) => {
      running.delete(child);
      resolve({ ok: code === 0, output: output.trim() });
    });
  });
}

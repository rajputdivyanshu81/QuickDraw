import { cli, defineAgent } from '@livekit/agents';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'node:http';
import { runInterview } from './interview.js';

dotenv.config({ path: path.join(process.cwd(), '.env') });

export default defineAgent({ entry: runInterview });

// @ts-ignore - LiveKit ServerOptions type mismatch in 1.5.0
cli.runApp({ 
  agent: fileURLToPath(import.meta.url),
  numIdleProcesses: 0,
  // A small or busy computer needs longer than the usual 10 seconds, and LiveKit does not try a second time for that call.
  // The site waits one minute for the AI, so more is no use.
  initializeProcessTimeout: 60_000,
  // Usually it takes no calls while the processor is 70% busy, and starting one call is enough for that. LiveKit offers a
  // call only once, so the person would sit there without an AI. A slow start is better. So this tells only how many calls
  // it has, and LiveKit picks the program with fewer. It stays below 0.5, because LiveKit itself skips a program that says
  // 0.9, and then it does not matter what loadThreshold is.
  loadFunc: async ({ activeJobs }: { activeJobs: unknown[] }) => activeJobs.length / (activeJobs.length + 10) / 2,
  loadThreshold: Infinity,
});

// Dummy HTTP server so Render can deploy this as a Free "Web Service"
// We only start this in the master process, not in LiveKit child processes
const isChildProcess = process.argv.some(arg => arg.includes('job_proc_lazy_main.js') || arg.includes('job_main.js'));
if (!isChildProcess) {
  const port = process.env.PORT || 8080;
  http.createServer((req, res) => {
    res.writeHead(200);
    res.end('AI Agent is running!');
  }).listen(port, () => {
    console.log(`Health check server listening on port ${port}`);
  });
}

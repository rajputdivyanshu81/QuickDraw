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

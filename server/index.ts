import { createPokerServer, defaultPaths, getLanOrigins } from './app.js';

const port = Number.parseInt(process.env.PORT ?? '3000', 10);
const { dataDir, clientDir } = defaultPaths();
const server = await createPokerServer({ dataDir, clientDir });
const actualPort = await server.start(Number.isFinite(port) ? port : 3000);

console.log('\n德州扑克盲注计时系统已启动');
console.log(`本机入口: http://localhost:${actualPort}`);
for (const origin of getLanOrigins(actualPort)) {
  console.log(`局域网入口: ${origin}`);
  console.log(`  大屏: ${origin}/display`);
  console.log(`  控制: ${origin}/control`);
}
console.log('按 Ctrl+C 停止服务\n');

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await server.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

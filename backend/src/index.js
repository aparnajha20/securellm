import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { failStaleScans } from './services/scanService.js';
import { syncLibrary } from './services/librarySync.js';

await syncLibrary();
const app = createApp();
const server = app.listen(config.port, () => console.log(`[securellm] API listening on :${config.port}`));
const watchdog = setInterval(() => failStaleScans().catch((e) => console.error('[watchdog]', e.message)), 60 * 1000);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    clearInterval(watchdog);
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}

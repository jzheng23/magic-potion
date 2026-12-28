import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { startStaticServer } from './static-server.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT ?? process.argv[2] ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';

try {
  const staticServer = await startStaticServer({ root, port, host });
  console.log(`Magic Potion is simmering at ${staticServer.url}`);
  console.log('Press Ctrl+C to stop the local preview.');

  const shutdown = async () => {
    await staticServer.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error(`Could not start the preview: ${error.message}`);
  process.exitCode = 1;
}

import 'dotenv/config';
import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/prisma.js';
import { getISTClockNow } from './utils/istDate.util.js';
import queryCache from './utils/queryCache.js';

const PORT = Number(process.env.PORT || 5000);

let server;

async function startServer() {
  try {
    queryCache.clear();
    await connectDatabase();
    const ist = getISTClockNow();

    server = app.listen(PORT, () => {
      console.log(
        `[DevPath v2] Server listening on port ${PORT} | IST ${ist.dateString} ${ist.timeString}`
      );
    });
  } catch (err) {
    console.error('[DevPath v2] Failed to start server:', err);
    await disconnectDatabase();
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`[DevPath v2] Received ${signal}. Shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();

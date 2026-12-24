import os from 'node:os';
import path from 'node:path';
import { createApp } from './app.js';
import { createStore } from './store.js';

const root = path.resolve(import.meta.dirname, '..');
const port = Number(process.env.PORT) || 3000;
const dataFile = process.env.DATA_FILE || path.join(root, 'data', 'readings.json');

const app = createApp(createStore(dataFile), { staticDir: path.join(root, 'dist') });

app.listen(port, '0.0.0.0', (err) => {
  if (err) {
    console.error(
      err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other program or set PORT.` : err,
    );
    process.exit(1);
  }
  console.log(`\nRoom Speed Map is running\n  This laptop:  http://localhost:${port}`);
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    for (const a of addresses) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  Phone:        http://${a.address}:${port}  (${name})`);
    }
  }
});

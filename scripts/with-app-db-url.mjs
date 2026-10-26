// Runs a command with DATABASE_URL pointing at the restricted application role.
//
// Hosts such as Render hand out one owner connection string and cannot compose variables, so the
// app role's URL is derived here: same host and database as MIGRATION_DATABASE_URL, user
// luaflow_app, password APP_DB_PASSWORD. Usage: node scripts/with-app-db-url.mjs <command...>
import { spawn } from 'node:child_process';

const owner = process.env.MIGRATION_DATABASE_URL;
const password = process.env.APP_DB_PASSWORD;
if (!owner || !password) {
  console.error('with-app-db-url: MIGRATION_DATABASE_URL and APP_DB_PASSWORD are required.');
  process.exit(1);
}
const url = new URL(owner);
url.username = 'luaflow_app';
url.password = password;

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('with-app-db-url: no command given.');
  process.exit(1);
}
const child = spawn(command, args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DATABASE_URL: url.toString() },
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});

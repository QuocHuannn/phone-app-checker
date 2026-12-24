// `@mtcute/node` imports `better-sqlite3` when it loads, for a storage class this project does not use: Telegram
// sessions are opened with Node's own SQLite (src/adapters/telegram-storage.ts). This file takes the module's place
// (see "overrides" in package.json), so that no native code is downloaded, compiled or shipped.
export default function betterSqlite3() {
  throw new Error('better-sqlite3 is not part of phone-app-checker: open the database with node:sqlite.');
}

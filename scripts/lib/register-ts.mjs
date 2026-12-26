/**
 * Registers the extensionless-.ts resolve hook (ts-hooks.mjs). Use via:
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs <script.mjs>
 * so a Node script can import the real app source (adapters, fixtureBuild) that
 * uses Vite-style extensionless imports.
 *
 * Phase R2: also hands the data base (`DATA_BASE=r2|gh|<url>`, default R2) to the app's `src/sources/dataBase.ts`.
 */
import { register } from 'node:module';
import { installDataBase } from './dataBase.mjs';
register('./ts-hooks.mjs', import.meta.url);
installDataBase();

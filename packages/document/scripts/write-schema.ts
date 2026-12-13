// Regenerates schema/dial.schema.json from src/jsonSchema.ts. Run: pnpm --filter @adlucem/document schema
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildJsonSchema } from '../src/jsonSchema.ts';

const target = new URL('../schema/dial.schema.json', import.meta.url);
writeFileSync(target, JSON.stringify(buildJsonSchema(), null, 2) + '\n');
console.log('wrote', fileURLToPath(target));

import { runTypedTest } from './helpers/runTypedTest.mjs';

await runTypedTest(new URL('./appimagePackaging.test.ts', import.meta.url));

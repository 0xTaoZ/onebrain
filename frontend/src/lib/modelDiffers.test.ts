// Checks the "actual model differs from the chosen one" tag on messages.
// Run with: pnpm exec tsx src/lib/modelDiffers.test.ts
import assert from 'node:assert/strict';
import { modelDiffers } from './mappers';

// Aliases resolve to full ids: not a difference.
assert.equal(modelDiffers('sonnet', 'claude-sonnet-5-5'), false);
assert.equal(modelDiffers('opus', 'claude-opus-5-5'), false);
assert.equal(modelDiffers('claude-fable-5-2[1m]', 'claude-fable-5-2'), false);
assert.equal(modelDiffers('gpt-6.2-sol', 'openai/gpt-6.2-sol'), false);
// Auto settings and missing data never raise the tag.
assert.equal(modelDiffers('auto-gemini-3', 'gemini-3-flash-preview'), false);
assert.equal(modelDiffers(undefined, 'claude-sonnet-5-5'), false);
assert.equal(modelDiffers('opus', undefined), false);
// A real fallback is reported.
assert.equal(modelDiffers('opus', 'claude-sonnet-5-5'), true);
assert.equal(modelDiffers('gemini-3.1-pro-preview', 'gemini-3.5-flash'), true);
console.log('modelDiffers: ok');

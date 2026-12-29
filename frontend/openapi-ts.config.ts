import { defineConfig } from '@hey-api/openapi-ts';

// Types, request functions and form checks are made from the API itself, so both sides always agree.
export default defineConfig({
  input: './openapi.json',
  output: { path: 'src/api', clean: true },
  plugins: ['@hey-api/client-fetch', '@hey-api/typescript', '@hey-api/sdk', { name: 'zod', requests: false, responses: false }],
});

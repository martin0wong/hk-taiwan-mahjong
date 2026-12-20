import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'hk-taiwan-mahjong-staging',
    entrypoint: './worker.js',
    compatibilityDate: '2026-12-16',
    compatibilityFlags: ['nodejs_compat'],
    workersDev: true,
    previewUrls: false,
    assets: { runWorkerFirst: ['/api/*'] },
    env: {
      UPSTASH_REDIS_REST_URL: bindings.secret(),
      UPSTASH_REDIS_REST_TOKEN: bindings.secret(),
    },
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.05 },
    },
  },
})

import { defineWranglerConfig } from 'wrangler/experimental-config'

// The cf CLI uses the Wrangler bundler for this plain JavaScript app.
export default defineWranglerConfig({
  assetsDirectory: '../public',
  types: { generate: false },
})

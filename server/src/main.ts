import { serve } from './server.ts'

// No model is set up in this version. A run then ends with a question that says so.
await serve({ providerFor: () => undefined, priceOf: () => undefined })

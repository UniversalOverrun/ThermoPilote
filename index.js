import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';

const gladys = new GladysIntegration();
const app = await createApp({
  gladys,
  base: process.env.GLADYS_HOST_API_URL,
  selector: process.env.GLADYS_INTEGRATION_SELECTOR,
  directory: process.env.DATA_DIR || '/data',
  log: logger,
});
gladys.handleShutdown(() => app.stop());
await gladys.connect();

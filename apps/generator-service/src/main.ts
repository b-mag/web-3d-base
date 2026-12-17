import { buildApp } from './app';
import { config } from './config';

const app = buildApp({ defaultParentDir: config.defaultParentDir, wizardDist: config.wizardDist, logger: true });

app
  .listen({ host: config.host, port: config.port })
  .then((address) => {
    app.log.info(`Generator service ready at ${address}`);
    app.log.info(`Projects are written to ${config.defaultParentDir} by default`);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });

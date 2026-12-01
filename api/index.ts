/**
 * Vercel entry: every request that isn't a static file in dist/client is handled by the
 * Expo Router server build (pages + app/api/* routes). See README → Deploying → Vercel.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRequestHandler } = require('expo-server/adapter/vercel');

module.exports = createRequestHandler({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  build: require('path').join(__dirname, '../dist/server'),
});

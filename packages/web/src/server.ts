import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { dispatchApi } from './lib/api.server';

const render = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  fetch(request, options) {
    const path = new URL(request.url).pathname;
    return path === '/api' || path.startsWith('/api/') ? dispatchApi(request) : render(request, options);
  },
});

declare module 'cloudflare:node' {
  export function httpServerHandler(server: import('node:http').Server): {
    fetch(request: Request, env: unknown, context: unknown): Promise<Response>;
  };
}

declare module 'virtual:telecentro-assets' {
  const assets: Record<string, { contentType: string; base64: string }>;
  export default assets;
}

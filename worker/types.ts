export interface Env {
  ASSETS: {
    fetch: (request: Request | string) => Promise<Response>;
  };
  ALLOWED_ORIGIN?: string;
  NOTHING_DEVICE_API_KEY?: string;
  DEVICE_API_KEY?: string;
  NOTHING_API_KEY?: string;
}

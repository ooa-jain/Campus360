declare const __BUILD__: string

/** Address of a picture or video in /public. It changes with every build, so Cloudflare and browsers never show an old copy. */
export const file = (path: string) => `${path}?v=${__BUILD__}`

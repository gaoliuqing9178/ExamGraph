import type { RateLimitBucket } from './config.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** 签名文件等无需 Bearer 的公开路由 */
    public?: boolean;
    /** 该路由使用的按用户限流桶；缺省为 general */
    rateBucket?: RateLimitBucket;
  }
}

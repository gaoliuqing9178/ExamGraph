import type { RateLimitBucket } from './config.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** 签名文件等无需 Bearer 的公开路由 */
    public?: boolean;
    /** 仅限账号注销后的验证路由，允许已软删/已注销用户凭 subject 查询残留 */
    allowDeletedUser?: boolean;
    /** 该路由使用的按用户限流桶；缺省为 general */
    rateBucket?: RateLimitBucket;
  }
}

export interface Env {
  CACHE?: KVNamespace;
  ML_CLIENT_ID?: string;
  ML_CLIENT_SECRET?: string;
  ML_REFRESH_TOKEN?: string;
  ML_ACCESS_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  CACHE_TTL_SECONDS?: string;
  RATE_LIMIT_PER_MINUTE?: string;
}

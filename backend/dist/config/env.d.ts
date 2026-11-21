export declare const env: {
    NODE_ENV: "test" | "development" | "production";
    PORT: number;
    DATABASE_URL: string;
    JWT_ACCESS_SECRET: string;
    JWT_REFRESH_SECRET: string;
    JWT_ACCESS_EXPIRATION_SECONDS: number;
    JWT_REFRESH_EXPIRATION_SECONDS: number;
    BOT_WEBHOOK_SECRET: string;
    STORAGE_DRIVER: "local" | "s3";
    STORAGE_LOCAL_DIR: string;
    DEFAULT_TENANT_ID: string;
};

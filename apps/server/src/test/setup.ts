import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 测试环境的默认值：不连真实邮箱（文件出站），固定一个仅供测试的 AUTH_SECRET；
// e2e 用 X-Forwarded-For 给每个用例独立的 IP，所以信任回环代理；
// 文件目录指向临时目录，避免在仓库里留下 .data
process.env.NODE_ENV ??= "test";
process.env.DATABASE_URL ??= "postgres://aguila:aguila@localhost:5432/aguila";
process.env.FILE_STORAGE_DIR ??= mkdtempSync(join(tmpdir(), "aguila-test-storage-"));
process.env.AUTH_SECRET ??= "test-only-secret-not-for-production-0123456789";
process.env.MAIL_TRANSPORT ??= "file";
process.env.TRUST_PROXY ??= "loopback";

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 测试环境的默认值：e2e 会覆盖 DbService（不连库）；文件目录指向临时目录，避免在仓库里留下 .data
process.env.NODE_ENV ??= "test";
process.env.DATABASE_URL ??= "postgres://aguila:aguila@localhost:5432/aguila";
process.env.FILE_STORAGE_DIR ??= mkdtempSync(join(tmpdir(), "aguila-test-storage-"));

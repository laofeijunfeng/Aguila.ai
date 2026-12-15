import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EnvService } from "../config/env.service.js";
import { StorageService } from "./storage.service.js";

describe("StorageService", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aguila-storage-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const envWith = (fileStorageDir: string) => ({ fileStorageDir }) as EnvService;

  it("相对路径按进程 cwd 解析为绝对路径", () => {
    const service = new StorageService(envWith("./.data/files"));
    expect(service.root).toBe(resolve(process.cwd(), ".data/files"));
    expect(service.root.startsWith("/")).toBe(true);
  });

  it("启动时创建目录（含多级）", async () => {
    const service = new StorageService(envWith(join(dir, "nested/files")));
    await service.onModuleInit();
    expect((await stat(service.root)).isDirectory()).toBe(true);
  });
});

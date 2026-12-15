import { Injectable, OnModuleInit } from "@nestjs/common";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { EnvService } from "../config/env.service.js";

/**
 * 文件存储根目录（占位）：只从 FILE_STORAGE_DIR 读取，解析为绝对路径并在启动时确保存在。
 * 上传 / 下载 / 路径归一化与防穿越 / workspace 鉴权 / 50MB 上限随 R4 落地。
 */
@Injectable()
export class StorageService implements OnModuleInit {
  readonly root: string;

  constructor(env: EnvService) {
    this.root = resolve(process.cwd(), env.fileStorageDir);
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }
}

import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Nest 的装饰器元数据（emitDecoratorMetadata）由 SWC 负责；Vitest 原生 ESM，与 Nest 12 的 ESM 包一致。
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: "es6" },
      jsc: {
        parser: { syntax: "typescript", decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/**/*.{spec,e2e-spec}.ts"],
    setupFiles: ["src/test/setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    restoreMocks: true,
  },
});

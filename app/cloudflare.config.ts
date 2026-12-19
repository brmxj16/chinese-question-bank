import { bindings, defineConfig } from "cf/config";

// Cloudflare Vite 插件配置（单环境模板）。
// 首次部署运行仓库根目录 `npm run setup`，脚本创建 D1/R2 并把
// __D1_DATABASE_ID__ 占位符回填为你自己的 database_id（wrangler.jsonc 同步回填）。
// LOGIN_PASSWORD 必须设置为 Worker Secret，不要写进本文件。
export default defineConfig(() => ({
	worker: {
		name: "chinese-question-bank",
		compatibilityDate: "2025-06-01",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "src/worker/index.ts",
		observability: { enabled: true },
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: true,
		},
		env: {
			ENV_NAME: bindings.text("prod"),
			DB: bindings.d1({
				name: "chinese-question-bank",
				id: "__D1_DATABASE_ID__",
			}),
			BUCKET: bindings.r2({
				name: "chinese-question-bank",
			}),
		},
	},
}));

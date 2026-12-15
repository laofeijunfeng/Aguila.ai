import { CircleAlert, CircleCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { APP_VERSION } from "@/lib/version";
import { useHealth, type HealthState } from "./useHealth";

function StatusBadge({ state }: { state: HealthState }) {
  if (state.status === "loading") {
    return (
      <Badge variant="secondary" data-testid="health-badge">
        <Spinner data-icon="inline-start" aria-hidden="true" />
        检查中…
      </Badge>
    );
  }
  if (state.status === "ok") {
    return (
      <Badge variant="outline" data-testid="health-badge">
        <CircleCheck aria-hidden="true" />
        正常
      </Badge>
    );
  }
  return (
    <Badge variant="destructive" data-testid="health-badge">
      <CircleAlert aria-hidden="true" />
      异常
    </Badge>
  );
}

function CheckRows({
  data,
}: {
  data: { version: string; checks: { database: { status: string; latencyMs: number } } };
}) {
  const databaseOk = data.checks.database.status === "ok";
  const rows = [
    { label: "后端服务", value: "已连接" },
    { label: "数据库", value: databaseOk ? "已连接" : "不可用" },
    { label: "版本", value: data.version },
    { label: "响应时间", value: databaseOk ? `${data.checks.database.latencyMs} 毫秒` : "—" },
  ];
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2"
        >
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-medium">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 系统状态页：展示 /api/health 结果；loading / ok / degraded / unreachable 四态。 */
export function HealthPage() {
  const { state, recheck } = useHealth();
  const loading = state.status === "loading";

  return (
    <section
      aria-labelledby="system-status-title"
      className="mx-auto flex w-full max-w-3xl flex-col gap-6"
    >
      <header>
        <h1 id="system-status-title" className="text-2xl font-semibold tracking-tight">
          系统状态
        </h1>
        <p className="mt-1 text-description text-muted-foreground">
          检查后端服务与数据库连接是否正常。
        </p>
      </header>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>服务检查</CardTitle>
            <StatusBadge state={state} />
          </div>
        </CardHeader>
        <CardContent aria-live="polite" aria-busy={loading}>
          <div className="flex flex-col gap-4">
            {loading && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Spinner className="size-4" aria-label="加载中" />
                正在连接后端服务…
              </p>
            )}
            {(state.status === "ok" || state.status === "degraded") && (
              <CheckRows data={state.data} />
            )}
            {state.status === "degraded" && (
              <Alert variant="destructive" role="alert">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>服务状态异常</AlertTitle>
                <AlertDescription>后端已启动，但数据库不可用。</AlertDescription>
              </Alert>
            )}
            {state.status === "unreachable" && (
              <Alert variant="destructive" role="alert">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>无法连接后端服务</AlertTitle>
                <AlertDescription>请确认后端服务已启动，然后重新检查。</AlertDescription>
              </Alert>
            )}
          </div>
        </CardContent>
        <CardFooter className="flex items-center justify-between gap-3">
          <Button type="button" onClick={recheck} disabled={loading}>
            {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
            重新检查
          </Button>
          <span className="text-caption text-muted-foreground">Aguila {APP_VERSION}</span>
        </CardFooter>
      </Card>
    </section>
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { CircleAlert, CircleCheck, ArrowLeft } from "lucide-react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { z } from "zod";
import { BrandMark } from "@/components/layout/BrandMark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";
import { toastError, toastInfo } from "@/lib/toast";
import { useDocumentTitle } from "@/lib/document-title";
import { sendCodeResponseSchema, verifyResultSchema } from "./schema";
import { useSession } from "./useSession";

type Step = "email" | "code" | "success";
/** 输入锁定：连错 5 次（attempts）或超过 10 分钟（expired），都要重新获取 */
type Locked = null | "attempts" | "expired";
type SendOutcome = "sent" | "rate-limited" | "failed";

const retryAfterSchema = z.object({ retryAfterSeconds: z.number() });

const COPY = {
  incorrect: { title: "验证码不正确", description: "请重新输入；连续输错 5 次后该验证码作废。" },
  locked: {
    title: "验证码已失效，请重新获取",
    description: "一个验证码最多校验 5 次；重新发送会生成新的验证码。",
  },
  expired: {
    title: "验证码已过期，请重新获取",
    description: "验证码只在 10 分钟内有效；重新发送会生成新的验证码。",
  },
  rateLimited: { title: "请稍后再试", description: "同一邮箱 60 秒内只能发送一次。" },
  sendFailed: {
    title: "验证码发送失败，请稍后重试",
    description: "邮件没有发出，请再点一次「发送验证码」。",
  },
} as const;

/** 倒计时按「开始时刻 + 秒数」推导，每秒只更新一次时钟；冷却对象变了他就重新计时。 */
function useCountdown(
  cooldown: { startedAt: number; seconds: number } | null,
): [number, (now: number) => void] {
  const [now, setNow] = useState(Date.now);
  const active = cooldown !== null;
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return [
    cooldown
      ? Math.max(0, Math.ceil((cooldown.startedAt + cooldown.seconds * 1000 - now) / 1000))
      : 0,
    setNow,
  ];
}

/**
 * 登录或注册：两步分页（Q1=B）、6 格填满自动验证（Q2=B）、错误与限制用右下角 Toast（Q3=C）。
 * 未注册与已注册邮箱走完全相同的界面与文案，不暴露注册状态。
 */
export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  useDocumentTitle("Aguila");
  // 「登录状态已失效」只在进入登录页时说明一次
  const [expiredNotice] = useState(session.state.status === "anonymous" && session.state.expired);
  const { clearExpired } = session;
  useEffect(() => {
    if (expiredNotice) clearExpired();
  }, [expiredNotice, clearExpired]);

  const [email, setEmail] = useState("");
  const [step, setStep] = useState<Step>("email");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [locked, setLocked] = useState<Locked>(null);
  const [otpInvalid, setOtpInvalid] = useState(false);
  const [cooldown, setCooldown] = useState<{ startedAt: number; seconds: number } | null>(null);
  const [resending, setResending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);
  const [remaining, setNow] = useCountdown(cooldown);

  // 出错后把焦点还给输入框：输入框在提交 / 校验期间是 disabled，期间 focus() 无效，
  // 所以等 sending / verifying 结束、错误标记落下后再聚焦（AGI-2 修：原来在 handler 里直接 focus，时序不稳）
  useEffect(() => {
    if (sendFailed && !sending) emailRef.current?.focus();
  }, [sendFailed, sending]);
  useEffect(() => {
    if (otpInvalid && !verifying && locked === null) otpRef.current?.focus();
  }, [otpInvalid, verifying, locked]);

  /** 同时校准时钟，避免用陈旧的 now 推出 61 秒这种数字。 */
  function startCooldown(seconds: number) {
    const startedAt = Date.now();
    setNow(startedAt);
    setCooldown({ startedAt, seconds });
  }
  if (session.state.status === "authenticated") {
    return <Navigate to="/" replace />;
  }

  /** Toast 负责视觉，role="alert" 的隐藏文本负责读屏播报（sonner 只提供 polite 播报）。 */
  function notify(title: string, description: string) {
    setAnnouncement(`${title}${description}`);
    toastError(title, description || undefined);
  }

  async function requestCode(target: string): Promise<SendOutcome> {
    try {
      const { value } = await api("/api/auth/codes", sendCodeResponseSchema, {
        method: "POST",
        body: { email: target },
      });
      startCooldown(value.resendAfterSeconds);
      return "sent";
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        notify(COPY.rateLimited.title, COPY.rateLimited.description);
        const parsed = retryAfterSchema.safeParse(error.details);
        if (parsed.success) startCooldown(parsed.data.retryAfterSeconds);
        return "rate-limited";
      }
      if (error instanceof ApiError && error.code === "EMAIL_SEND_FAILED") {
        notify(COPY.sendFailed.title, COPY.sendFailed.description);
      } else {
        notify(error instanceof ApiError ? error.message : COPY.sendFailed.title, "");
      }
      return "failed";
    }
  }

  async function onSubmitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = email.trim().toLowerCase();
    if (target === "" || sending) return;
    setSending(true);
    setSendFailed(false);
    try {
      const outcome = await requestCode(target);
      if (outcome === "sent") {
        setEmail(target);
        setCode("");
        setLocked(null);
        setOtpInvalid(false);
        setStep("code");
      } else if (outcome === "failed") {
        setSendFailed(true);
      }
    } finally {
      setSending(false);
    }
  }

  async function onCodeComplete(value: string) {
    if (verifying || locked) return;
    setVerifying(true);
    setOtpInvalid(false);
    try {
      const { value: result } = await api("/api/auth/verify", verifyResultSchema, {
        method: "POST",
        body: { email, code: value },
      });
      // 上次所在的组织已经不在了：进入之前提示一次
      if (result.removedFromOrganizationName) {
        toastInfo(
          `你已不在「${result.removedFromOrganizationName}」`,
          "如需重新加入，请联系该组织的管理员。",
        );
      }
      setStep("success");
      await session.refresh();
      navigate("/", { replace: true });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === "OTP_INCORRECT") {
        notify(COPY.incorrect.title, COPY.incorrect.description);
        setOtpInvalid(true);
        setCode("");
      } else if (error.code === "OTP_LOCKED") {
        notify(COPY.locked.title, COPY.locked.description);
        setLocked("attempts");
      } else if (error.code === "OTP_EXPIRED") {
        notify(COPY.expired.title, COPY.expired.description);
        setLocked("expired");
      } else {
        notify(error.message, "");
      }
    } finally {
      setVerifying(false);
    }
  }

  async function onResend() {
    if (remaining > 0 || resending || verifying) return;
    setResending(true);
    try {
      if ((await requestCode(email)) === "sent") {
        setLocked(null);
        setOtpInvalid(false);
        setCode("");
        otpRef.current?.focus();
      }
    } finally {
      setResending(false);
    }
  }

  function backToEmail() {
    setStep("email");
    setCode("");
    setLocked(null);
    setOtpInvalid(false);
    setSendFailed(false);
    window.setTimeout(() => emailRef.current?.focus(), 0);
  }

  const inputLocked = verifying || locked !== null;
  const hint =
    locked === "attempts"
      ? "该验证码已失效，重新获取后恢复输入"
      : locked === "expired"
        ? "超过 10 分钟有效期，重新获取后恢复输入"
        : verifying
          ? "验证中…"
          : "填满 6 位后自动验证";
  // 两种状态下的重发按钮共用同一套规则：60 秒冷却由服务端强制，锁定态也要等冷却过去才能真正重发
  const resendDisabled = remaining > 0 || resending || verifying;
  // 超过两分钟的冷却（邮箱 / IP 每小时上限）按分钟显示，免得出现「重新发送（3599 秒）」
  const resendLabel = resending
    ? "发送中…"
    : remaining > 120
      ? `重新发送（${Math.ceil(remaining / 60)} 分钟）`
      : remaining > 0
        ? `重新发送（${remaining} 秒）`
        : "重新发送验证码";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-12">
      <p role="alert" className="sr-only">
        {announcement}
      </p>
      <Card className="w-full max-w-[400px]">
        <CardContent className="flex flex-col">
          <BrandMark className="mb-4" />
          {expiredNotice && step === "email" && (
            <p
              role="status"
              className="mb-4 flex items-start gap-2 text-[13px] text-muted-foreground"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              登录状态已失效，请重新用邮箱验证码登录。
            </p>
          )}

          {step === "email" && (
            <form onSubmit={onSubmitEmail}>
              <p className="text-caption mb-2.5 text-muted-foreground">第 1 步，共 2 步</p>
              <h1 className="text-2xl font-semibold">登录或注册</h1>
              <p className="mt-1.5 text-[13px] text-muted-foreground">
                输入邮箱获取 6 位验证码，无需密码。
              </p>
              <div className="mt-5 flex flex-col gap-4">
                <Field data-invalid={sendFailed || undefined}>
                  <FieldLabel htmlFor="email">邮箱</FieldLabel>
                  <Input
                    ref={emailRef}
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setSendFailed(false);
                    }}
                    disabled={sending}
                    aria-invalid={sendFailed || undefined}
                    autoFocus
                  />
                </Field>
                <Button type="submit" className="w-full" disabled={email.trim() === "" || sending}>
                  {sending && <Spinner data-icon="inline-start" />}
                  {sending ? "发送中…" : "发送验证码"}
                </Button>
              </div>
            </form>
          )}

          {step === "code" && (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="返回上一步"
                className="-ml-2.5 mb-3"
                onClick={backToEmail}
              >
                <ArrowLeft aria-hidden="true" />
              </Button>
              <p className="text-caption mb-2.5 text-muted-foreground">第 2 步，共 2 步</p>
              <h1 className="text-2xl font-semibold">输入验证码</h1>
              <p className="mt-1.5 text-[13px] text-muted-foreground">
                验证码已发送至 <span className="text-foreground">{email}</span>，10 分钟内有效
              </p>
              <div className="mt-5 flex flex-col gap-4">
                <Field data-invalid={otpInvalid || undefined}>
                  <FieldLabel htmlFor="code">验证码</FieldLabel>
                  <InputOTP
                    ref={otpRef}
                    id="code"
                    maxLength={6}
                    pattern={REGEXP_ONLY_DIGITS}
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      setOtpInvalid(false);
                    }}
                    onComplete={(value) => void onCodeComplete(value)}
                    disabled={inputLocked}
                    autoFocus
                    aria-invalid={otpInvalid || undefined}
                    aria-describedby="code-hint"
                  >
                    <InputOTPGroup className="w-full gap-2">
                      {[0, 1, 2, 3, 4, 5].map((index) => (
                        <InputOTPSlot
                          key={index}
                          index={index}
                          aria-invalid={otpInvalid || undefined}
                        />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                  <FieldDescription
                    id="code-hint"
                    aria-live="polite"
                    className="flex min-h-5 items-center gap-2 text-[13px]"
                  >
                    {verifying && <Spinner className="size-4" />}
                    {hint}
                  </FieldDescription>
                </Field>

                {locked === null && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] text-muted-foreground">未收到邮件？</span>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-w-40"
                      disabled={resendDisabled}
                      onClick={() => void onResend()}
                    >
                      {resending && <Spinner data-icon="inline-start" />}
                      {resendLabel}
                    </Button>
                  </div>
                )}
                {locked !== null && (
                  <Button
                    type="button"
                    className="w-full"
                    disabled={resendDisabled}
                    onClick={() => void onResend()}
                  >
                    {resending && <Spinner data-icon="inline-start" />}
                    {resendLabel}
                  </Button>
                )}
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="link"
                    className="text-[13px] underline"
                    onClick={backToEmail}
                  >
                    更换邮箱
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === "success" && (
            <div role="status" aria-live="polite" className="flex flex-col gap-3.5">
              <p className="flex items-center gap-2 text-[13px] text-foreground">
                <CircleCheck className="size-4" aria-hidden="true" />
                验证通过，正在进入工作空间…
              </p>
              <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Spinner className="size-4" />
                正在加载默认空间
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

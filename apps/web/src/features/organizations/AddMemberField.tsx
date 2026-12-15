import { useEffect, useId, useState, type FormEvent, type RefObject } from "react";
import { Check, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/api";
import { addMember } from "./api";
import type { MemberItem } from "./schema";

/** 与服务端 @IsEmail()（validator.js 默认要求域名带后缀）一致：恰好一个 @，两侧非空，没有空白，域名至少有一个点。 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Feedback = { kind: "success" } | { kind: "error"; message: string };

interface AddMemberFieldProps {
  /** 输入框 ref（由卡片持有）：添加成功后焦点回到这里，移除成员成功后也回到这里。 */
  inputRef: RefObject<HTMLInputElement | null>;
  /** 添加成功：接口返回的（待加入）成员交给列表置顶。 */
  onAdded: (member: MemberItem) => void;
  /** 接口说这个邮箱已是成员：短暂高亮列表里已有的那一行。 */
  onDuplicate: (email: string) => void;
}

/**
 * 成员卡右上角的「添加成员」：标签 + 邮箱输入框（300×44）+「添加」；回车或点按钮提交。
 * 输入时校验：空或格式不对禁用，格式不对就近提示；接口失败也提示在输入框下方、输入保留可重试；
 * 成功清空输入、保持焦点，并在下方给带勾的行内提示（不弹 Toast）。
 * 两列网格（标签 | 输入行），第二行只有提示，自然左对齐到输入框；窄屏（<768px）标签单独一行，
 * 输入行占满剩余宽度（输入框 300px 或更窄，不溢出）。
 */
export function AddMemberField({ inputRef, onAdded, onDuplicate }: AddMemberFieldProps) {
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const inputId = useId();
  const errorId = useId();
  const target = email.trim().toLowerCase();
  const malformed = target !== "" && !EMAIL_PATTERN.test(target);
  // 输入时校验的提示；接口失败的提示优先（一输入就清掉，可改可重试）
  const error =
    feedback?.kind === "error" ? feedback.message : malformed ? "请输入完整的邮箱地址" : null;

  // 提交结束后焦点回到输入框：提交中输入框是 disabled，期间 focus() 无效
  useEffect(() => {
    if (feedback && !adding) inputRef.current?.focus();
  }, [feedback, adding, inputRef]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (target === "" || malformed || adding) return;
    setAdding(true);
    setFeedback(null);
    try {
      const member = await addMember(target);
      setEmail("");
      setFeedback({ kind: "success" });
      onAdded(member);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "ALREADY_MEMBER") {
        setFeedback({ kind: "error", message: "这个邮箱已是组织成员" });
        onDuplicate(target);
      } else {
        setFeedback({ kind: "error", message: "添加失败，请稍后重试" });
      }
    } finally {
      setAdding(false);
    }
  }

  return (
    // noValidate：格式问题用自己的行内提示，不让浏览器再弹一个气泡
    <form
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      className="grid shrink-0 grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-2 md:grid-cols-[auto_minmax(0,1fr)]"
    >
      <FieldLabel htmlFor={inputId} className="whitespace-nowrap md:col-start-1">
        添加成员
      </FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          type="email"
          autoComplete="off"
          placeholder="name@example.com"
          className="w-[300px] max-w-full"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setFeedback(null);
          }}
          disabled={adding}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          data-testid="member-email-input"
        />
        <Button
          type="submit"
          size="sm"
          disabled={target === "" || malformed || adding}
          data-testid="member-add-button"
        >
          {adding && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {adding ? "添加中…" : "添加"}
        </Button>
      </div>
      {feedback?.kind === "success" && (
        <p
          role="status"
          aria-live="polite"
          data-testid="member-add-hint"
          className="flex items-center gap-1.5 text-[13px] md:col-start-2"
        >
          <Check className="size-3.5 shrink-0" aria-hidden="true" />
          已添加，对方用该邮箱登录即可进入
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          data-testid="member-add-error"
          className="flex items-center gap-1.5 text-[13px] text-destructive md:col-start-2"
        >
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </form>
  );
}

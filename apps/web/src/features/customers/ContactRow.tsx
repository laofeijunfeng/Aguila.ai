import type { MouseEvent } from "react";
import { Link } from "react-router";
import { Check } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { TableCell, TableRow } from "@/components/ui/table";
import { flashClass, useFlash } from "@/hooks/useFlash";
import { cn } from "cn";
import { initialOf } from "@/lib/initial";
import { NameAvatar } from "./NameAvatar";
import { Dash } from "./ListPage";
import type { Contact } from "./schema";

interface ContactRowProps {
  contact: Contact;
  /**
   * full = 联系人列表：姓名 / 职位 / 所属公司 / 邮箱 / 电话，整行可点。
   * compact = 公司记录页的联系人 tab：姓名 / 职位 / 邮箱 / 电话。
   */
  variant: "full" | "compact";
  /** 非零表示要高亮，每次高亮换新值。 */
  flashToken?: number;
  /** 刚建好的行：名字旁短暂显示勾 +「已创建」。 */
  created?: boolean;
  onOpen?: (id: string) => void;
}

/**
 * 联系人行：圆形头像（列表 28px / 公司 tab 24px）+ 姓名链接；职位、邮箱、电话空值「—」；
 * 所属公司是回到公司记录页的链接。整行可点打开联系人记录页；行内链接自己处理点击，不冒泡到行。
 */
export function ContactRow({
  contact,
  variant,
  flashToken = 0,
  created = false,
  onOpen,
}: ContactRowProps) {
  const phase = useFlash(flashToken);
  const stop = (event: MouseEvent) => event.stopPropagation();
  return (
    <TableRow
      data-testid="contact-row"
      data-id={contact.id}
      onClick={onOpen ? () => onOpen(contact.id) : undefined}
      className={cn(onOpen && "cursor-pointer", flashClass(phase))}
    >
      <TableCell>
        <div className="flex items-center gap-2.5">
          <Avatar className={variant === "full" ? "size-7" : "size-6"}>
            <AvatarFallback className="text-xs font-medium">
              {initialOf(contact.name)}
            </AvatarFallback>
          </Avatar>
          <span className="flex items-center gap-2 font-medium">
            <Link to={`/contacts/${contact.id}`} onClick={stop}>
              {contact.name}
            </Link>
            {created && (
              <span className="inline-flex items-center gap-1 text-[13px] font-normal text-muted-foreground">
                <Check className="size-3.5" aria-hidden="true" />
                已创建
              </span>
            )}
          </span>
        </div>
      </TableCell>
      <TableCell>{contact.jobTitle === "" ? <Dash /> : contact.jobTitle}</TableCell>
      {variant === "full" && (
        <TableCell>
          {contact.company === null ? (
            <Dash />
          ) : (
            <span className="flex items-center gap-2">
              <NameAvatar name={contact.company.name} />
              <Link to={`/customers/${contact.company.id}`} onClick={stop}>
                {contact.company.name}
              </Link>
            </span>
          )}
        </TableCell>
      )}
      <TableCell>
        {contact.email === "" ? (
          <Dash />
        ) : (
          <a href={`mailto:${contact.email}`} onClick={stop}>
            {contact.email}
          </a>
        )}
      </TableCell>
      <TableCell>{contact.phone === "" ? <Dash /> : contact.phone}</TableCell>
    </TableRow>
  );
}

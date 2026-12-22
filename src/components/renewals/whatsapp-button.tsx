"use client";

import { useTransition } from "react";
import { faComment } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { toast } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button";
import { reminderOpenedAction } from "@/lib/actions";
import { cn } from "@/lib/utils";

/** A plain link, so the browser and the desktop app both open it. */
export function WhatsAppButton({
  href,
  subscriptionId,
  memberName,
}: {
  href: string;
  subscriptionId: number;
  memberName: string;
}) {
  const [, startTransition] = useTransition();
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`WhatsApp ${memberName}`}
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
      onClick={() =>
        startTransition(async () => {
          const result = await reminderOpenedAction(subscriptionId);
          if (result && "error" in result && result.error) toast(result.error);
        })
      }
    >
      <FaIcon icon={faComment} />
      WhatsApp
    </a>
  );
}

import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";

const MESSAGES: Record<string, string> = {
  failed:
    "Your refund request was saved, but the email notification could not be sent.",
  unconfirmed:
    "Your refund request was saved. The email notification timed out, so we could not confirm whether it was sent.",
};

export function EmailWarning() {
  const [params, setParams] = useSearchParams();
  const code = params.get("refund_email");
  useEffect(() => {
    if (!code || !MESSAGES[code]) return;
    toast.warning(MESSAGES[code], { id: "refund-email" });
    setParams(
      (prev) => {
        prev.delete("refund_email");
        return prev;
      },
      { replace: true }
    );
  }, [code, setParams]);
  return null;
}

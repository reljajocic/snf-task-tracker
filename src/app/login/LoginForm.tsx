"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { sendLoginLink, verifyLoginCode, type LoginResult } from "./actions";

type Step = "email" | "sent";

export function LoginForm({ initialError }: { initialError: "linkExpired" | "inactive" | null }) {
  const t = useTranslations("login");
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(initialError ? t(initialError) : null);
  const [resent, setResent] = useState(false);
  // Which wait is on: checking the code (the button says so) or sending again.
  const [verifying, setVerifying] = useState(false);
  const [pending, startTransition] = useTransition();

  const handle = (result: LoginResult, onOk: () => void) => {
    if (result.ok) onOk();
    else setError(t(result.error));
  };

  const send = (again = false) =>
    startTransition(async () => {
      setError(null);
      handle(await sendLoginLink(email), () => {
        setStep("sent");
        setResent(again);
        // A new code replaces the old one.
        if (again) setCode("");
      });
    });

  const verify = () =>
    startTransition(async () => {
      setError(null);
      setVerifying(true);
      handle(await verifyLoginCode(email, code), () => {});
      setVerifying(false);
    });

  const errorLine = error && (
    <p role="alert" className="text-[14px] leading-normal text-[#F58A78]">
      {error}
    </p>
  );

  if (step === "email") {
    return (
      <form
        className="flex flex-col gap-[22px] lg:gap-7"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="flex flex-col gap-2.5 lg:gap-3">
          <h1 className="display text-[32px] lg:text-[40px]">{t("title")}</h1>
          <p className="text-[15px] leading-normal text-offwhite/70 lg:text-[16px]">
            <span className="lg:hidden">{t("leadMobile")}</span>
            <span className="hidden lg:inline">{t("lead")}</span>
          </p>
        </div>

        <label className="flex flex-col gap-2.5">
          <span className="eyebrow" style={{ color: "rgba(244,243,237,.64)" }}>
            {t("emailLabel")}
          </span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            autoFocus
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-14 rounded-md border border-offwhite/36 bg-offwhite/6 px-4 text-[18px] text-offwhite outline-none placeholder:text-offwhite/40 focus:border-accent"
          />
        </label>

        {errorLine}

        <Button type="submit" size="lg" disabled={pending} className="h-14 w-full font-semibold">
          {pending ? t("sending") : t("send")}
        </Button>

        <p className="text-[13px] leading-normal text-offwhite/64">{t("restricted")}</p>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-[22px] lg:gap-7">
      <div className="flex flex-col gap-2.5 lg:gap-3">
        <h1 className="display text-[32px] lg:text-[40px]">{t("checkTitle")}</h1>
        <p id="check-lead" className="text-[15px] leading-[1.55] text-offwhite/70 lg:text-[16px]">
          <span className="lg:hidden">{t("checkLeadMobile", { email })}</span>
          <span className="hidden lg:inline">
            {t.rich("checkLead", { email, b: (chunks) => <span className="text-offwhite">{chunks}</span> })}
          </span>
        </p>
      </div>

      {/* One thing to do here: type the code and sign in. Sending again and changing the email are quiet links below. */}
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          verify();
        }}
      >
        <label className="flex flex-col gap-2.5">
          <span className="eyebrow" style={{ color: "rgba(244,243,237,.64)" }}>
            {t("codeLabel")}
          </span>
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            autoFocus
            aria-describedby="check-lead"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="h-16 w-full rounded-md border border-offwhite/36 bg-offwhite/6 px-4 indent-[0.4em] text-center text-[32px] font-semibold tracking-[0.4em] text-offwhite outline-none focus:border-accent"
          />
        </label>

        {errorLine}

        <Button type="submit" size="lg" disabled={pending || code.length < 6} className="h-14 w-full font-semibold">
          {pending && verifying ? t("signingIn") : t("codeSubmit")}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button
          type="button"
          onClick={() => send(true)}
          disabled={pending}
          aria-live="polite"
          className="h-11 cursor-pointer text-[14px] font-medium text-offwhite/70 underline-offset-4 hover:text-offwhite hover:underline disabled:opacity-45"
        >
          {resent ? t("resent") : t("resend")}
        </button>
        <button
          type="button"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
          className="h-11 cursor-pointer text-[14px] font-medium text-offwhite/70 underline-offset-4 hover:text-offwhite hover:underline"
        >
          {t("changeEmail")}
        </button>
      </div>
    </div>
  );
}

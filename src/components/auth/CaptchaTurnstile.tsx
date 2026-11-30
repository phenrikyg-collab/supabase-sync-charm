import { useCallback, useRef, useState } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { TURNSTILE_SITE_KEY } from "@/lib/turnstile";

/**
 * Verificação Turnstile das telas de entrada. O token vale uma única vez:
 * chame `resetar` depois de cada tentativa.
 */
export function useCaptcha() {
  const ref = useRef<TurnstileInstance | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  const resetar = useCallback(() => {
    setCaptchaToken(null);
    ref.current?.reset();
  }, []);

  const widget = (
    <div className="flex justify-center">
      <Turnstile
        ref={ref}
        siteKey={TURNSTILE_SITE_KEY}
        onSuccess={setCaptchaToken}
        onExpire={() => setCaptchaToken(null)}
        onError={() => setCaptchaToken(null)}
        options={{ language: "pt-BR", size: "flexible" }}
      />
    </div>
  );

  return { captchaToken, resetar, widget };
}

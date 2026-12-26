import { zodResolver } from "@hookform/resolvers/zod"
import { CircleAlert, Eye, EyeOff, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import * as z from "zod/mini"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from "@/components/ui/form"
import { Icons } from "@/components/ui/icons"
import { Input } from "@/components/ui/input"
import { useLoginMutation } from "@/hooks/mutations/useAuthMutations"

import { getErrorMessage } from "./lib/format"
import {
  FORGOT_PASSWORD_URL,
  openExternal,
  REGISTER_URL,
  socialAuthUrl,
  type SocialProvider
} from "./lib/links"
import { LogoMark } from "./logo"
import { t } from "@/lib/i18n"

// zod/mini: same validation as the classic API at a fraction of the bundle size.
const loginSchema = z.object({
  email: z.email(t("loginInvalidEmail")),
  password: z.string().check(z.minLength(1, t("loginPasswordRequired")), z.minLength(6, t("loginPasswordMin")))
})

type LoginValues = z.infer<typeof loginSchema>

/**
 * Email/password and social sign-in. Social sign-in happens in a new tab, so
 * the session is re-checked whenever the panel regains focus.
 */
export function LoginView({ onRecheck }: { onRecheck: () => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const loginMutation = useLoginMutation()

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" }
  })

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") onRecheck()
    }
    window.addEventListener("focus", onRecheck)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("focus", onRecheck)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [onRecheck])

  const onSubmit = async (values: LoginValues) => {
    try {
      await loginMutation.mutateAsync(values)
    } catch (error) {
      form.setError("root", {
        type: "manual",
        message: getErrorMessage(error, t("loginFailed"))
      })
    }
  }

  const socialSignIn = (provider: SocialProvider) => {
    window.open(socialAuthUrl(provider))
  }

  const rootError = form.formState.errors.root?.message
  const pending = loginMutation.isPending

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-[340px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark className="mb-4 size-10" />
          <h1 className="text-xl font-semibold tracking-tight">{t("loginTitle")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("loginSubtitle")}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-xs">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => socialSignIn("google")}>
              <Icons.google className="size-4" />
              Google
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => socialSignIn("discord")}>
              <Icons.discord className="size-4 fill-[#5865F2]" />
              Discord
            </Button>
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("loginOrEmail")}
            <span className="h-px flex-1 bg-border" />
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="grid gap-4"
              noValidate>
              {rootError && (
                <Alert variant="destructive">
                  <CircleAlert />
                  <AlertDescription>{rootError}</AlertDescription>
                </Alert>
              )}

              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel>{t("loginEmail")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="email"
                        autoComplete="email"
                        placeholder={t("loginEmailPlaceholder")}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <FormLabel>{t("loginPassword")}</FormLabel>
                      <button
                        type="button"
                        onClick={() => openExternal(FORGOT_PASSWORD_URL)}
                        className="rounded text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
                        {t("loginForgotPassword")}
                      </button>
                    </div>
                    <div className="relative">
                      <FormControl>
                        <Input
                          {...field}
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          className="pr-10"
                        />
                      </FormControl>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:bg-transparent"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? t("loginHidePassword") : t("loginShowPassword")}
                        aria-pressed={showPassword}>
                        {showPassword ? <EyeOff /> : <Eye />}
                      </Button>
                    </div>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <Button type="submit" className="w-full" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                {pending ? t("loginSigningIn") : t("commonSignIn")}
              </Button>
            </form>
          </Form>
        </div>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          {t("loginNewToNestfeed")}{" "}
          <button
            type="button"
            onClick={() => openExternal(REGISTER_URL)}
            className="rounded font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
            {t("loginCreateAccount")}
          </button>
        </p>
      </div>
    </main>
  )
}

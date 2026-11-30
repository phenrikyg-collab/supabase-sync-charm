import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LogIn, Loader2, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCaptcha } from "@/components/auth/CaptchaTurnstile";
import { URL_RESET_SENHA } from "@/lib/turnstile";
import { useToast } from "@/hooks/use-toast";

/** Monta o e-mail interno usado pelo login por celular (oficina, corte, revisão). */
export function emailSinteticoOficina(celular: string, dominio = "oficina") {
  let d = celular.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return `${d}@${dominio}.mp.local`;
}

type ModoLogin = "equipe" | "oficina" | "cortador" | "revisora";

const DOMINIO_POR_MODO: Record<Exclude<ModoLogin, "equipe">, string> = {
  oficina: "oficina",
  cortador: "cortador",
  revisora: "revisora",
};

export default function Login() {
  const [modo, setModo] = useState<ModoLogin>("equipe");
  const [email, setEmail] = useState("");
  const [celular, setCelular] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [esqueci, setEsqueci] = useState(false);
  const { captchaToken, resetar, widget } = useCaptcha();
  const recuperando = esqueci && modo === "equipe";
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) return;
    if (recuperando) {
      setLoading(true);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { captchaToken, redirectTo: URL_RESET_SENHA });
      setLoading(false);
      resetar();
      if (error) {
        toast({ title: "Não foi possível enviar o e-mail", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Confira seu e-mail", description: "Se o e-mail estiver cadastrado, você recebe um link para criar a nova senha." });
        setEsqueci(false);
      }
      return;
    }
    if (modo !== "equipe" && celular.replace(/\D/g, "").length < 10) {
      toast({ title: "Informe o celular com DDD", variant: "destructive" });
      return;
    }
    setLoading(true);
    const login = modo === "equipe" ? email : emailSinteticoOficina(celular, DOMINIO_POR_MODO[modo]);
    const { error } = await signIn(login, password, captchaToken);
    setLoading(false);
    resetar();
    if (error) {
      const msg = modo !== "equipe" && /invalid/i.test(error.message) ? "Celular ou senha incorretos" : error.message;
      toast({ title: "Erro ao entrar", description: msg, variant: "destructive" });
    } else {
      navigate("/");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm shadow-lg">
        <CardContent className="pt-8 pb-6 px-6 space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-serif font-bold text-foreground">Moda Gestão</h1>
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Sistema de Confecção</p>
          </div>
          <Tabs value={modo} onValueChange={(v) => setModo(v as ModoLogin)}>
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="equipe">Equipe</TabsTrigger>
              <TabsTrigger value="oficina">Oficina</TabsTrigger>
              <TabsTrigger value="cortador">Corte</TabsTrigger>
              <TabsTrigger value="revisora">Revisão</TabsTrigger>
            </TabsList>
          </Tabs>
          <form onSubmit={handleSubmit} className="space-y-4">
            {modo === "equipe" ? (
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" required />
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="celular">Celular</Label>
                <Input id="celular" type="tel" inputMode="tel" autoComplete="tel" value={celular} onChange={(e) => setCelular(e.target.value)} placeholder="(11) 99999-9999" required />
              </div>
            )}
            {recuperando ? (
              <p className="text-xs text-muted-foreground">Informe seu e-mail para receber o link de nova senha.</p>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
              </div>
            )}
            {widget}
            <Button type="submit" className="w-full" disabled={loading || !captchaToken}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : recuperando ? <Mail className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
              {recuperando ? "Enviar link" : "Entrar"}
            </Button>
            {modo === "equipe" && (
              <button type="button" className="block w-full text-center text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setEsqueci((v) => !v)}>
                {esqueci ? "Voltar para a entrada" : "Esqueci minha senha"}
              </button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { KeyRound, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { erroNovaSenha, SENHA_MINIMA } from "@/lib/turnstile";

// Lido na carga do módulo: o cliente de autenticação limpa a URL logo depois de processar o link.
const urlInicial = typeof window !== "undefined" ? `${window.location.hash}&${window.location.search}` : "";
const linkDeRecuperacao = /type=recovery/.test(urlInicial);
const erroDoLink = /error(_code|_description)?=/.test(urlInicial);

export default function ResetPassword() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [recuperacao, setRecuperacao] = useState(linkDeRecuperacao);
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === "PASSWORD_RECOVERY") setRecuperacao(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  const erro = erroNovaSenha(senha, confirmacao);
  const pronto = recuperacao && !!session && !erroDoLink;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (erro || !pronto) return;
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) {
      setSalvando(false);
      toast({ title: "Não foi possível salvar a senha", description: error.message, variant: "destructive" });
      return;
    }
    await supabase.auth.signOut();
    setSalvando(false);
    toast({ title: "Senha alterada", description: "Entre com a nova senha." });
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm shadow-lg">
        <CardContent className="pt-8 pb-6 px-6 space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-serif font-bold text-foreground">Nova senha</h1>
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Moda Gestão</p>
          </div>
          {loading && !erroDoLink ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : !pronto ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-muted-foreground">
                Este link de recuperação é inválido ou já expirou. Peça um novo na tela de entrada.
              </p>
              <Button className="w-full" variant="outline" onClick={() => navigate("/login", { replace: true })}>
                Voltar para a entrada
              </Button>
            </div>
          ) : (
            <form onSubmit={salvar} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="nova-senha">Nova senha</Label>
                <Input id="nova-senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} minLength={SENHA_MINIMA} required />
                <p className="text-[11px] text-muted-foreground">Mínimo de {SENHA_MINIMA} caracteres.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmar-senha">Confirmar nova senha</Label>
                <Input id="confirmar-senha" type="password" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} required />
                {confirmacao && erro && <p className="text-xs text-destructive">{erro}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={!!erro || salvando}>
                {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                Salvar nova senha
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

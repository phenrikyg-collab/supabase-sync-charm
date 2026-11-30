/** Chave pública (site key) do Cloudflare Turnstile usada nas telas de entrada. */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGZsgDuICWsGmW77";

/** Endereço fixo da tela de nova senha enviado no e-mail de recuperação. */
export const URL_RESET_SENHA = "https://gestao.usemarianacardoso.com.br/reset-password";

export const SENHA_MINIMA = 12;

/** Devolve a mensagem de erro da nova senha, ou null quando está válida. */
export function erroNovaSenha(senha: string, confirmacao: string): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres`;
  if (senha !== confirmacao) return "As senhas não são iguais";
  return null;
}

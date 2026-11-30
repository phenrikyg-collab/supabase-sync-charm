/**
 * Chave pública (site key) do Cloudflare Turnstile usada nas telas de entrada.
 * TODO: trocar pela chave real do painel. O valor abaixo é a chave de teste da
 * Cloudflare, que sempre aprova e não é aceita por um backend com captcha ativo.
 */
export const TURNSTILE_SITE_KEY = "1x00000000000000000000AA";

/** Endereço fixo da tela de nova senha enviado no e-mail de recuperação. */
export const URL_RESET_SENHA = "https://gestao.usemarianacardoso.com.br/reset-password";

export const SENHA_MINIMA = 12;

/** Devolve a mensagem de erro da nova senha, ou null quando está válida. */
export function erroNovaSenha(senha: string, confirmacao: string): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres`;
  if (senha !== confirmacao) return "As senhas não são iguais";
  return null;
}

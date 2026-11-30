/**
 * Aba do Atendimento depois que o parâmetro ?aba da URL muda.
 * Só o E-mail mora na URL: ao sair dela, volta para Conversas apenas quem ainda
 * estava no E-mail (clique na lateral). Quem já escolheu outra aba fica nela.
 */
export function abaAposMudancaDaUrl<T extends string>(abaUrl: string | null, atual: T): T | "email" | "conversas" {
  if (abaUrl === "email") return "email";
  return atual === "email" ? "conversas" : atual;
}

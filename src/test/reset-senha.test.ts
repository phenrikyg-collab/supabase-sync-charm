import { describe, expect, it } from "vitest";
import { erroNovaSenha, URL_RESET_SENHA } from "@/lib/turnstile";

describe("nova senha na recuperação", () => {
  it("recusa senha com menos de 12 caracteres", () => {
    expect(erroNovaSenha("12345678901", "12345678901")).not.toBeNull();
  });
  it("aceita senha com 12 caracteres e confirmação igual", () => {
    expect(erroNovaSenha("123456789012", "123456789012")).toBeNull();
  });
  it("recusa confirmação diferente", () => {
    expect(erroNovaSenha("123456789012", "123456789013")).not.toBeNull();
  });
  it("o link do e-mail aponta para a tela de nova senha do painel", () => {
    expect(URL_RESET_SENHA).toBe("https://gestao.usemarianacardoso.com.br/reset-password");
  });
});

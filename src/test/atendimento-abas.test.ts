import { describe, expect, it } from "vitest";
import { abaAposMudancaDaUrl } from "@/lib/atendimentoAbas";

describe("aba do Atendimento ao mudar ?aba na URL", () => {
  it("abre o E-mail quando a URL pede", () => {
    expect(abaAposMudancaDaUrl("email", "kanban")).toBe("email");
  });
  it("mantém a aba escolhida ao sair do E-mail por um clique na aba", () => {
    expect(abaAposMudancaDaUrl(null, "kanban")).toBe("kanban");
  });
  it("volta para Conversas quando a URL sai do E-mail e a aba ainda é E-mail", () => {
    expect(abaAposMudancaDaUrl(null, "email")).toBe("conversas");
  });
});

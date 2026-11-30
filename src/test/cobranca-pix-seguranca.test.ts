import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock("@/lib/supabaseRpc", () => ({ chamarRpc: vi.fn() }));

import { atualizarStatusCobranca, gerarCobrancaPix } from "@/components/atendimento/CobrancaPix";
import { chamarRpc } from "@/lib/supabaseRpc";

beforeEach(() => {
  invoke.mockReset();
  vi.mocked(chamarRpc).mockReset();
  global.fetch = vi.fn() as never;
});

describe("cobrança Pix passa só pelas functions autenticadas", () => {
  it("gera a cobrança pela function, sem fetch direto", async () => {
    invoke.mockResolvedValue({ data: { ok: true, txid: "abc" }, error: null });
    const payload = { valor: "10.00" };
    await expect(gerarCobrancaPix(payload)).resolves.toEqual({ ok: true, txid: "abc" });
    expect(invoke).toHaveBeenCalledWith("inter-gerar-cobranca-pix", { body: payload });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("usa a mensagem do corpo quando a function devolve erro", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "non-2xx", context: { json: async () => ({ erro: "Valor inválido" }) } } });
    await expect(gerarCobrancaPix({ valor: "0" })).rejects.toThrow("Valor inválido");
  });

  it("lança erro quando a resposta vem com ok false", async () => {
    invoke.mockResolvedValue({ data: { ok: false, erro: "Sem permissão" }, error: null });
    await expect(gerarCobrancaPix({ valor: "10.00" })).rejects.toThrow("Sem permissão");
  });

  it("consulta o status pela function, sem ponte externa nem gravação pelo navegador", async () => {
    invoke.mockResolvedValue({ data: { status: "CONCLUIDA" }, error: null });
    await expect(atualizarStatusCobranca("cod1")).resolves.toBe("CONCLUIDA");
    expect(invoke).toHaveBeenCalledWith("inter-consultar-cobranca", { body: { codigo_solicitacao: "cod1" } });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(chamarRpc).not.toHaveBeenCalled();
  });

  it("consulta sem status vira erro", async () => {
    invoke.mockResolvedValue({ data: {}, error: null });
    await expect(atualizarStatusCobranca("cod1")).rejects.toThrow("Não foi possível consultar o status agora");
  });
});

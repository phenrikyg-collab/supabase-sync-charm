import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const refreshSession = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: () => getSession(), refreshSession: () => refreshSession() } },
}));
vi.mock("@/lib/supabaseRpc", () => ({ chamarRpc: vi.fn() }));

import { funcaoTroca } from "@/lib/reversaPainel";
import { refazerResumo } from "@/lib/trocasClientes";

const resposta = (status: number, corpo: unknown) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => corpo }) as Response;

beforeEach(() => {
  getSession.mockReset();
  refreshSession.mockReset();
  global.fetch = vi.fn() as never;
});

describe("renovação de sessão nas functions de trocas", () => {
  it("resumo da cliente usa o token renovado", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "" } } });
    refreshSession.mockResolvedValue({ data: { session: { access_token: "token-renovado" } } });
    vi.mocked(global.fetch).mockResolvedValue(resposta(200, { ok: true }));
    await expect(refazerResumo(123)).resolves.toEqual({ ok: true });
    const init = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-renovado");
  });

  it("ação de troca não sai sem sessão após a renovação", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    refreshSession.mockResolvedValue({ data: { session: null } });
    await expect(funcaoTroca("reversa-troca-bling", { acao: "simular", solicitacao_id: "id1" }))
      .rejects.toThrow("Sua sessão expirou, entre de novo");
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

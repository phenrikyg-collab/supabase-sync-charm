import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const refreshSession = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: () => getSession(), refreshSession: () => refreshSession() } },
}));

import { criarLinkPagamento, emailLinkAceito, passaDoLimiteLink } from "@/components/atendimento/LinkPagamento";

const resposta = (status: number, corpo: unknown) =>
  ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(corpo) }) as Response;

beforeEach(() => {
  getSession.mockReset();
  refreshSession.mockReset();
  refreshSession.mockResolvedValue({ data: { session: null } });
  global.fetch = vi.fn() as never;
});

describe("link de pagamento", () => {
  it("envia o token da usuária logada", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "tok123" } } });
    vi.mocked(global.fetch).mockResolvedValue(resposta(200, { ok: true, url: "https://pg/1" }));
    await expect(criarLinkPagamento({ valor: "10.00" })).resolves.toMatchObject({ url: "https://pg/1" });
    const init = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok123");
  });

  it("renova a sessão quando o token salvo está vazio", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "" } } });
    refreshSession.mockResolvedValue({ data: { session: { access_token: "token-renovado" } } });
    vi.mocked(global.fetch).mockResolvedValue(resposta(200, { ok: true, url: "https://pg/2" }));
    await expect(criarLinkPagamento({ valor: "10.00" })).resolves.toMatchObject({ url: "https://pg/2" });
    expect(refreshSession).toHaveBeenCalledOnce();
    const init = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-renovado");
  });

  it("sem sessão não chama o servidor", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(criarLinkPagamento({ valor: "10.00" })).rejects.toThrow("Sessão expirada, faça login de novo");
    expect(refreshSession).toHaveBeenCalledOnce();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("resposta 401 vira sessão expirada", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "t" } } });
    vi.mocked(global.fetch).mockResolvedValue(resposta(401, { error: "Invalid JWT" }));
    await expect(criarLinkPagamento({ valor: "10.00" })).rejects.toThrow("Sessão expirada, faça login de novo");
  });

  it("mostra o erro do servidor como veio", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "t" } } });
    vi.mocked(global.fetch).mockResolvedValue(resposta(400, { erro: "Valor acima do limite de R$ 2.000,00" }));
    await expect(criarLinkPagamento({ valor: "2500.00" })).rejects.toThrow("Valor acima do limite de R$ 2.000,00");
  });

  it("e-mail é opcional, mas se preenchido precisa ser válido", () => {
    expect(emailLinkAceito("")).toBe(true);
    expect(emailLinkAceito("   ")).toBe(true);
    expect(emailLinkAceito("cliente@email.com")).toBe(true);
    expect(emailLinkAceito("cliente@")).toBe(false);
  });

  it("limite de R$ 2.000,00 por link", () => {
    expect(passaDoLimiteLink(2000)).toBe(false);
    expect(passaDoLimiteLink(2000.01)).toBe(true);
  });
});

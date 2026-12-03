import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const refreshSession = vi.fn();
const invoke = vi.fn();
const select = vi.fn();
const toast = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: () => getSession(), refreshSession: () => refreshSession() },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    from: () => ({ select: () => select() }),
  },
}));
vi.mock("@/hooks/use-toast", () => ({ toast: (...args: unknown[]) => toast(...args) }));

import { SeletorFigurinhas } from "@/components/atendimento/SeletorFigurinhas";

const figurinha = { id: 1, intent_tag: "oi", label: "Acenar", media_url: "https://img/oi.webp", funnel_stage: "topo" };

function montar(onEnviada = vi.fn()) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cliente}>
      <SeletorFigurinhas telefone="11999999999" conversaId={42} onEnviada={onEnviada} />
    </QueryClientProvider>,
  );
  return onEnviada;
}

async function abrirEClicar() {
  fireEvent.click(screen.getByTitle("Enviar figurinha"));
  const figurinha = await screen.findByTitle("Acenar");
  await act(async () => {
    fireEvent.click(figurinha);
  });
}

beforeEach(() => {
  getSession.mockReset();
  refreshSession.mockReset();
  invoke.mockReset();
  select.mockReset();
  toast.mockReset();
  getSession.mockResolvedValue({ data: { session: { access_token: "token-valido" } } });
  refreshSession.mockResolvedValue({ data: { session: null } });
  invoke.mockResolvedValue({ data: {}, error: null });
  select.mockResolvedValue({ data: [figurinha], error: null });
  global.fetch = vi.fn() as never;
});

describe("envio autenticado de figurinhas", () => {
  it("usa a function com o cliente que renova a sessão", async () => {
    const onEnviada = montar();
    await abrirEClicar();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("figurinhas-enviar", {
      body: { telefone: "11999999999", intent_tag: "oi", conversa_id: 42 },
    }));
    expect(onEnviada).toHaveBeenCalledOnce();
    expect(refreshSession).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renova a sessão quando o token salvo está vazio", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "" } } });
    refreshSession.mockResolvedValue({ data: { session: { access_token: "token-renovado" } } });
    montar();
    await abrirEClicar();
    await waitFor(() => expect(invoke).toHaveBeenCalledOnce());
    expect(refreshSession).toHaveBeenCalledOnce();
  });

  it("não chama a function se a renovação não recuperar a sessão", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    montar();
    await abrirEClicar();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Sua sessão expirou, entre de novo",
      variant: "destructive",
    }));
    expect(refreshSession).toHaveBeenCalledOnce();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("mantém o aviso de 24 horas para o erro 409", async () => {
    const context = new Response(JSON.stringify({ janela_fechada: true }), { status: 409 });
    invoke.mockResolvedValue({ data: null, error: { message: "non-2xx", context } });
    montar();
    await abrirEClicar();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Passou de 24h desde a última mensagem da cliente, só dá para reabrir por template",
      variant: "destructive",
    }));
  });

  it("mostra a mensagem de erro enviada pela function", async () => {
    const context = new Response(JSON.stringify({ error: "Não foi possível enviar" }), { status: 400 });
    invoke.mockResolvedValue({ data: null, error: { message: "non-2xx", context } });
    montar();
    await abrirEClicar();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Erro ao enviar figurinha",
      description: "Não foi possível enviar",
      variant: "destructive",
    }));
  });
});

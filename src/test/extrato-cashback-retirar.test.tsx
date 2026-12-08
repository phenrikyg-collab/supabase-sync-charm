import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const rpcCashback = vi.fn();
const erro = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: any[]) => erro(...a), success: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { email: "a@b.c" } }) }));
vi.mock("@/hooks/useAtendimentoCollapsible", () => ({ useAtendimentoCollapsible: () => [true, vi.fn()] }));
vi.mock("@/components/cashback/JuntarCupons", () => ({ JuntarCupons: () => <button>Juntar cupons</button> }));
vi.mock("@/lib/cashback", async (orig) => ({
  ...(await orig<any>()),
  rpcCashback: (...a: any[]) => rpcCashback(...a),
}));

import { ExtratoCashback } from "@/components/cashback/ExtratoCashback";

const extrato = {
  cupons: [
    { id: "c1", code: "CASH-A", valor: 10, status: "ativo" },
    { id: "c2", code: "CASH-B", valor: 25, status: "ativo" },
    { id: "c3", code: "CASH-C", valor: 5, status: "usado" },
  ],
  lancamentos: [],
};

describe("ExtratoCashback, retirada por cupom", () => {
  beforeEach(() => { rpcCashback.mockReset(); erro.mockReset(); });

  it("mostra Retirar só nos cupons ativos e não há botão no rodapé", () => {
    render(<ExtratoCashback extrato={extrato} customer="1" />);
    expect(screen.getAllByRole("button", { name: "Retirar" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Retirar cupom" })).toBeNull();
  });

  it("retira o cupom clicado e mostra código e valor no título", async () => {
    rpcCashback.mockResolvedValue({});
    render(<ExtratoCashback extrato={extrato} customer="1" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Retirar" })[1]);
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByRole("heading").textContent?.replace(/\s/g, " ")).toBe("Retirar cupom CASH-B (R$ 25,00)");
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "erro" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Retirar cupom" }));
    await waitFor(() => expect(rpcCashback).toHaveBeenCalled());
    expect(rpcCashback.mock.calls[0][0]).toBe("cashback_ajuste_debito");
    expect(rpcCashback.mock.calls[0][1].p_cupom_id).toBe("c2");
  });

  it("mostra a mensagem que veio da RPC", async () => {
    rpcCashback.mockRejectedValue({ message: "cupom CASH-A nao esta ativo" });
    render(<ExtratoCashback extrato={extrato} customer="1" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Retirar" })[0]);
    const dlg = screen.getByRole("dialog");
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "x" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Retirar cupom" }));
    await waitFor(() => expect(erro).toHaveBeenCalledWith("cupom CASH-A nao esta ativo"));
  });
});

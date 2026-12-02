import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormularioProposta, PropostaDaConversa } from "@/components/atendimento/ProporCarrinho";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { chamarRpc } from "@/lib/supabaseRpc";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";

vi.mock("@/lib/supabaseRpc", () => ({ chamarRpc: vi.fn() }));
vi.mock("@/lib/edgeFunctions", () => ({ invokeEdgeFunction: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn() }, functions: { invoke: vi.fn() }, storage: { from: () => ({ upload: vi.fn() }) } },
}));
vi.mock("@/components/cashback/JuntarCupons", () => ({ JuntarCupons: () => null }));
vi.mock("@/components/atendimento/SeletorVariante", () => ({ SeletorVariante: () => null }));
vi.mock("@/components/atendimento/BuscaProduto", () => ({
  moedaBR: (v?: number | null) => String(v ?? ""),
  precoProduto: (p: { preco_promocional?: number | null; preco_cheio?: number | null }) =>
    p.preco_promocional ?? p.preco_cheio ?? 0,
  BuscaProduto: ({ onSelecionar }: { onSelecionar: (p: unknown) => void }) => (
    <button type="button" onClick={() => onSelecionar({ produto_id: "P1", nome: "Vestido", preco_cheio: 100 })}>
      add-produto
    </button>
  ),
}));

/** Preenche o bloco "Dados para o pedido na Tray" com valores válidos, pulando as chaves indicadas. */
function preencherTray(pular: string[] = []) {
  const valores: Record<string, string> = {
    "Nome completo": "Michelle Souza",
    CPF: "12345678901",
    "E-mail": "michelle@exemplo.com",
    "Celular": "11999998888",
    CEP: "01310100",
    Endereço: "Avenida Paulista",
    Número: "100",
    Bairro: "Bela Vista",
    Cidade: "São Paulo",
    UF: "SP",
  };
  for (const [rotulo, valor] of Object.entries(valores)) {
    if (pular.includes(rotulo)) continue;
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
  }
}

function montar(props: { nomeInicial?: string; telefone?: string; trayCustomerId?: string | number | null } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arvore = (
    <QueryClientProvider client={client}>
      <FormularioProposta
        conversaId={1}
        telefone={props.telefone ?? "11999998888"}
        nomeInicial={props.nomeInicial}
        trayCustomerId={props.trayCustomerId ?? null}
      />
    </QueryClientProvider>
  );
  const base = render(arvore);
  fireEvent.click(screen.getByText("add-produto"));
  fireEvent.change(screen.getByLabelText("Envio (preenchido pela opção de frete)"), { target: { value: "SEDEX" } });
  return base;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: { access_token: "token-teste" } }, error: null } as never);
  vi.mocked(chamarRpc).mockResolvedValue({ data: null, error: null } as never);
  vi.mocked(invokeEdgeFunction).mockResolvedValue({ ok: true, dados: {}, fonte: { conversa: [], cadastro: false } } as never);
  global.fetch = vi.fn().mockResolvedValue({ json: async () => ({}) }) as never;
});

describe("Texto do carrinho e geração da cobrança", () => {
  function montarTexto(quantidade = 1) {
    render(<FormularioProposta modo="texto" />);
    fireEvent.click(screen.getByText("add-produto"));
    if (quantidade !== 1) fireEvent.change(screen.getByRole("spinbutton"), { target: { value: quantidade } });
  }

  function respostaTexto() {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ texto: "Carrinho com Pix", avisos: ["Link de cartão não gerado: valor do link acima do limite de R$ 2000.00"] }) }) as never;
  }

  it("permite e-mail vazio, omite customer_email e envia o login no modo texto", async () => {
    respostaTexto();
    montarTexto();
    const botao = screen.getByRole("button", { name: "Gerar texto do carrinho" });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, opcoes] = vi.mocked(fetch).mock.calls[0];
    expect(opcoes?.headers).toMatchObject({ Authorization: "Bearer token-teste" });
    expect(JSON.parse(String(opcoes?.body))).not.toHaveProperty("customer_email");
    await waitFor(() => expect(screen.getByDisplayValue("Carrinho com Pix")).toBeInTheDocument());
  });

  it("bloqueia e-mail preenchido inválido e envia o válido sem espaços", async () => {
    respostaTexto();
    montarTexto();
    const email = screen.getByLabelText("E-mail da cliente (opcional)");
    fireEvent.change(email, { target: { value: "invalido" } });
    expect(screen.getByRole("button", { name: "Gerar texto do carrinho" })).toBeDisabled();
    fireEvent.change(email, { target: { value: " cliente@exemplo.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar texto do carrinho" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).customer_email).toBe("cliente@exemplo.com");
  });

  it("não faz a chamada sem sessão", async () => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
    montarTexto();
    fireEvent.click(screen.getByRole("button", { name: "Gerar texto do carrinho" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Sessão expirada, faça login de novo" })));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("trata HTTP 401 como sessão expirada antes de ler o corpo", async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 401 }) as never;
    montarTexto();
    fireEvent.click(screen.getByRole("button", { name: "Gerar texto do carrinho" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Sessão expirada, faça login de novo" })));
  });

  it("permite gerar texto acima de R$ 2.000 e mantém o Pix mesmo com avisos", async () => {
    respostaTexto();
    montarTexto(21);
    expect(screen.getByRole("button", { name: "Gerar texto do carrinho" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Gerar texto do carrinho" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const corpo = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(corpo.itens[0].quantidade).toBe(21);
    await waitFor(() => expect(screen.getByDisplayValue("Carrinho com Pix")).toBeInTheDocument());
  });

  it("confirma proposta com Authorization e mostra o campo error sem alterar", async () => {
    vi.mocked(chamarRpc).mockResolvedValue({ data: { id: "P1", status: "aguardando_confirmacao", total_cartao: 100 }, error: null } as never);
    global.fetch = vi.fn().mockResolvedValue({ ok: false, text: async () => JSON.stringify({ error: "Limite do servidor", erro: "Outro erro" }) }) as never;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><PropostaDaConversa conversaId={1} propostaId="P1" /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Gerar link (cartão)" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar e enviar" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Limite do servidor", variant: "destructive" }));
    expect(vi.mocked(fetch).mock.calls[0][1]?.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer token-teste" });
  });

  it("envia proposta no WhatsApp com o token da sessão", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }) as never;
    montar({ trayCustomerId: 123 });
    fireEvent.click(screen.getByRole("button", { name: "Enviar proposta no WhatsApp" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Proposta enviada no WhatsApp" }));
    expect(vi.mocked(fetch).mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer token-teste" });
  });

  it.each(["sem sessão", "401"])("não envia proposta no WhatsApp com %s", async (cenario) => {
    if (cenario === "sem sessão") vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
    else global.fetch = vi.fn().mockResolvedValue({ status: 401 }) as never;
    montar({ trayCustomerId: 123 });
    fireEvent.click(screen.getByRole("button", { name: "Enviar proposta no WhatsApp" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Sessão expirada, faça login de novo", variant: "destructive" })));
    if (cenario === "sem sessão") expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["sem sessão", "401"])("não confirma cobrança com %s", async (cenario) => {
    if (cenario === "sem sessão") vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
    else global.fetch = vi.fn().mockResolvedValue({ status: 401 }) as never;
    vi.mocked(chamarRpc).mockResolvedValue({ data: { id: "P1", status: "aguardando_confirmacao", total_cartao: 100 }, error: null } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><PropostaDaConversa conversaId={1} propostaId="P1" /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Gerar link (cartão)" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar e enviar" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Sessão expirada, faça login de novo", variant: "destructive" }));
    if (cenario === "sem sessão") expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Dados para o pedido na Tray", () => {
  it("destaca o nome pré-preenchido inválido sem precisar de toque", () => {
    montar({ nomeInicial: "Michelle" });
    const nome = screen.getByLabelText("Nome completo");
    expect(nome).toHaveAttribute("aria-invalid", "true");
    expect(nome.className).toContain("border-destructive");
    expect(screen.getByText("Informe nome e sobrenome")).toBeInTheDocument();
  });

  it("não pinta de vermelho o campo vazio que ainda não foi tocado", () => {
    montar({ nomeInicial: "Michelle" });
    const cpf = screen.getByLabelText("CPF");
    expect(cpf).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("CPF precisa de 11 dígitos")).not.toBeInTheDocument();
    // mas ele continua na lista do que falta
    expect(screen.getByText(/Falta para o cadastro e a nota fiscal:/).textContent).toContain("CPF");
  });

  it("lista só os campos com problema, com rótulos curtos", () => {
    montar({ nomeInicial: "Michelle" });
    preencherTray(["Nome completo"]);
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "michelle.atual.com" } });
    expect(screen.getByText("Falta para o cadastro e a nota fiscal: nome e sobrenome, e-mail")).toBeInTheDocument();
    expect(screen.getByText("E-mail inválido")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome completo")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("E-mail")).toHaveAttribute("aria-invalid", "true");
  });

  it("libera o botão quando tudo está preenchido e sem erros", () => {
    montar({ nomeInicial: "Michelle" });
    const botao = screen.getByRole("button", { name: /Enviar proposta no WhatsApp/ });
    expect(botao).toBeDisabled();
    preencherTray();
    expect(screen.queryByText(/Falta para o cadastro e a nota fiscal:/)).not.toBeInTheDocument();
    expect(botao).toBeEnabled();
  });

  it("marca em vermelho o campo esvaziado pela consultora com 'Obrigatório'", () => {
    montar();
    const endereco = screen.getByLabelText("Endereço");
    fireEvent.change(endereco, { target: { value: "Avenida Paulista" } });
    expect(screen.queryByText("Obrigatório")).not.toBeInTheDocument();
    fireEvent.change(endereco, { target: { value: "" } });
    expect(endereco).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Obrigatório")).toBeInTheDocument();
  });

  it("aceita o celular com ou sem 55", () => {
    montar();
    const celular = screen.getByLabelText("Celular");
    fireEvent.change(celular, { target: { value: "11999998888" } });
    expect(celular).not.toHaveAttribute("aria-invalid");
    fireEvent.change(celular, { target: { value: "+55 11 99999-8888" } });
    expect(celular).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Obrigatório")).not.toBeInTheDocument();
  });
});

describe("Preenchimento automático dos dados da Tray", () => {
  const dadosFunction = {
    nome: "Michelle Souza Lima",
    cpf: "12345678901",
    email: "michelle@exemplo.com",
    cep: "01310100",
    endereco: "Avenida Paulista",
    numero: "100",
    complemento: null,
    bairro: "Bela Vista",
    cidade: "São Paulo",
    uf: "sp",
  };

  it("preenche campos vazios ou inválidos não tocados, com máscaras de CPF e CEP", async () => {
    vi.mocked(invokeEdgeFunction).mockResolvedValue({ ok: true, dados: dadosFunction, fonte: { conversa: ["nome"], cadastro: true } } as never);
    montar({ nomeInicial: "Michelle" });
    await waitFor(() => expect(screen.getByLabelText("Nome completo")).toHaveValue("Michelle Souza Lima"));
    expect(screen.getByLabelText("CPF")).toHaveValue("123.456.789-01");
    expect(screen.getByLabelText("CEP")).toHaveValue("01310-100");
    expect(screen.getByLabelText("UF")).toHaveValue("SP");
    expect(screen.getByLabelText("Complemento")).toHaveValue("");
    expect(invokeEdgeFunction).toHaveBeenCalledWith("whatsapp-dados-cliente", { conversa_id: 1 });
    expect(screen.getByText("Preenchido com os dados da conversa. Confira antes de enviar.")).toBeInTheDocument();
  });

  it("nunca sobrescreve campo que a consultora digitou", async () => {
    let resolver: (v: unknown) => void = () => {};
    vi.mocked(invokeEdgeFunction).mockImplementation(
      () => new Promise((res) => { resolver = res; }) as never,
    );
    montar({ nomeInicial: "Michelle" });
    // a consultora digita o bairro enquanto a busca ainda está em andamento
    fireEvent.change(screen.getByLabelText("Bairro"), { target: { value: "Centro" } });
    resolver({ ok: true, dados: dadosFunction, fonte: { conversa: [], cadastro: true } });
    await waitFor(() => expect(screen.getByLabelText("Nome completo")).toHaveValue("Michelle Souza Lima"));
    expect(screen.getByLabelText("Bairro")).toHaveValue("Centro");
  });

  it("destaca de leve o campo preenchido até a consultora editar", async () => {
    vi.mocked(invokeEdgeFunction).mockResolvedValue({ ok: true, dados: dadosFunction, fonte: { conversa: [], cadastro: true } } as never);
    montar();
    await waitFor(() => expect(screen.getByLabelText("CPF")).toHaveValue("123.456.789-01"));
    const cpf = screen.getByLabelText("CPF");
    expect(cpf.className).toContain("bg-amber-50");
    fireEvent.change(cpf, { target: { value: "123.456.789-02" } });
    expect(screen.getByLabelText("CPF").className).not.toContain("bg-amber-50");
  });

  it("mostra o spinner enquanto busca e some depois", async () => {
    let resolver: (v: unknown) => void = () => {};
    vi.mocked(invokeEdgeFunction).mockImplementation(
      () => new Promise((res) => { resolver = res; }) as never,
    );
    montar();
    expect(screen.getByText("Buscando dados na conversa...")).toBeInTheDocument();
    resolver({ ok: true, dados: {}, fonte: { conversa: [], cadastro: false } });
    await waitFor(() => expect(screen.queryByText("Buscando dados na conversa...")).not.toBeInTheDocument());
    // nada foi preenchido: nenhum aviso aparece
    expect(screen.queryByText(/Preenchido com os dados da conversa/)).not.toBeInTheDocument();
  });

  it("erro na function é silencioso e não bloqueia a digitação", async () => {
    vi.mocked(invokeEdgeFunction).mockRejectedValue(new Error("falhou") as never);
    montar();
    await waitFor(() => expect(screen.queryByText("Buscando dados na conversa...")).not.toBeInTheDocument());
    expect(screen.queryByText(/Preenchido com os dados da conversa/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("CPF"), { target: { value: "12345678901" } });
    expect(screen.getByLabelText("CPF")).toHaveValue("123.456.789-01");
  });

  it("ao corrigir o CEP, o endereço passa a ser o do CEP novo", async () => {
    const porCep: Record<string, unknown> = {
      "01310100": { logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" },
      "30130010": { logradouro: "Rua da Bahia", bairro: "Centro", localidade: "Belo Horizonte", uf: "MG" },
    };
    global.fetch = vi.fn().mockImplementation(async (url: string) => ({
      json: async () => porCep[url.match(/ws\/(\d+)\//)?.[1] ?? ""] ?? {},
    })) as never;
    montar();
    fireEvent.change(screen.getByLabelText("CEP"), { target: { value: "01310100" } });
    await waitFor(() => expect(screen.getByLabelText("Endereço")).toHaveValue("Avenida Paulista"));
    fireEvent.change(screen.getByLabelText("CEP"), { target: { value: "30130010" } });
    await waitFor(() => expect(screen.getByLabelText("Endereço")).toHaveValue("Rua da Bahia"));
    expect(screen.getByLabelText("Bairro")).toHaveValue("Centro");
    expect(screen.getByLabelText("Cidade")).toHaveValue("Belo Horizonte");
    expect(screen.getByLabelText("UF")).toHaveValue("MG");
  });

  it("a primeira busca de CEP não apaga o endereço que veio da conversa", async () => {
    vi.mocked(invokeEdgeFunction).mockResolvedValue({ ok: true, dados: { ...dadosFunction, endereco: "Av. Paulista, bloco B" }, fonte: { conversa: [], cadastro: true } } as never);
    global.fetch = vi.fn().mockResolvedValue({
      json: async () => ({ logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" }),
    }) as never;
    montar();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByLabelText("Endereço")).toHaveValue("Av. Paulista, bloco B"));
  });

  it("Buscar de novo chama a function de novo aplicando as mesmas regras", async () => {
    vi.mocked(invokeEdgeFunction).mockResolvedValue({ ok: true, dados: dadosFunction, fonte: { conversa: [], cadastro: true } } as never);
    montar();
    await waitFor(() => expect(screen.getByText("Buscar de novo")).toBeInTheDocument());
    // consultora editou o nome; a nova busca não pode sobrescrever
    fireEvent.change(screen.getByLabelText("Nome completo"), { target: { value: "Michelle S. Lima" } });
    vi.mocked(invokeEdgeFunction).mockClear();
    fireEvent.click(screen.getByText("Buscar de novo"));
    await waitFor(() => expect(invokeEdgeFunction).toHaveBeenCalledWith("whatsapp-dados-cliente", { conversa_id: 1 }));
    expect(screen.getByLabelText("Nome completo")).toHaveValue("Michelle S. Lima");
  });
});

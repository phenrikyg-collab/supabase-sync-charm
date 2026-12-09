import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listar: vi.fn(), definir: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/videosVitrine", async (orig) => ({
  ...(await orig<typeof import("@/lib/videosVitrine")>()),
  listarVideos: mocks.listar,
  videoProdutosDefinir: mocks.definir,
  metricasPorVideo: async () => ({}),
  errosDownloadPorMedia: async () => ({ m3: "sem media_url na Graph" }),
  produtosPorIds: async (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { produto_id: id, nome: `Peça ${id}`, preco_venda: 1, estoque: 1, link: null, imagem: null }])),
}));
import { VideosTab } from "@/components/videos/VideosTab";
import { SwitchVitrine } from "@/components/social-commerce/SwitchVitrine";
import { arquivoEhMp4, avisoArquivoVideo } from "@/lib/videosVitrine";
import { TooltipProvider } from "@/components/ui/tooltip";

const video = (extra: Record<string, unknown>) => ({
  id: "v1", titulo: "Vídeo um", video_url: "https://x/v.mp4", poster_url: null, storage_path: null,
  origem: "upload", tipo: "vod", som_liberado: false, ativo: true, criado_em: null,
  videos_produtos: [], videos_placement: [], ...extra,
});
const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider><VideosTab /></TooltipProvider>
    </QueryClientProvider>,
  );

beforeEach(() => vi.clearAllMocks());

describe("aviso do arquivo do vídeo", () => {
  it("segue os três estados", () => {
    expect(avisoArquivoVideo("upload", null)).toEqual({ texto: "Processando envio", tom: "neutro" });
    expect(avisoArquivoVideo("instagram", null)).toEqual({ texto: "Aguardando download", tom: "neutro" });
    expect(avisoArquivoVideo("instagram", "", "erro x")).toEqual({ texto: "Falha no download", tom: "erro", detalhe: "erro x" });
    expect(avisoArquivoVideo("upload", "https://x/v.mp4")).toBeNull();
    expect(avisoArquivoVideo("instagram", "https://x/v.mp4", "erro x")).toBeNull();
  });
  it("mostra cada estado na lista", async () => {
    mocks.listar.mockResolvedValue([
      video({ id: "a", titulo: "A", video_url: null }),
      video({ id: "b", titulo: "B", video_url: null, origem: "instagram", media_id: "m2" }),
      video({ id: "c", titulo: "C", video_url: null, origem: "instagram", media_id: "m3" }),
      video({ id: "d", titulo: "D" }),
    ]);
    montar();
    expect(await screen.findByText("Processando envio")).toBeInTheDocument();
    expect(screen.getAllByText("Aguardando download")).toHaveLength(1);
    expect(screen.getAllByText("Falha no download")).toHaveLength(1);
    expect(screen.queryByText(/sem arquivo/i)).toBeNull();
  });
});

describe("peças do vídeo", () => {
  it("a lista mostra as peças salvas sem recarregar a página", async () => {
    mocks.listar.mockResolvedValueOnce([video({ videos_produtos: [{ tray_product_id: "10", principal: true, ordem: 0 }] })]);
    mocks.listar.mockResolvedValue([video({ videos_produtos: [{ tray_product_id: "20", principal: true, ordem: 0 }] })]);
    mocks.definir.mockResolvedValue({ ok: true });
    montar();
    expect(await screen.findByText("Peça 10")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Marcar peças"));
    fireEvent.click(await screen.findByRole("button", { name: "Salvar peças" }));
    await waitFor(() => expect(mocks.definir).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("cell", { name: "Peça 20" })).toBeInTheDocument());
    expect(screen.queryByRole("cell", { name: "Peça 10" })).toBeNull();
  });
});

describe("Subir na vitrine do site", () => {
  const base = { tipo: "REELS", temPecas: true, arquivo: "reel.MP4", ligado: true, onChange: () => {} };
  it("aparece ligado em REELS com peças e mp4, sem avisos", () => {
    render(<SwitchVitrine {...base} />);
    const sw = screen.getByRole("switch", { name: "Subir na vitrine do site" });
    expect(sw).toBeChecked();
    expect(sw).toBeEnabled();
    expect(screen.getByText("Ao publicar, o vídeo entra na página das peças selecionadas")).toBeInTheDocument();
    expect(screen.queryByText(/não é .mp4/)).toBeNull();
  });
  it.each(["CAROUSEL", "IMAGE", "STORIES"])("some em %s", (tipo) => {
    const { container } = render(<SwitchVitrine {...base} tipo={tipo} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("sem peças fica desabilitado com o aviso", () => {
    render(<SwitchVitrine {...base} temPecas={false} />);
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.getByText("Selecione as peças do post para usar a vitrine")).toBeInTheDocument();
  });
  it("arquivo que não é mp4 mantém ligado e avisa", () => {
    render(<SwitchVitrine {...base} arquivo="https://x/reel.mov?token=1.mp4" />);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByText("Arquivo não é .mp4, o navegador pode não tocar. Converta antes de publicar.")).toBeInTheDocument();
    expect(arquivoEhMp4("https://x/a.mp4?t=1")).toBe(true);
  });
});

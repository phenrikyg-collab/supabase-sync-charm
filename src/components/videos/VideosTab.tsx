import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, Pencil, Tag } from "lucide-react";
import { VideoFormDialog } from "./VideoFormDialog";
import { PecasVideoDialog } from "./PecasVideoDialog";
import {
  listarVideos, excluirVideo, metricasPorVideo, produtosPorIds, pct,
  errosDownloadPorMedia, avisoArquivoVideo, CHAVE_VIDEOS,
  type MetricaVideo, type ProdutoPai, type VideoLinha,
} from "@/lib/videosVitrine";

function resumoPlacements(v: VideoLinha) {
  const ps = v.videos_placement ?? [];
  if (!ps.length) return "—";
  return ps
    .map((p) => `${p.tipo}${p.alvo ? `:${p.alvo}` : ""} (${p.formato})`)
    .join(", ");
}

function AvisoArquivoSelo({ video, erro }: { video: VideoLinha; erro?: string }) {
  const aviso = avisoArquivoVideo(video.origem, video.video_url, erro);
  if (!aviso) return null;
  if (aviso.tom === "neutro") return <p className="text-xs text-muted-foreground">{aviso.texto}</p>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help text-xs font-medium text-destructive">{aviso.texto}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{aviso.detalhe}</TooltipContent>
    </Tooltip>
  );
}

export function VideosTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<{ aberto: boolean; video: VideoLinha | null }>({ aberto: false, video: null });
  const [excluir, setExcluir] = useState<VideoLinha | null>(null);
  const [pecas, setPecas] = useState<VideoLinha | null>(null);

  const consulta = useQuery({
    queryKey: [...CHAVE_VIDEOS, "lista"],
    queryFn: async () => {
      const lista = await listarVideos();
      const ids = lista.flatMap((v) => (v.videos_produtos ?? []).map((p) => String(p.tray_product_id)));
      const semArquivo = lista
        .filter((v) => v.origem === "instagram" && !v.video_url && v.media_id)
        .map((v) => String(v.media_id));
      const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const [produtos, metricas, erros] = await Promise.all([
        ids.length ? produtosPorIds(ids) : Promise.resolve({} as Record<string, ProdutoPai>),
        metricasPorVideo(desde).catch(() => ({} as Record<string, MetricaVideo>)),
        errosDownloadPorMedia(semArquivo).catch(() => ({} as Record<string, string>)),
      ]);
      return { lista, produtos, metricas, erros };
    },
  });
  const videos = consulta.data?.lista ?? [];
  const produtos = consulta.data?.produtos ?? {};
  const metricas = consulta.data?.metricas ?? {};
  const erros = consulta.data?.erros ?? {};
  const carregando = consulta.isLoading;
  const carregar = () => queryClient.invalidateQueries({ queryKey: CHAVE_VIDEOS });

  useEffect(() => {
    if (!consulta.error) return;
    toast({ title: "Não deu para carregar os vídeos", description: (consulta.error as Error).message, variant: "destructive" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta.error]);

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirVideo(excluir.id);
      toast({ title: "Vídeo removido da vitrine", description: "O arquivo continua guardado no armazenamento." });
      setExcluir(null);
      carregar();
    } catch (e: any) {
      toast({ title: "Não deu para excluir", description: e.message, variant: "destructive" });
    }
  };

  const temEvento = Object.keys(metricas).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button onClick={() => setForm({ aberto: true, video: null })}>
          <Plus className="mr-1 h-4 w-4" /> Novo vídeo
        </Button>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">Capa</TableHead>
              <TableHead>Título</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Produtos</TableHead>
              <TableHead>Onde aparece</TableHead>
              <TableHead>Som</TableHead>
              <TableHead>Ativo</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregando ? (
              Array.from({ length: 4 }).map((_, i) => (
                <TableRow key={i}><TableCell colSpan={9}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
              ))
            ) : videos.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  Nenhum vídeo na vitrine ainda.
                </TableCell>
              </TableRow>
            ) : (
              videos.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    {v.poster_url ? (
                      <img src={v.poster_url} alt="" className="h-14 w-9 rounded object-cover" />
                    ) : (
                      <div className="h-14 w-9 rounded bg-muted" />
                    )}
                  </TableCell>
                  <TableCell className="max-w-[220px] text-sm">
                    <p className="truncate">{v.titulo ?? "-"}</p>
                    <AvisoArquivoSelo video={v} erro={v.media_id ? erros[String(v.media_id)] : undefined} />
                  </TableCell>
                  <TableCell><Badge variant="secondary">{v.origem ?? "—"}</Badge></TableCell>
                  <TableCell className="text-sm">{v.tipo ?? "vod"}</TableCell>
                  <TableCell className="max-w-[200px] text-xs">
                    {(v.videos_produtos ?? []).length
                      ? (v.videos_produtos ?? [])
                          .map((p) => produtos[String(p.tray_product_id)]?.nome ?? p.tray_product_id)
                          .join(", ")
                      : "—"}
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate text-xs">{resumoPlacements(v)}</TableCell>
                  <TableCell className="text-sm">{v.som_liberado ? "liberado" : "mudo"}</TableCell>
                  <TableCell className="text-sm">{v.ativo ? "sim" : "não"}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" title="Marcar peças" onClick={() => setPecas(v)}>
                        <Tag className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => setForm({ aberto: true, video: v })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => setExcluir(v)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Desempenho dos últimos 30 dias</CardTitle>
        </CardHeader>
        <CardContent>
          {!temEvento ? (
            <p className="text-sm text-muted-foreground">Sem dados ainda</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vídeo</TableHead>
                  <TableHead>Play / impressão</TableHead>
                  <TableHead>Clique / play</TableHead>
                  <TableHead>Carrinho / clique</TableHead>
                  <TableHead>Conclusões</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {videos.map((v) => {
                  const m = metricas[v.id];
                  return (
                    <TableRow key={v.id}>
                      <TableCell className="max-w-[240px] truncate text-sm">{v.titulo ?? v.id}</TableCell>
                      {m ? (
                        <>
                          <TableCell>{pct(m.plays, m.impressoes)}</TableCell>
                          <TableCell>{pct(m.cliques, m.plays)}</TableCell>
                          <TableCell>{pct(m.add_cart, m.cliques)}</TableCell>
                          <TableCell>{m.conclusoes}</TableCell>
                        </>
                      ) : (
                        <TableCell colSpan={4} className="text-sm text-muted-foreground">Sem dados ainda</TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <PecasVideoDialog
        aberto={!!pecas}
        videoId={pecas?.id ?? null}
        produtosIniciais={pecas?.videos_produtos ?? []}
        onFechar={() => setPecas(null)}
        onSalvo={carregar}
      />

      <VideoFormDialog
        aberto={form.aberto}
        video={form.video}
        onFechar={() => setForm({ aberto: false, video: null })}
        onSalvo={carregar}
      />

      <AlertDialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este vídeo da vitrine?</AlertDialogTitle>
            <AlertDialogDescription>
              Sai da vitrine do site. O arquivo continua guardado. Se for só para tirar do ar,
              prefira desmarcar "Ativo".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusao}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

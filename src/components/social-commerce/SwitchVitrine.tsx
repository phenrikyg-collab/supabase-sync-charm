import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { arquivoEhMp4 } from "@/lib/videosVitrine";

interface Props {
  tipo: string;
  temPecas: boolean;
  /** Nome do arquivo novo ou URL da mídia já salva; null quando ainda não há mídia. */
  arquivo: string | null;
  ligado: boolean;
  onChange: (v: boolean) => void;
}

/** Só REELS vai para a vitrine da página das peças; nos outros tipos o controle some. */
export function SwitchVitrine({ tipo, temPecas, arquivo, ligado, onChange }: Props) {
  if (tipo !== "REELS") return null;
  const naoMp4 = temPecas && !!arquivo && !arquivoEhMp4(arquivo);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <Label htmlFor="vitrine-site" className="text-sm cursor-pointer">
            Subir na vitrine do site
          </Label>
          <p className="text-xs text-muted-foreground">
            Ao publicar, o vídeo entra na página das peças selecionadas
          </p>
        </div>
        <Switch
          id="vitrine-site"
          checked={temPecas && ligado}
          disabled={!temPecas}
          onCheckedChange={(v) => onChange(!!v)}
        />
      </div>
      {!temPecas && (
        <p className="text-xs text-muted-foreground">Selecione as peças do post para usar a vitrine</p>
      )}
      {naoMp4 && (
        <p className="rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-warning">
          Arquivo não é .mp4, o navegador pode não tocar. Converta antes de publicar.
        </p>
      )}
    </div>
  );
}

import { supabase } from "@/integrations/supabase/client";
import { chamarRpc } from "@/lib/supabaseRpc";

/** Chaves de alerta na ordem em que aparecem na tela. */
export const ALERTAS: { chave: string; rotulo: string; tom: "vermelho" | "ambar" | "neutro" }[] = [
  { chave: "codigo_vence_48h", rotulo: "Códigos vencendo em 48h", tom: "ambar" },
  { chave: "aberta_sem_codigo", rotulo: "Sem código de postagem", tom: "vermelho" },
  { chave: "entregue_sem_conferencia_3d", rotulo: "Chegou e não foi conferida", tom: "ambar" },
  { chave: "troca_sem_contato_24h", rotulo: "Troca sem contato da consultora", tom: "ambar" },
  { chave: "reestoque_pendente", rotulo: "Peças esperando reestoque", tom: "neutro" },
  { chave: "nf_pendente", rotulo: "NF de devolução pendente", tom: "neutro" },
];

export const CONDICOES = [
  { valor: "perfeita", rotulo: "Perfeita" },
  { valor: "com_uso", rotulo: "Com uso" },
  { valor: "avariada", rotulo: "Avariada" },
  { valor: "nao_recebida", rotulo: "Não recebida" },
  { valor: "peca_diferente", rotulo: "Peça diferente" },
];

export const DESTINOS = [
  { valor: "reestoque", rotulo: "Reestoque" },
  { valor: "conserto", rotulo: "Conserto" },
  { valor: "descarte", rotulo: "Descarte" },
  { valor: "devolver_cliente", rotulo: "Devolver à cliente" },
];

export const BUCKET_FOTOS = "reversa-fotos";

export type LinhaFila = Record<string, any>;

export type RespostaLista = {
  alertas?: Record<string, number>;
  contagens?: Record<string, number>;
  status?: Array<{ status: string; rotulo?: string; total?: number }>;
  itens?: LinhaFila[];
  linhas?: LinhaFila[];
  total?: number;
};

function desembrulhar<T>(data: any): T {
  // As RPCs devolvem json (objeto) ou setof (array de uma linha).
  if (Array.isArray(data) && data.length === 1 && typeof data[0] === "object") {
    const unica = data[0];
    const chaves = Object.keys(unica ?? {});
    if (chaves.length === 1 && typeof unica[chaves[0]] === "object") return unica[chaves[0]] as T;
  }
  return data as T;
}

async function rpc<T = any>(nome: string, args?: Record<string, any>): Promise<T> {
  const { data, error } = await (supabase as any).rpc(nome, args);
  if (error) throw new Error(error.message);
  return desembrulhar<T>(data);
}

export const painelLista = (args: {
  p_status?: string | null;
  p_busca?: string | null;
  p_limit?: number;
  p_offset?: number;
}) => rpc<RespostaLista>("reversa_painel_lista", args);

export type GrupoCliente = {
  cliente?: string;
  chave: string;
  solicitacoes?: number;
  enderecos_diferentes?: boolean;
  codigos_distintos?: number;
  desde_br?: string;
  lista?: LinhaFila[];
};

/** Fila agrupada por cliente (uma entrada por cliente com solicitações abertas). */
export const painelGrupos = (p_limite = 50) =>
  rpc<GrupoCliente[]>("reversa_painel_grupos", { p_limite });

export type RespostaPecasRetorno = {
  linhas?: Record<string, any>[];
  resumo?: Record<string, { linhas?: number; pecas?: number }>;
  horas_alerta?: number;
  etapas?: { chave: string; rotulo: string }[];
};

/** Acompanhamento peça a peça, da postagem até voltar a vender na Tray. */
export const pecasRetorno = (p_filtro: Record<string, any>) =>
  rpc<RespostaPecasRetorno>("reversa_pecas_retorno", { p_filtro });

export const painelDetalhe = (p_id: string) =>
  rpc<Record<string, any>>("reversa_painel_detalhe", { p_id });

export const conferir = (args: {
  p_id: string;
  p_itens: any[];
  p_aprovar: boolean;
  p_recusa_motivo?: string | null;
}) => rpc("reversa_conferir", args);

export const consultoraContato = (p_id: string, p_obs: string) =>
  rpc("reversa_consultora_contato", { p_id, p_obs });

export const vincularPedidoNovo = (
  p_id: string,
  p_tray_order_id: string,
  p_credito: number | null,
) => rpc("reversa_vincular_pedido_novo", { p_id, p_tray_order_id, p_credito });

export const cancelarSolicitacao = (p_id: string, p_motivo: string) =>
  rpc("reversa_cancelar", { p_id, p_motivo });

export type MotivoEncerramento = { codigo: string; rotulo: string };

export const encerrarMotivos = () => rpc<MotivoEncerramento[]>("reversa_encerrar_motivos");

export const encerrarTroca = (p_id: string, p_motivo: string, p_detalhe: string) =>
  rpc<Record<string, any>>("reversa_encerrar", { p_id, p_motivo, p_detalhe });

export function podeEncerrarTroca(preferencia: unknown, status: unknown) {
  return preferencia === "troca" && !["concluida", "cancelada", "recusada"].includes(String(status));
}

export function motivoEncerramentoValido(motivos: MotivoEncerramento[], motivo: string, detalhe: string) {
  return motivos.some((item) => item.codigo === motivo) && (motivo !== "outro" || detalhe.trim().length > 0);
}

/** Converte a preferência da solicitação (reembolso <-> troca), sem avisar a cliente. */
export const converterPreferencia = (
  p_id: string,
  p_para: "troca" | "reembolso",
  p_motivo: string,
) => rpc("reversa_converter_preferencia", { p_id, p_para, p_motivo, p_avisar: false });

export const painelCriar = (p_payload: Record<string, any>) =>
  rpc<Record<string, any>>("reversa_painel_criar", { p_payload });

/** Busca interna do painel: mesmo formato do portal, sem limite por IP. */
export const painelBuscarPedido = (p_pedido: string, p_identificador: string) =>
  rpc<any>("reversa_painel_buscar_pedido", { p_pedido, p_identificador });

export const configListar = () => rpc<any>("reversa_config_listar");

export const configSalvar = (p_chave: string, p_valor: any) =>
  rpc("reversa_config_salvar", { p_chave, p_valor });

export const prepararReembolso = (p_solicitacao_id: string) =>
  rpc("fn_reembolso_preparar_reversa", { p_solicitacao_id });

/** Grava CPF/CNPJ da cliente para a pré-postagem sair com rastreio. */
export const definirDocumento = (p_solicitacao_id: string, p_documento: string) =>
  rpc<{ ok?: boolean; protocolo?: string }>("reversa_definir_documento", {
    p_solicitacao_id,
    p_documento,
  });

/** Máscara de CPF (11 dígitos) ou CNPJ (14). Fora isso, devolve como veio. */
export function mascararDocumento(valor?: string | null) {
  const dig = String(valor ?? "").replace(/\D/g, "");
  if (dig.length === 11)
    return dig.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (dig.length === 14)
    return dig.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return texto(valor);
}

/** Ações dos Correios sempre pela edge function — nunca chamada direta do front. */
export async function correios(acao: "autorizar" | "revalidar" | "cancelar", solicitacao_id: string) {
  const { data, error } = await supabase.functions.invoke("reversa-correios", {
    body: { acao, solicitacao_id },
  });
  if (error) {
    let msg = error.message;
    try {
      const corpo = await (error as any).context?.json?.();
      if (corpo?.erro || corpo?.error) msg = corpo.erro ?? corpo.error;
    } catch {
      /* mantém a mensagem original */
    }
    throw new Error(msg);
  }
  if (data && (data.erro || data.error)) throw new Error(data.erro ?? data.error);
  return data;
}

const FUNCOES_URL = "https://ezdtulcrqzmgocamjwwl.supabase.co/functions/v1";

/** Chama uma edge function da reversa com a sessão de quem está logado.
 *  Devolve o corpo e o status para o painel tratar 409 como aviso. */
export async function funcaoTroca(
  nome: "reversa-troca-cupom" | "reversa-troca-bling",
  corpo: { acao: "simular" | "criar"; solicitacao_id: string },
): Promise<{ status: number; dados: any }> {
  const { data } = await supabase.auth.getSession();
  let session = data.session;
  if (!session?.access_token) {
    const { data: renovada } = await supabase.auth.refreshSession();
    session = renovada.session;
  }
  if (!session?.access_token) throw new Error("Sua sessão expirou, entre de novo");
  const resposta = await fetch(`${FUNCOES_URL}/${nome}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(corpo),
  });
  let dados: any = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }
  return { status: resposta.status, dados };
}

/** Mensagem de erro do backend, sem traduzir nem resumir. */
export function mensagemBackend(dados: any, padrao = "Não deu certo") {
  return String(dados?.erro ?? dados?.error ?? dados?.mensagem ?? dados?.message ?? padrao);
}

/** URL assinada das fotos enviadas pela cliente (bucket privado). */
export async function urlFoto(caminho: string): Promise<string> {
  const limpo = caminho.replace(new RegExp(`^${BUCKET_FOTOS}/`), "");
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrl(limpo, 300);
  if (error || !data?.signedUrl) throw new Error("Não foi possível abrir a foto.");
  return data.signedUrl;
}

export const traco = "-";

export function formatarData(valor?: string | null) {
  if (!valor) return traco;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleDateString("pt-BR");
}

export function formatarDataHora(valor?: string | null) {
  if (!valor) return traco;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function moeda(valor?: number | string | null) {
  const n = typeof valor === "string" ? Number(valor) : valor;
  if (n == null || Number.isNaN(n)) return traco;
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const texto = (v: any) => (v == null || v === "" ? traco : String(v));

/** Código vence em até 2 dias (ou já venceu). */
export function codigoVencendo(valido_ate?: string | null) {
  if (!valido_ate) return false;
  const d = new Date(valido_ate);
  if (Number.isNaN(d.getTime())) return false;
  const limite = new Date();
  limite.setDate(limite.getDate() + 2);
  return d.getTime() <= limite.getTime();
}

export interface EventoCorreio {
  descricao?: string | null;
  local?: string | null;
  quando_br?: string | null;
}

export interface LinhaFluxo {
  id?: string | number;
  protocolo?: string;
  pedido?: string;
  cliente_nome?: string;
  celular?: string;
  preferencia_rotulo?: string;
  status_rotulo?: string;
  valor_br?: string;
  pecas?: number;
  fotos?: string[];
  codigo?: string;
  rastreio?: string;
  servico?: string;
  valido_ate_br?: string;
  eventos?: EventoCorreio[];
  consultado_em_br?: string;
  postado_em_br?: string;
  entregue_em_br?: string;
  conferida_em_br?: string;
  criado_em_br?: string;
  pendencias?: string[];
  escolha?: {
    tipo?: string;
    produto?: string;
    tamanho?: string;
    credito_br?: string;
    diferenca_br?: string;
  } | null;
  nf_status?: string;
  nf_numero?: string;
  parado_ha_dias?: number;
  postagem_compartilhada?: boolean;
  protocolo_da_postagem?: string;
}

export async function painelFluxo(aba: "transito" | "tratamento", limite = 100) {
  const { data, error } = await chamarRpc("reversa_painel_fluxo", { p_aba: aba, p_limite: limite });
  if (error) throw error;
  return data as {
    linhas?: LinhaFluxo[];
    aba?: string;
    contagens?: { transito?: number; tratamento?: number };
  };
}

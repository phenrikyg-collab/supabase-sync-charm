import { useEffect, useRef, useState } from "react";
import { JuntarCupons } from "@/components/cashback/JuntarCupons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle, CheckCircle2, Clock, Copy, Download, Loader2, Plus, ShoppingCart, Trash2, Truck,
} from "lucide-react";
import { BuscaProduto, ProdutoPagamento, moedaBR, precoProduto } from "@/components/atendimento/BuscaProduto";
import { SeletorVariante } from "@/components/atendimento/SeletorVariante";
import { chamarRpc } from "@/lib/supabaseRpc";
import { invokeEdgeFunction } from "@/lib/edgeFunctions";

const EXTERNAL_SUPABASE_URL = "https://ezdtulcrqzmgocamjwwl.supabase.co";
const PROPOR_CARRINHO_URL = `${EXTERNAL_SUPABASE_URL}/functions/v1/propor-carrinho`;
const CALCULAR_FRETE_URL = `${EXTERNAL_SUPABASE_URL}/functions/v1/calcular-frete`;
const GERAR_TEXTO_URL = `${EXTERNAL_SUPABASE_URL}/functions/v1/gerar-texto-carrinho`;

export const OPCOES_ENVIO = ["FRETE GRÁTIS", "RETIRAR NA LOJA", "SEDEX", "PAC", "LOGGI EXPRESS", "JADLOG .COM"] as const;
const soDigitos = (v: string) => v.replace(/\D/g, "");
const mascaraCpf = (v: string) => {
  const d = soDigitos(v).slice(0, 11);
  return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
};
const mascaraCep = (v: string) => soDigitos(v).slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
type DadosTray = { nome: string; cpf: string; email: string; telefone: string; cep: string; endereco: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string };

const chaveProposta = (conversaId: string | number) => `proposta-carrinho:${conversaId}`;

export function salvarPropostaDaConversa(conversaId: string | number, propostaId: string | number) {
  try {
    localStorage.setItem(chaveProposta(conversaId), String(propostaId));
  } catch {
    /* ignora */
  }
}

function lerPropostaDaConversa(conversaId: string | number) {
  try {
    return localStorage.getItem(chaveProposta(conversaId));
  } catch {
    return null;
  }
}

type OpcaoFrete = {
  id?: string | number;
  nome?: string;
  transportadora?: string;
  valor?: number;
  prazo_minimo_dias?: number;
  prazo_maximo_dias?: number;
  gratis?: boolean;
};

type ItemCarrinho = {
  produto_id?: string | number | null;
  variant_id?: string | number | null;
  cor?: string | null;
  tamanho?: string | null;
  nome?: string;
  imagem?: string | null;
  preco_catalogo?: number | null;
  descricao: string;
  valor_unitario: string;
  quantidade: number;
};

type RespostaProposta = {
  ok?: boolean;
  proposta_id?: string | number;
  subtotal?: number | string;
  desconto?: number | string;
  frete?: number | string;
  total_cartao?: number | string;
  total_pix?: number | string;
  erro?: string;
  error?: string;
};

type ItemResolvido = {
  produto_id?: string | number | null;
  nome?: string | null;
  imagem?: string | null;
  cor?: string | null;
  tamanho?: string | null;
  quantidade?: number | null;
  preco_unitario?: number | string | null;
};

type RespostaTexto = {
  ok?: boolean;
  texto?: string;
  link_pagamento?: string | null;
  pix_copia_cola?: string | null;
  qr_code_url?: string | null;
  cashback_cartao?: number | string | null;
  cashback_pix?: number | string | null;
  avisos?: string[] | null;
  itens_resolvidos?: ItemResolvido[] | null;
  erro?: string;
  error?: string;
};

type CupomCashback = {
  id: string | number;
  code?: string | null;
  valor?: number | string | null;
  valor_minimo?: number | string | null;
  validade?: string | null;
  atinge?: boolean | null;
  falta?: number | string | null;
};

type ContextoCliente = {
  ok?: boolean;
  tray_customer_id?: string | number | null;
  nome?: string | null;
  email?: string | null;
  cep?: string | null;
  cep_origem?: string | null;
  saldo?: number | string | null;
  uso_max_pct?: number | string | null;
  valor_uso?: number | string | null;
  vence_em?: string | null;
  cupons?: CupomCashback[] | null;
};

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Formata um CEP para 00000-000; devolve o texto original se não tiver 8 dígitos. */
function formatarCep(valor: string | null | undefined) {
  const digitos = String(valor ?? "").replace(/\D/g, "");
  if (digitos.length !== 8) return String(valor ?? "");
  return `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
}

/** "2026-11-02" -> "02/11" */
function diaMes(iso: string | null | undefined) {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  return `${m[3]}/${m[2]}`;
}

function paraNumero(valor: string) {
  const limpo = String(valor ?? "")
    .replace(/[^\d,.-]/g, "")
    .replace(/\.(?=\d{3}\b)/g, "")
    .replace(",", ".");
  const n = parseFloat(limpo);
  return Number.isFinite(n) ? n : 0;
}

function itemCompleto(i: ItemCarrinho) {
  if (i.quantidade <= 0) return false;
  if (i.produto_id != null && String(i.produto_id).trim() !== "") return true;
  return i.descricao.trim().length > 0 && paraNumero(i.valor_unitario) > 0;
}

export function FormularioProposta({
  conversaId,
  telefone,
  emailInicial,
  onEnviada,
  modo = "whatsapp",
  nomeInicial,
  trayCustomerId,
}: {
  nomeInicial?: string | null;
  trayCustomerId?: string | number | null;
  conversaId?: string | number;
  telefone?: string | null;
  emailInicial?: string | null;
  onEnviada?: (propostaId: string | number) => void;
  /** "whatsapp": envia a proposta pelo bot. "texto": gera link/Pix e devolve texto pronto pra copiar. */
  modo?: "whatsapp" | "texto";
}) {
  const [email, setEmail] = useState(emailInicial ?? "");
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [frete, setFrete] = useState("");
  const [desconto, setDesconto] = useState("");
  const [cep, setCep] = useState("");
  const [cepTocado, setCepTocado] = useState(false);
  const [opcoesFrete, setOpcoesFrete] = useState<OpcaoFrete[]>([]);
  const [freteSelecionado, setFreteSelecionado] = useState<number | null>(null);
  const [calculandoFrete, setCalculandoFrete] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<RespostaProposta | null>(null);
  const [textoGerado, setTextoGerado] = useState<RespostaTexto | null>(null);
  const [contexto, setContexto] = useState<ContextoCliente | null>(null);
  const [cupomEscolhido, setCupomEscolhido] = useState<CupomCashback | null>(null);
  const [cashbackEnviado, setCashbackEnviado] = useState(0);
  const [recarregarContexto, setRecarregarContexto] = useState(0);
  const [avisoMinimo, setAvisoMinimo] = useState<string | null>(null);
  const cupomJuntadoRef = useRef<string | null>(null);

  const modoTexto = modo === "texto";
  const [envio, setEnvio] = useState("");
  const [dadosTray, setDadosTray] = useState<DadosTray>({
    nome: nomeInicial ?? "", cpf: "", email: emailInicial ?? "", telefone: telefone ?? "",
    cep: "", endereco: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "",
  });
  const setDado = (k: keyof DadosTray, v: string) => setDadosTray((d) => ({ ...d, [k]: v }));
  const dadosTrayRef = useRef(dadosTray);
  dadosTrayRef.current = dadosTray;
  const cepTrayBuscado = useRef("");
  const cepTrayAplicado = useRef("");
  useEffect(() => {
    const d = soDigitos(dadosTray.cep);
    if (d.length !== 8 || cepTrayBuscado.current === d) return;
    cepTrayBuscado.current = d;
    fetch(`https://viacep.com.br/ws/${d}/json/`)
      .then((r) => r.json())
      .then((j) => {
        if (!j || j.erro) return;
        // Resposta de um CEP que já foi trocado de novo: descarta.
        if (cepTrayBuscado.current !== d) return;
        // Primeira busca: só completa o que ficou vazio, sem apagar endereço/bairro/cidade/UF
        // que já vieram preenchidos (ex.: pela function whatsapp-dados-cliente).
        // CEP trocado depois de uma busca já aplicada: o endereço do CEP novo prevalece,
        // senão o pedido sairia com o endereço do CEP anterior.
        const cepTrocado = cepTrayAplicado.current !== "" && cepTrayAplicado.current !== d;
        cepTrayAplicado.current = d;
        setDadosTray((x) =>
          cepTrocado
            ? {
                ...x,
                endereco: j.logradouro || x.endereco,
                bairro: j.bairro || x.bairro,
                cidade: j.localidade || x.cidade,
                uf: j.uf || x.uf,
              }
            : {
                ...x,
                endereco: x.endereco || j.logradouro || "",
                bairro: x.bairro || j.bairro || "",
                cidade: x.cidade || j.localidade || "",
                uf: x.uf || j.uf || "",
              },
        );
      })
      .catch(() => {});
  }, [dadosTray.cep]);

  useEffect(() => {
    setEmail(emailInicial ?? "");
  }, [emailInicial]);

  const precoItem = (i: ItemCarrinho) =>
    i.produto_id ? i.preco_catalogo ?? 0 : paraNumero(i.valor_unitario);
  const subtotal = itens.reduce((acc, i) => acc + precoItem(i) * (i.quantidade || 0), 0);

  const clienteIdentificada = contexto?.tray_customer_id != null;
  const saldoCashback = Number(contexto?.saldo ?? 0);
  const cupons = clienteIdentificada && Array.isArray(contexto?.cupons) ? contexto!.cupons! : [];
  const mostrarCashback = clienteIdentificada && saldoCashback > 0 && cupons.length > 0;
  const cashbackSelecionado =
    !modoTexto && cupomEscolhido ? Math.max(Number(cupomEscolhido.valor ?? 0), 0) : 0;

  const descontoManual = paraNumero(desconto);
  const descontoTotal = descontoManual + cashbackSelecionado;
  const total = Math.max(subtotal + paraNumero(frete) - descontoTotal, 0);
  const itensIncompletos = itens.filter((i) => !itemCompleto(i));
  const emailPreenchido = /\S+@\S+\.\S+/.test(email.trim());
  const emailValido = email.trim() === "" || emailPreenchido;
  const semCadastroTray = !modoTexto && !(trayCustomerId ?? contexto?.tray_customer_id);
  const TRAY_OBRIGATORIOS = ["nome", "cpf", "email", "telefone", "cep", "endereco", "numero", "bairro", "cidade", "uf"] as const;
  const TRAY_ROTULO_FALTA: Record<(typeof TRAY_OBRIGATORIOS)[number], string> = {
    nome: "nome e sobrenome",
    cpf: "CPF",
    email: "e-mail",
    telefone: "celular",
    cep: "CEP",
    endereco: "endereço",
    numero: "número",
    bairro: "bairro",
    cidade: "cidade",
    uf: "UF",
  };
  const trayCampoValido = (k: keyof DadosTray, v: string): boolean => {
    if (k === "complemento") return true;
    const s = v.trim();
    if (!s) return false;
    switch (k) {
      case "cpf": return soDigitos(s).length === 11;
      case "cep": return soDigitos(s).length === 8;
      case "email": return s.includes("@");
      case "nome": return s.split(/\s+/).filter(Boolean).length >= 2;
      default: return true;
    }
  };
  /** Mensagem curta mostrada embaixo do campo inválido. */
  const trayErroCampo = (k: keyof DadosTray, v: string): string | null => {
    if (trayCampoValido(k, v)) return null;
    switch (k) {
      case "nome": return "Informe nome e sobrenome";
      case "cpf": return "CPF precisa de 11 dígitos";
      case "cep": return "CEP precisa de 8 dígitos";
      case "email": return "E-mail inválido";
      default: return "Obrigatório";
    }
  };
  const [trayTocados, setTrayTocados] = useState<Set<keyof DadosTray>>(new Set());
  const trayTocadosRef = useRef(trayTocados);
  trayTocadosRef.current = trayTocados;

  // Preenchimento automático dos dados da Tray a partir da conversa (whatsapp-dados-cliente).
  // Roda uma vez por conversa; "Buscar de novo" reaplica as mesmas regras.
  const [buscandoDadosCliente, setBuscandoDadosCliente] = useState(false);
  const [trayAutoPreenchidos, setTrayAutoPreenchidos] = useState<Set<keyof DadosTray>>(new Set());
  const dadosClienteBuscadosRef = useRef<string | null>(null);
  const buscarDadosCliente = async () => {
    if (!conversaId || buscandoDadosCliente) return;
    setBuscandoDadosCliente(true);
    try {
      const r = await invokeEdgeFunction("whatsapp-dados-cliente", { conversa_id: conversaId });
      const dados = (r?.dados ?? {}) as Partial<Record<keyof DadosTray, string | null>>;
      const atual = dadosTrayRef.current;
      const prox = { ...atual };
      const preenchidos = new Set<keyof DadosTray>();
      (Object.keys(prox) as (keyof DadosTray)[]).forEach((k) => {
        const v = dados[k];
        if (v == null || String(v).trim() === "") return;
        // Nunca sobrescreve campo que a consultora digitou ou editou.
        if (trayTocadosRef.current.has(k)) return;
        // Só preenche o que está vazio ou inválido (ex.: nome só com o primeiro nome).
        if (trayCampoValido(k, atual[k])) return;
        const bruto = String(v);
        prox[k] = k === "cpf" ? mascaraCpf(bruto) : k === "cep" ? mascaraCep(bruto) : k === "uf" ? bruto.toUpperCase() : bruto;
        if (prox[k] !== atual[k]) preenchidos.add(k);
      });
      if (preenchidos.size > 0) {
        setDadosTray(prox);
        setTrayAutoPreenchidos((s) => new Set([...s, ...preenchidos]));
      }
    } catch {
      // silencioso: a consultora segue digitando normalmente
    } finally {
      setBuscandoDadosCliente(false);
    }
  };
  useEffect(() => {
    if (!semCadastroTray || !conversaId) return;
    const chave = String(conversaId);
    if (dadosClienteBuscadosRef.current === chave) return;
    dadosClienteBuscadosRef.current = chave;
    void buscarDadosCliente();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semCadastroTray, conversaId]);

  // Campo inválido fica destacado sempre, mesmo sem ter sido tocado. Exceção: campo
  // vazio e ainda não tocado não fica vermelho logo ao abrir; ele só entra na lista de faltas.
  const trayCampoInvalido = (k: keyof DadosTray) => {
    if (!semCadastroTray || trayCampoValido(k, dadosTray[k])) return false;
    return trayTocados.has(k) || dadosTray[k].trim() !== "";
  };
  const dadosTrayFaltando = TRAY_OBRIGATORIOS.filter((k) => !trayCampoValido(k, dadosTray[k]));
  const valido =
    itens.length > 0 &&
    itensIncompletos.length === 0 &&
    emailValido &&
    (modoTexto || !!telefone) &&
    (modoTexto || envio !== "") &&
    (!semCadastroTray || dadosTrayFaltando.length === 0);
  const avisoFreteEnvio = (envio === "FRETE GRÁTIS" || envio === "RETIRAR NA LOJA") && paraNumero(frete) > 0;

  // Contexto da cliente (CEP, saldo e cupons). Recarrega quando o subtotal muda,
  // porque "atinge" e "valor_uso" dependem do valor do carrinho.
  useEffect(() => {
    let cancelado = false;
    const buscar = async () => {
      const { data, error } = await chamarRpc<ContextoCliente>("carrinho_contexto_cliente", {
        p_telefone: telefone ?? null,
        p_conversa_id: conversaId ?? null,
        p_subtotal: subtotal,
      });
      if (cancelado || error) return;
      const ctx = (Array.isArray(data) ? data[0] : data) ?? null;
      setContexto(ctx);
      if (ctx?.tray_customer_id == null) {
        setCupomEscolhido(null);
        return;
      }
      const juntado = cupomJuntadoRef.current;
      if (juntado) {
        cupomJuntadoRef.current = null;
        const novo = (ctx.cupons ?? []).find((c) => String(c.code ?? "") === juntado);
        if (novo) {
          const minimo = Number(novo.valor_minimo ?? 0);
          if (novo.atinge === false || subtotal < minimo) {
            setCupomEscolhido(null);
            setAvisoMinimo(`Pedido mínimo de ${moeda(minimo)} para usar este cupom`);
          } else {
            setCupomEscolhido(novo);
            setAvisoMinimo(null);
          }
          return;
        }
      }
      setCupomEscolhido((atual) => {
        if (!atual) return null;
        const igual = (ctx.cupons ?? []).find((c) => String(c.id) === String(atual.id));
        if (!igual || igual.atinge === false) return null;
        return igual;
      });
    };
    const timer = window.setTimeout(buscar, 400);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telefone, conversaId, subtotal, recarregarContexto]);

  // Preenche o CEP da cliente sem nunca sobrescrever o que a atendente digitou.
  useEffect(() => {
    if (cepTocado) return;
    const sugerido = contexto?.tray_customer_id != null ? formatarCep(contexto?.cep) : "";
    if (!sugerido) return;
    setCep((atual) => (atual.trim() === "" ? sugerido : atual));
  }, [contexto, cepTocado]);

  const atualizarItem = (index: number, patch: Partial<ItemCarrinho>) =>
    setItens((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  const adicionarProduto = (p: ProdutoPagamento) => {
    if (p?.produto_id == null || String(p.produto_id).trim() === "") {
      toast({
        title: "Produto sem identificador",
        description: "Não foi possível adicionar este produto.",
        variant: "destructive",
      });
      return;
    }
    const preco = precoProduto(p);
    setItens((prev) => {
      const existente = prev.findIndex((i) => String(i.produto_id) === String(p.produto_id));
      if (existente >= 0) {
        return prev.map((i, idx) => (idx === existente ? { ...i, quantidade: i.quantidade + 1 } : i));
      }
      return [
        ...prev,
        {
          produto_id: p.produto_id,
          nome: p.nome,
          imagem: p.imagem ?? null,
          preco_catalogo: preco,
          descricao: p.nome ?? "",
          valor_unitario: String(preco ?? 0),
          quantidade: 1,
        },
      ];
    });
  };

  const cepLimpo = cep.replace(/\D/g, "");
  const itensCatalogo = itens.filter((i) => i.produto_id);

  const calcularFrete = async () => {
    setCalculandoFrete(true);
    setErro("");
    setOpcoesFrete([]);
    setFreteSelecionado(null);
    try {
      const r = await fetch(CALCULAR_FRETE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cep: cepLimpo,
          itens: itensCatalogo.map((i) => ({
            product_id: i.produto_id,
            price: precoItem(i),
            quantity: i.quantidade,
          })),
        }),
      });
      const texto = await r.text();
      const json = texto ? JSON.parse(texto) : {};
      if (!r.ok || json.ok === false) throw new Error(json.erro || json.error || `HTTP ${r.status}`);
      const opcoes: OpcaoFrete[] = json.opcoes ?? [];
      setOpcoesFrete(opcoes);
      if (opcoes.length === 0) toast({ title: "Nenhuma opção de entrega para este CEP" });
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      setErro(mensagem);
      toast({ title: "Erro ao calcular frete", description: mensagem, variant: "destructive" });
    } finally {
      setCalculandoFrete(false);
    }
  };

  const enviar = async () => {
    setEnviando(true);
    setErro("");
    setResultado(null);
    try {
      if (itensIncompletos.length > 0) {
        throw new Error(
          "Há itens incompletos: cada item precisa de um produto do catálogo OU descrição e valor unitário.",
        );
      }
      const payload = {
        telefone,
        customer_email: email.trim() || undefined,
        conversa_id: conversaId,
        itens: itens.map((i) =>
          i.produto_id
            ? {
                produto_id: i.produto_id,
                ...(i.variant_id != null ? { variant_id: i.variant_id } : {}),
                quantidade: i.quantidade,
              }
            : {
                descricao: i.descricao.trim(),
                valor_unitario: paraNumero(i.valor_unitario).toFixed(2),
                quantidade: i.quantidade,
              },
        ),
        valor_frete: paraNumero(frete).toFixed(2),
        desconto: descontoTotal.toFixed(2),
      };
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sessão expirada, faça login de novo");
      const r = await fetch(PROPOR_CARRINHO_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
      });
      if (r.status === 401) throw new Error("Sessão expirada, faça login de novo");
      const texto = await r.text();
      let json: RespostaProposta = {};
      if (texto) {
        try {
          json = JSON.parse(texto) as RespostaProposta;
        } catch {
          throw new Error(`Resposta inválida (HTTP ${r.status}): ${texto}`);
        }
      }
      if (!r.ok || json.ok === false) throw new Error(json.erro || json.error || `HTTP ${r.status}`);
      setResultado(json);
      setCashbackEnviado(cashbackSelecionado);
      if (json.proposta_id != null) {
        if (conversaId != null) salvarPropostaDaConversa(conversaId, json.proposta_id);
        onEnviada?.(json.proposta_id);
        const clienteDados = semCadastroTray
          ? {
              nome: dadosTray.nome.trim(), cpf: soDigitos(dadosTray.cpf), email: dadosTray.email.trim(),
              telefone: soDigitos(dadosTray.telefone), cep: soDigitos(dadosTray.cep), endereco: dadosTray.endereco.trim(),
              numero: dadosTray.numero.trim(), complemento: dadosTray.complemento.trim(), bairro: dadosTray.bairro.trim(),
              cidade: dadosTray.cidade.trim(), uf: dadosTray.uf.trim().toUpperCase(),
            }
          : null;
        const { error: erroEnvio } = await chamarRpc("pagamentos_proposta_definir_envio", {
          p_id: json.proposta_id,
          p_envio: envio,
          p_cliente_dados: clienteDados,
        });
        if (erroEnvio) {
          toast({ title: "Forma de envio não ficou salva na proposta", description: erroEnvio.message || "Tente novamente." });
        }
        if (cupomEscolhido) {
          const { data: marcado, error: erroMarcar } = await chamarRpc<{ ok?: boolean; erro?: string }>(
            "proposta_cashback_marcar",
            {
              p_proposta_id: json.proposta_id,
              p_cupom_id: cupomEscolhido.id,
              p_por: "painel",
            },
          );
          const resposta = (Array.isArray(marcado) ? marcado[0] : marcado) ?? null;
          if (erroMarcar || resposta?.ok === false) {
            toast({
              title: "Cashback não ficou vinculado à proposta",
              description: resposta?.erro || erroMarcar?.message || "Tente vincular novamente.",
              variant: "destructive",
            });
          }
        }
      }
      toast({ title: "Proposta enviada no WhatsApp" });
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      setErro(mensagem);
      toast({ title: "Erro ao propor carrinho", description: mensagem, variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  };

  const gerarTexto = async () => {
    setEnviando(true);
    setErro("");
    setTextoGerado(null);
    try {
      if (itensIncompletos.length > 0) {
        throw new Error(
          "Há itens incompletos: cada item precisa de um produto do catálogo OU descrição e valor unitário.",
        );
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sessão expirada, faça login de novo");
      const r = await fetch(GERAR_TEXTO_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          ...(email.trim() ? { customer_email: email.trim() } : {}),
          itens: itens.map((i) =>
            i.produto_id
              ? {
                  produto_id: i.produto_id,
                  ...(i.variant_id != null ? { variant_id: i.variant_id } : {}),
                  quantidade: i.quantidade,
                }
              : {
                  descricao: i.descricao.trim(),
                  valor_unitario: paraNumero(i.valor_unitario).toFixed(2),
                  quantidade: i.quantidade,
                },
          ),
          valor_frete: paraNumero(frete).toFixed(2) || "0",
          desconto: descontoTotal.toFixed(2) || "0",
        }),
      });
      if (r.status === 401) throw new Error("Sessão expirada, faça login de novo");
      const bruto = await r.text();
      let json: RespostaTexto = {};
      if (bruto) {
        try {
          json = JSON.parse(bruto) as RespostaTexto;
        } catch {
          throw new Error(`Resposta inválida (HTTP ${r.status}): ${bruto}`);
        }
      }
      if (!r.ok || json.ok === false) throw new Error(json.erro || json.error || `HTTP ${r.status}`);
      setTextoGerado(json);
      toast({ title: "Texto do carrinho gerado" });
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      setErro(mensagem);
      toast({ title: "Erro ao gerar texto", description: mensagem, variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  };

  const limpar = () => {
    setResultado(null);
    setTextoGerado(null);
    setItens([]);
    setFrete("");
    setDesconto("");
    setOpcoesFrete([]);
    setFreteSelecionado(null);
    setCupomEscolhido(null);
    setCashbackEnviado(0);
  };

  if (textoGerado) {
    return (
      <ResultadoTexto dados={textoGerado} onNovo={limpar} />
    );
  }

  if (resultado) {
    return (
      <div className="space-y-3">
        <div className="space-y-2 rounded-md border border-success/30 bg-success/5 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-success">
            <CheckCircle2 className="h-4 w-4" />
            Proposta enviada!
          </p>
          <div className="grid gap-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{moeda(Number(resultado.subtotal ?? subtotal))}</span>
            </div>
            <div className="flex justify-between">
              <span>Frete</span>
              <span>{moeda(Number(resultado.frete ?? paraNumero(frete)))}</span>
            </div>
            <div className="flex justify-between">
              <span>Desconto</span>
              <span>-{moeda(paraNumero(desconto))}</span>
            </div>
            {cashbackEnviado > 0 && (
              <div className="flex justify-between">
                <span>Cashback</span>
                <span>-{moeda(cashbackEnviado)}</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4 border-t border-border pt-2 text-sm font-semibold text-foreground">
            <span>Total no cartão: {moeda(Number(resultado.total_cartao ?? total))}</span>
            <span className="text-success">
              Total no Pix: {moeda(Number(resultado.total_pix ?? total))}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            A cliente já recebeu as fotos dos produtos e o resumo completo no WhatsApp. Nenhuma ação a mais é
            necessária, o bot gera a cobrança automaticamente quando ela confirmar a forma de pagamento.
          </p>
        </div>
        <Button variant="outline" className="w-full" onClick={limpar}>
          Montar outra proposta
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!telefone && !modoTexto && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          Esta conversa não tem telefone identificado, não é possível enviar a proposta.
        </p>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs">Buscar produto no catálogo</Label>
        <BuscaProduto onSelecionar={adicionarProduto} />
      </div>

      <div className="space-y-2">
        {itens.length === 0 && (
          <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
            Nenhum item na proposta. Busque um produto acima ou adicione um item avulso.
          </p>
        )}
        {itens.map((item, index) => (
          <div
            key={index}
            className={`rounded-md border p-2 ${
              itemCompleto(item) ? "border-border" : "border-destructive/50 bg-destructive/5"
            }`}
          >
            {item.produto_id ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-muted">
                    {item.imagem ? (
                      <img src={item.imagem} alt={item.nome} className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{item.nome}</p>
                    <p className="text-[11px] text-muted-foreground">
                      catálogo #{String(item.produto_id)} · {moedaBR(item.preco_catalogo)}
                      {item.cor || item.tamanho
                        ? ` · ${[item.cor, item.tamanho].filter(Boolean).join(" / ")}`
                        : ""}
                    </p>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    className="w-16"
                    value={item.quantidade}
                    onChange={(e) =>
                      atualizarItem(index, { quantidade: Math.max(1, Number(e.target.value) || 1) })
                    }
                    aria-label="Quantidade"
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setItens((prev) => prev.filter((_, i) => i !== index))}
                    aria-label="Remover item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <SeletorVariante
                  produtoId={item.produto_id}
                  cor={item.cor}
                  tamanho={item.tamanho}
                  onChange={(v) => atualizarItem(index, v)}
                />
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_100px_70px_auto] items-end gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Descrição (avulso)</Label>
                  <Input
                    value={item.descricao}
                    onChange={(e) => atualizarItem(index, { descricao: e.target.value })}
                    placeholder="Taxa extra"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Valor un.</Label>
                  <Input
                    value={item.valor_unitario}
                    onChange={(e) => atualizarItem(index, { valor_unitario: e.target.value })}
                    placeholder="229.00"
                    inputMode="decimal"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Qtd</Label>
                  <Input
                    type="number"
                    min={1}
                    value={item.quantidade}
                    onChange={(e) =>
                      atualizarItem(index, { quantidade: Math.max(1, Number(e.target.value) || 1) })
                    }
                  />
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setItens((prev) => prev.filter((_, i) => i !== index))}
                  aria-label="Remover item"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {itensIncompletos.length > 0 && (
        <p role="alert" className="text-xs text-destructive">
          {itensIncompletos.length} item(ns) incompleto(s): escolha um produto do catálogo ou preencha
          descrição e valor unitário.
        </p>
      )}

      <Button
        size="sm"
        variant="ghost"
        onClick={() => setItens((prev) => [...prev, { descricao: "", valor_unitario: "", quantidade: 1 }])}
      >
        <Plus className="mr-2 h-3.5 w-3.5" />
        Adicionar item sem catálogo
      </Button>

      <div className="space-y-2 rounded-md border border-border p-3">
        <Label className="text-xs">Frete por CEP</Label>
        <div className="flex gap-2">
          <Input
            value={cep}
            onChange={(e) => {
              setCepTocado(true);
              setCep(e.target.value);
            }}
            placeholder="01310-100"
            inputMode="numeric"
          />
          <Button
            type="button"
            variant="outline"
            onClick={calcularFrete}
            disabled={calculandoFrete || cepLimpo.length !== 8 || itensCatalogo.length === 0}
          >
            {calculandoFrete ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
            <span className="ml-2">Calcular</span>
          </Button>
        </div>
        {itensCatalogo.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            Adicione ao menos um produto do catálogo para calcular o frete.
          </p>
        )}
        {!cepTocado && clienteIdentificada && contexto?.cep && contexto?.cep_origem && (
          <p className="text-[11px] text-muted-foreground">
            {contexto.cep_origem === "cadastro"
              ? "CEP do cadastro da cliente"
              : "CEP do último pedido"}
          </p>
        )}
        {opcoesFrete.map((o, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              setFreteSelecionado(i);
              setFrete(o.gratis ? "0" : String(o.valor ?? 0));
              setEnvio(o.gratis ? "FRETE GRÁTIS" : String(o.nome || o.transportadora || "").toUpperCase());
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-md border p-2 text-left ${
              freteSelecionado === i ? "border-primary bg-primary/5" : "border-border hover:bg-muted"
            }`}
          >
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{o.nome || o.transportadora}</p>
              <p className="text-[11px] text-muted-foreground">
                {o.prazo_minimo_dias != null || o.prazo_maximo_dias != null
                  ? `${o.prazo_minimo_dias ?? "?"}–${o.prazo_maximo_dias ?? "?"} dias úteis`
                  : "prazo não informado"}
              </p>
            </div>
            <span className="text-xs font-semibold text-foreground">
              {o.gratis ? "Grátis" : moedaBR(o.valor)}
            </span>
          </button>
        ))}
      </div>

      {!modoTexto && (
        <div className="space-y-1.5">
          <Label htmlFor="proposta-envio">Envio (preenchido pela opção de frete)</Label>
          <select
            id="proposta-envio"
            value={envio}
            onChange={(e) => setEnvio(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="" disabled>Selecione</option>
            {envio !== "" && !(OPCOES_ENVIO as readonly string[]).includes(envio) && (
              <option key={envio} value={envio}>{envio}</option>
            )}
            {OPCOES_ENVIO.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          {avisoFreteEnvio && (
            <p className="rounded-md border border-warning/40 bg-warning/15 p-2 text-xs text-foreground">
              Frete informado é maior que zero
            </p>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="proposta-frete">Frete (R$)</Label>
          <Input
            id="proposta-frete"
            value={frete}
            onChange={(e) => setFrete(e.target.value)}
            placeholder="15.00"
            inputMode="decimal"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proposta-desconto">Desconto (R$)</Label>
          <Input
            id="proposta-desconto"
            value={desconto}
            onChange={(e) => setDesconto(e.target.value)}
            placeholder="0.00"
            inputMode="decimal"
          />
        </div>
      </div>

      {mostrarCashback && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">Cashback da cliente</span>
            <span className="text-xs text-muted-foreground">
              Saldo {moeda(saldoCashback)}
              {contexto?.vence_em ? ` · vence em ${diaMes(contexto.vence_em)}` : ""}
            </span>
          </div>

          <div className="space-y-2">
            {cupons.map((c) => {
              const valorCupom = Number(c.valor ?? 0);
              const minimo = Number(c.valor_minimo ?? 0);
              const atinge = c.atinge !== false;
              const escolhido = cupomEscolhido != null && String(cupomEscolhido.id) === String(c.id);
              return (
                <div
                  key={String(c.id)}
                  className={`flex items-center justify-between gap-2 rounded-md border p-2 ${
                    escolhido ? "border-primary bg-primary/5" : "border-border"
                  } ${atinge ? "" : "opacity-60"}`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">
                      {moeda(valorCupom)} · {c.code ?? "-"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {minimo > 0 ? `vale em compras a partir de ${moeda(minimo)}` : "sem valor mínimo"}
                    </p>
                    {!atinge && (
                      <p className="text-[11px] text-destructive">
                        faltam {moeda(Number(c.falta ?? 0))} no carrinho
                      </p>
                    )}
                  </div>
                  {!modoTexto && (
                    <Button
                      type="button"
                      size="sm"
                      variant={escolhido ? "default" : "outline"}
                      className="h-7 shrink-0 px-2 text-[11px]"
                      disabled={!atinge}
                      onClick={() => setCupomEscolhido(escolhido ? null : c)}
                    >
                      {escolhido ? "Usando" : "Usar"}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {avisoMinimo && <p className="text-[11px] text-destructive">{avisoMinimo}</p>}
          {cupons.length >= 2 && (
            <JuntarCupons
              customer={contexto?.tray_customer_id}
              compacto
              onJuntado={(r) => {
                setAvisoMinimo(null);
                cupomJuntadoRef.current = r.code ?? null;
                setRecarregarContexto((n) => n + 1);
              }}
            />
          )}


          <p className="text-[11px] text-muted-foreground">
            {modoTexto
              ? "Para usar o cashback, envie a proposta pelo WhatsApp."
              : "O cashback só é baixado quando o pagamento entrar. Se a cliente usar esse cupom no site antes de pagar, o desconto fica por nossa conta."}
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="proposta-email">
          E-mail da cliente (opcional)
        </Label>
        <Input
          id="proposta-email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="cliente@email.com"
          type="email"
          aria-invalid={!emailValido || undefined}
          className={!emailValido ? "border-destructive" : undefined}
        />
        {!emailValido && (
          <p className="text-xs text-destructive">
            E-mail inválido.
          </p>
        )}
      </div>

      <div className="space-y-1 rounded-md border border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Subtotal</span>
          <span>{moeda(subtotal)}</span>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Frete</span>
          <span>{moeda(paraNumero(frete))}</span>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Desconto</span>
          <span>-{moeda(descontoManual)}</span>
        </div>
        {cashbackSelecionado > 0 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Cashback</span>
            <span>-{moeda(cashbackSelecionado)}</span>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-border pt-1 text-sm font-semibold text-foreground">
          <span>Total</span>
          <span>{moeda(total)}</span>
        </div>
      </div>

      {semCadastroTray && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">Dados para o pedido na Tray</p>
          {buscandoDadosCliente && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Buscando dados na conversa...
            </p>
          )}
          {!buscandoDadosCliente && trayAutoPreenchidos.size > 0 && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Preenchido com os dados da conversa. Confira antes de enviar.
              </p>
              <button
                type="button"
                onClick={() => void buscarDadosCliente()}
                className="shrink-0 text-xs font-medium text-primary underline-offset-2 hover:underline"
              >
                Buscar de novo
              </button>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ["nome", "Nome completo"], ["cpf", "CPF"], ["email", "E-mail"], ["telefone", "Celular"], ["cep", "CEP"],
              ["endereco", "Endereço"], ["numero", "Número"], ["complemento", "Complemento"], ["bairro", "Bairro"],
              ["cidade", "Cidade"], ["uf", "UF"],
            ] as [keyof DadosTray, string][]).map(([k, rotulo]) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`tray-${k}`} className="text-xs">{rotulo}</Label>
                <Input
                  id={`tray-${k}`}
                  value={dadosTray[k]}
                  inputMode={k === "cpf" || k === "cep" || k === "telefone" ? "numeric" : undefined}
                  placeholder={k === "cpf" ? "000.000.000-00" : k === "cep" ? "00000-000" : undefined}
                  maxLength={k === "uf" ? 2 : undefined}
                  aria-invalid={trayCampoInvalido(k) || undefined}
                  aria-describedby={trayCampoInvalido(k) ? `tray-${k}-erro` : undefined}
                  className={[
                    trayCampoInvalido(k) ? "border-destructive focus-visible:ring-destructive" : "",
                    trayAutoPreenchidos.has(k) ? "bg-amber-50" : "",
                  ].filter(Boolean).join(" ") || undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTrayTocados((t) => (t.has(k) ? t : new Set(t).add(k)));
                    setTrayAutoPreenchidos((s) => {
                      if (!s.has(k)) return s;
                      const n = new Set(s);
                      n.delete(k);
                      return n;
                    });
                    setDado(k, k === "cpf" ? mascaraCpf(v) : k === "cep" ? mascaraCep(v) : k === "uf" ? v.toUpperCase() : v);
                  }}
                />
                {trayCampoInvalido(k) && (
                  <p id={`tray-${k}-erro`} className="text-xs text-destructive">
                    {trayErroCampo(k, dadosTray[k])}
                  </p>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Obrigatório para o cadastro e a nota fiscal, mesmo na retirada na loja.
          </p>
          {dadosTrayFaltando.length > 0 && (
            <p className="text-xs font-medium text-destructive">
              Falta para o cadastro e a nota fiscal: {dadosTrayFaltando.map((k) => TRAY_ROTULO_FALTA[k]).join(", ")}
            </p>
          )}
        </div>
      )}

      {!modoTexto && envio === "" && (
        <p className="text-xs text-muted-foreground">Escolha a forma de envio</p>
      )}

      <Button
        onClick={modoTexto ? gerarTexto : enviar}
        disabled={!valido || enviando}
        className="w-full"
      >
        {enviando ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <ShoppingCart className="mr-2 h-4 w-4" />
        )}
        {modoTexto ? "Gerar texto do carrinho" : "Enviar proposta no WhatsApp"}
      </Button>
      {modoTexto && total > 2000 && (
        <p role="alert" className="text-xs text-warning">
          Links gerados pelo painel têm limite de R$ 2.000,00. O texto sai sem o link de cartão.
        </p>
      )}

      {erro && (
        <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <p className="break-words text-xs text-destructive">{erro}</p>
        </div>
      )}
    </div>
  );
}

/** Resultado do modo "copiar texto": texto pronto, link, Pix e QR code. */
export function ResultadoTexto({ dados, onNovo }: { dados: RespostaTexto; onNovo: () => void }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const avisos = Array.isArray(dados.avisos) ? dados.avisos.filter(Boolean) : [];

  const copiar = async (valor: string, rotulo: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(rotulo);
      window.setTimeout(() => setCopiado(null), 2000);
      toast({ title: `${rotulo} copiado` });
    } catch {
      toast({ title: "Não foi possível copiar", variant: "destructive" });
    }
  };

  const copiarImagem = async (url: string, rotulo = "Imagem") => {
    try {
      const blob = await (await fetch(url)).blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      toast({ title: `${rotulo} copiada` });
    } catch {
      toast({
        title: "Não foi possível copiar a imagem",
        description: "Abrindo em nova aba para salvar/copiar manualmente.",
        variant: "destructive",
      });
      window.open(url, "_blank");
    }
  };

  const itens = Array.isArray(dados.itens_resolvidos) ? dados.itens_resolvidos.filter((i) => i?.imagem) : [];

  return (
    <div className="space-y-3">
      {avisos.map((aviso, i) => (
        <div key={i} role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3">
          <p className="flex items-start gap-2 break-words text-xs text-warning">
            <AlertTriangle className="h-3.5 w-3.5" />
            {aviso}
          </p>
        </div>
      ))}

      <div className="space-y-2">
        <Label className="text-xs">Texto pronto para enviar</Label>
        <Textarea readOnly value={dados.texto ?? ""} rows={14} className="text-xs" />
        <Button className="w-full" onClick={() => copiar(dados.texto ?? "", "Texto")}>
          {copiado === "Texto" ? (
            <CheckCircle2 className="mr-2 h-4 w-4" />
          ) : (
            <Copy className="mr-2 h-4 w-4" />
          )}
          Copiar texto completo
        </Button>
      </div>

      {itens.length > 0 && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <Label className="text-xs">Imagens dos produtos</Label>
          <p className="text-[11px] text-muted-foreground">
            Copie cada foto e cole no app de destino; depois cole o texto acima.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {itens.map((item, idx) => (
              <div key={idx} className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-2">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded bg-muted">
                  {item.imagem ? (
                    <img
                      src={item.imagem}
                      alt={item.nome ?? `Produto ${idx + 1}`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{item.nome ?? `Produto ${idx + 1}`}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {[item.cor, item.tamanho].filter(Boolean).join(" / ")}
                    {item.quantidade != null ? ` · Qtd ${item.quantidade}` : ""}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-1 h-7 text-[11px]"
                    onClick={() => copiarImagem(item.imagem!, item.nome ?? "Imagem")}
                  >
                    <Copy className="mr-1.5 h-3 w-3" />
                    Copiar imagem
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(dados.cashback_cartao != null || dados.cashback_pix != null) && (
        <div className="flex flex-wrap gap-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <span>Cashback cartão: {moeda(Number(dados.cashback_cartao ?? 0))}</span>
          <span className="text-success">Cashback Pix: {moeda(Number(dados.cashback_pix ?? 0))}</span>
        </div>
      )}

      {dados.link_pagamento && (
        <div className="space-y-1.5">
          <Label className="text-xs">Link de pagamento</Label>
          <div className="flex gap-2">
            <Input readOnly value={dados.link_pagamento} className="text-xs" />
            <Button variant="outline" size="icon" onClick={() => copiar(dados.link_pagamento!, "Link")}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {dados.pix_copia_cola && (
        <div className="space-y-1.5">
          <Label className="text-xs">Pix copia e cola</Label>
          <Textarea readOnly value={dados.pix_copia_cola} rows={3} className="text-[11px]" />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => copiar(dados.pix_copia_cola!, "Código Pix")}
          >
            <Copy className="mr-2 h-4 w-4" />
            Copiar código Pix
          </Button>
        </div>
      )}

      {dados.qr_code_url && (
        <div className="space-y-2">
          <Label className="text-xs">QR code do Pix</Label>
          <img
            src={dados.qr_code_url}
            alt="QR code do Pix"
            className="mx-auto h-44 w-44 rounded-md border border-border bg-background object-contain p-2"
          />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => copiarImagem(dados.qr_code_url!)}>
              <Copy className="mr-2 h-4 w-4" />
              Copiar imagem
            </Button>
            <Button variant="outline" className="flex-1" asChild>
              <a href={dados.qr_code_url} download="qrcode-pix.png" target="_blank" rel="noreferrer">
                <Download className="mr-2 h-4 w-4" />
                Baixar QR code
              </a>
            </Button>
          </div>
        </div>
      )}

      <Button variant="ghost" className="w-full" onClick={onNovo}>
        Montar outro carrinho
      </Button>
    </div>
  );
}

export function ProporCarrinhoDialog({
  open,
  onOpenChange,
  conversaId,
  telefone,
  emailCliente,
  nomeCliente,
  onEnviada,
  trayCustomerId,
}: {
  trayCustomerId?: string | number | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  conversaId?: string | number;
  telefone?: string | null;
  emailCliente?: string | null;
  nomeCliente?: string | null;
  onEnviada?: (propostaId: string | number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="font-whatsapp max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Propor carrinho</DialogTitle>
          <DialogDescription>
            {nomeCliente
              ? `Monte o carrinho para ${nomeCliente}.`
              : "Monte o carrinho da cliente."}{" "}
            Envie direto no WhatsApp, a cobrança só é gerada quando ela confirmar.
          </DialogDescription>
        </DialogHeader>
        <p className="mb-3 text-xs text-muted-foreground">
          A cliente recebe o resumo no WhatsApp e a cobrança só é gerada quando ela confirmar.
        </p>
        <FormularioProposta
          conversaId={conversaId}
          telefone={telefone}
          emailInicial={emailCliente}
          nomeInicial={nomeCliente}
          trayCustomerId={trayCustomerId}
          onEnviada={onEnviada}
        />
      </DialogContent>
    </Dialog>
  );
}


type Proposta = {
  id?: string | number;
  status?: string | null;
  total_cartao?: number | string | null;
  total_pix?: number | string | null;
  forma_pagamento?: string | null;
};

/** Card de acompanhamento da última proposta enviada nesta conversa. */
export function PropostaDaConversa({
  conversaId,
  propostaId,
  telefone,
}: {
  conversaId: string | number;
  propostaId?: string | number | null;
  telefone?: string | null;
}) {
  const id = propostaId ?? lerPropostaDaConversa(conversaId);
  const queryClient = useQueryClient();
  const [gerando, setGerando] = useState<"cartao" | "pix" | null>(null);
  const [confirmar, setConfirmar] = useState<"cartao" | "pix" | null>(null);
  const [linkCobranca, setLinkCobranca] = useState<string | null>(null);

  useEffect(() => {
    setLinkCobranca(null);
  }, [conversaId]);

  const { data: proposta } = useQuery({
    queryKey: ["proposta-carrinho", String(id ?? "")],
    enabled: !!id,
    refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await chamarRpc("pagamentos_buscar_proposta" as any, { p_id: id });
      if (error) throw error;
      const item = Array.isArray(data) ? data[0] : data;
      return (item ?? null) as Proposta | null;
    },
  });

  if (!id || !proposta) return null;

  const status = String(proposta.status ?? "");
  const aguardando = status === "aguardando_confirmacao";
  const confirmado = status.startsWith("confirmado");
  const forma = String(proposta.forma_pagamento ?? "").toLowerCase();

  const rotulo = aguardando
    ? "Proposta enviada: aguardando confirmação"
    : confirmado
      ? forma.includes("pix")
        ? "Confirmado: Pix gerado"
        : "Confirmado: Link de pagamento gerado"
      : `Proposta: ${status || "sem status"}`;

  const valorDe = (f: "cartao" | "pix") =>
    moeda(Number((f === "pix" ? proposta.total_pix : proposta.total_cartao) ?? 0));

  const recarregar = () => {
    queryClient.invalidateQueries({ queryKey: ["proposta-carrinho", String(id)] });
    queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens"] });
  };

  async function gerar(formaPagamento: "cartao" | "pix") {
    setGerando(formaPagamento);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sessão expirada, faça login de novo");
      const resp = await fetch(`${EXTERNAL_SUPABASE_URL}/functions/v1/confirmar-proposta-carrinho`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ proposta_id: id, forma_pagamento: formaPagamento, telefone }),
      });
      if (resp.status === 401) throw new Error("Sessão expirada, faça login de novo");
      const texto = await resp.text();
      let corpo: any = null;
      try {
        corpo = texto ? JSON.parse(texto) : null;
      } catch {
        corpo = { erro: texto };
      }
      const msgErro = corpo?.error ?? corpo?.erro ?? corpo?.message;
      if (!resp.ok || corpo?.ok === false) {
        if (String(msgErro ?? "").toLowerCase().includes("ja processada") ||
            String(msgErro ?? "").toLowerCase().includes("já processada")) {
          toast({ title: msgErro, variant: "destructive" });
          recarregar();
          return;
        }
        throw new Error(msgErro || "Não foi possível gerar a cobrança.");
      }
      const enviado = corpo?.enviado === true;
      const motivo = corpo?.motivo ?? null;
      if (formaPagamento === "cartao") {
        setLinkCobranca(typeof corpo?.link_pagamento === "string" && corpo.link_pagamento ? corpo.link_pagamento : null);
      }
      if (enviado) {
        toast({
          title: formaPagamento === "pix" ? "Pix enviado" : "Link de pagamento enviado",
        });
      } else {
        toast({
          title: "Cobrança gerada, mas não foi enviada",
          description: motivo || "A cobrança foi criada, mas a mensagem não chegou na cliente.",
          variant: "destructive",
        });
      }
      recarregar();
    } catch (e: any) {
      toast({ title: e?.message || "Não foi possível gerar a cobrança.", variant: "destructive" });
    } finally {
      setGerando(null);
    }
  }

  async function copiarLink() {
    if (!linkCobranca) return;
    try {
      await navigator.clipboard.writeText(linkCobranca);
      toast({ title: "Link copiado" });
    } catch {
      toast({ title: "Não foi possível copiar o link.", variant: "destructive" });
    }
  }

  return (
    <>
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs ${
        confirmado ? "bg-success/5 text-success" : "bg-muted/40 text-muted-foreground"
      }`}
    >
      <span className="flex items-center gap-2 font-medium">
        {confirmado ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
        {rotulo}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-[11px]">
        <span>
          Cartão {moeda(Number(proposta.total_cartao ?? 0))} · Pix {moeda(Number(proposta.total_pix ?? 0))}
        </span>
        {aguardando && (
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              disabled={gerando !== null}
              onClick={() => setConfirmar("cartao")}
            >
              {gerando === "cartao" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Gerar link (cartão)
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              disabled={gerando !== null}
              onClick={() => setConfirmar("pix")}
            >
              {gerando === "pix" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Gerar Pix
            </Button>
          </>
        )}
      </span>

      <AlertDialog open={confirmar !== null} onOpenChange={(v) => !v && setConfirmar(null)}>
        <AlertDialogContent className="font-whatsapp">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar cobrança</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar === "pix"
                ? `Gerar Pix de ${valorDe("pix")} e enviar para a cliente?`
                : `Gerar link de pagamento no cartão de ${valorDe("cartao")} e enviar para a cliente?`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const f = confirmar;
                setConfirmar(null);
                if (f) gerar(f);
              }}
            >
              Gerar e enviar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>

    {linkCobranca && (
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-4 py-2 text-xs">
        <span className="text-muted-foreground">Link gerado (envie manualmente):</span>
        <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-[11px]">
          {linkCobranca}
        </code>
        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={copiarLink}>
          Copiar link
        </Button>
      </div>
    )}
    </>
  );
}

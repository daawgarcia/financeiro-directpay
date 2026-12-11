import { buscarDocumentos } from "@/lib/documentos";
import { autorizarIntegracao } from "@/lib/integracao/auth";

export async function GET(req: Request) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (q.trim().length < 3) return Response.json({ mensagem: "Informe ao menos 3 caracteres." }, { status: 400 });
  return Response.json({ documentos: await buscarDocumentos(q) });
}

// Casos de teste (modo simulacao). Tudo leva "TESTE" no nome e na caixa.
// Rodar de novo apaga os casos anteriores e recria. Para so apagar: APAGAR=1.
import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();

function cpf(seed) {
  const d = String(100000000 + ((seed * 7919) % 899999999)).split("").map(Number);
  for (const n of [9, 10]) {
    const s = d.reduce((a, v, i) => a + v * (n + 1 - i), 0);
    d.push(((s * 10) % 11) % 10);
  }
  return d.join("");
}
function cnpj(seed) {
  const d = (String(10000000 + ((seed * 104729) % 89999999)) + "0001").split("").map(Number);
  for (const w of [[5,4,3,2,9,8,7,6,5,4,3,2],[6,5,4,3,2,9,8,7,6,5,4,3,2]]) {
    const r = d.reduce((a, v, i) => a + v * w[i], 0) % 11;
    d.push(r < 2 ? 0 : 11 - r);
  }
  return d.join("");
}
const dia = 864e5;
const agora = Date.now();
const ate = (dias) => new Date(agora + dias * dia);
const nf = (n) => ({ nfNumero: String(n), nfSerie: "1", nfChave: "MOCK" + String(n).padStart(40, "0"), nfStatus: "AUTORIZADA", nfMensagem: "Simulacao (PROTHEUS_MODE=mock)", protheusPedido: "P" + n, protheusLoja: "01" });
const pix = (id, valor) => `00020126MOCK-PIX-TESTE${id}-VALOR-${valor.toFixed(2)}5204000053039865802BR6304TEST`;
const linha = "10490.00000 00000.000000 00000.000000 0 00000000000000";

await p.venda.deleteMany({ where: { numeroCaixa: { startsWith: "TESTE" } } });
await p.notaAvulsa.deleteMany({ where: { nome: { startsWith: "TESTE" } } });
if (process.env.APAGAR) { console.log("Casos de teste apagados."); await p.$disconnect(); process.exit(0); }

const admin = await p.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
if (!admin) throw new Error("Nenhum usuario ADMIN encontrado.");
const by = admin.id;

const end = { cep: "01310100", logradouro: "Avenida Paulista", numero: "1000", bairro: "Bela Vista", cidade: "Sao Paulo", uf: "SP", codigoMunicipio: "3550308" };
const crm = { origem: "CRM", vendedorExterno: "teste.vendedor", vendedorExternoNome: "Vendedor Teste" };
const dentA = { dentistaNome: "TESTE Dra. Ana Lima", dentistaCro: "SP-12345", dentistaDocumento: cpf(11) };
const dentB = { dentistaNome: "TESTE Clinica Sorriso Ltda", dentistaCro: "SP-54321", dentistaDocumento: cnpj(12) };

const vendas = [
  { caixa: "TESTE-01", d: dentA, pac: "TESTE Paciente Bruno (aguardando financeiro)", v: 1890, forma: "PIX", parc: 1, status: "PRE_VENDA", extra: { ...crm } },
  { caixa: "TESTE-02", d: dentA, pac: "TESTE Paciente Carla (cartao Rede 10x)", v: 4200, forma: "CARTAO", parc: 10, status: "LINK_GERADO", extra: { ...crm, operadoraCartao: "REDE", linkPagamento: "https://pagamento.teste/rede/TESTE-02" } },
  { caixa: "TESTE-03", d: dentB, pac: "TESTE Paciente Diego (cartao Saude Service 18x)", v: 7800, forma: "CARTAO", parc: 18, status: "LINK_GERADO", extra: { ...crm, operadoraCartao: "SAUDE_SERVICE", linkPagamento: "https://pagamento.teste/saude-service/TESTE-03" } },
  { caixa: "TESTE-04", d: dentB, pac: "TESTE Paciente Elisa (Pix enviado)", v: 2350, forma: "PIX", parc: 1, status: "LINK_GERADO", pix: true, extra: { ...crm } },
  { caixa: "TESTE-05", d: dentA, pac: "TESTE Paciente Fabio (pago, falta faturar)", v: 3100, forma: "PIX", parc: 1, status: "PAGO", extra: { ...crm, pagoEm: ate(-1), valorPago: 3100 } },
  { caixa: "TESTE-06", d: dentA, pac: "TESTE Paciente Gabriela (faturado)", v: 5600, forma: "CARTAO", parc: 6, status: "FATURADO", extra: { ...crm, operadoraCartao: "REDE", linkPagamento: "https://pagamento.teste/rede/TESTE-06", pagoEm: ate(-3), valorPago: 5600, faturadoEm: ate(-3), ...nf(910006) } },
  { caixa: "TESTE-07", d: dentB, pac: "TESTE Paciente Hugo (faturado, lancado no app)", v: 2990, forma: "PIX", parc: 1, status: "FATURADO", extra: { pagoEm: ate(-5), valorPago: 2990, faturadoEm: ate(-5), ...nf(910007) } },
  { caixa: "TESTE-08", d: dentB, pac: "TESTE Paciente Iris (erro no faturamento)", v: 6400, forma: "CARTAO", parc: 15, status: "ERRO_FATURAMENTO", extra: { operadoraCartao: "SAUDE_SERVICE", pagoEm: ate(-2), valorPago: 6400, nfMensagem: "Simulacao: Protheus recusou o CEP do paciente" } },
  { caixa: "TESTE-09", d: dentA, pac: "TESTE Paciente Joao (cancelado)", v: 1500, forma: "PIX", parc: 1, status: "CANCELADO", extra: { ...crm } },
];
let i = 0;
for (const c of vendas) {
  i++;
  const venda = await p.venda.create({
    data: {
      numeroCaixa: c.caixa, ...c.d, pacienteNome: c.pac, pacienteCpf: cpf(100 + i), pacienteEmail: `teste${i}@exemplo.com`, pacienteTelefone: "11900000000",
      ...end, valor: c.v, formaPagamento: c.forma, parcelasMax: c.parc, status: c.status, createdById: by,
      observacoes: "Caso de teste (simulacao)", createdAt: ate(-(10 - i)),
      ...(c.pix ? { pixCopiaECola: pix(i, c.v), pagamentoIdExterno: `TESTE${i}PIX`.padEnd(26, "0"), pagamentoExpiraEm: ate(1) } : {}),
      ...c.extra,
    },
  });
  await p.eventoVenda.create({ data: { vendaId: venda.id, tipo: "TESTE", mensagem: "Caso de teste criado automaticamente", userId: by } });
}

const notas = [
  { nome: "TESTE Laboratorio Alfa Ltda (boleto 30/60/90, faturada)", pj: true, forma: "PROTHEUS", cond: "BOL3X", status: "FATURADO", itens: [["Alinhadores", 3, 1500], ["Contencao", 1, 600]], extra: { ...nf(920001), faturadoEm: ate(-2) }, boletos: 3 },
  { nome: "TESTE Maria Souza (Pix, NF depois do pagamento)", pj: false, forma: "PIX", status: "RASCUNHO", itens: [["Tratamento", 1, 2400]], extra: { emitirQuando: "PAGAMENTO" }, pix: true },
  { nome: "TESTE Odonto Beta Ltda (cartao Rede 10x, NF na hora)", pj: true, forma: "CARTAO", parc: 10, status: "FATURADO", itens: [["Alinhadores", 2, 2750]], extra: { emitirQuando: "AGORA", operadoraCartao: "REDE", linkPagamento: "https://pagamento.teste/rede/NOTA-03", cobrancaGeradaEm: ate(-1), ...nf(920003), faturadoEm: ate(-1) } },
  { nome: "TESTE Pedro Alves (boleto a vista, pronta para emitir)", pj: false, forma: "PROTHEUS", cond: "BOL30", status: "RASCUNHO", itens: [["Contencao", 1, 890]], extra: {} },
  { nome: "TESTE Clinica Gama (cartao Saude Service 15x, sem cobranca)", pj: true, forma: "CARTAO", parc: 15, status: "RASCUNHO", itens: [["Tratamento completo", 1, 9600]], extra: { emitirQuando: "PAGAMENTO", operadoraCartao: "SAUDE_SERVICE" } },
];
let j = 0;
for (const n of notas) {
  j++;
  const total = n.itens.reduce((s, [, q, v]) => s + q * v, 0);
  const boletos = n.boletos
    ? Array.from({ length: n.boletos }, (_, k) => ({ parcela: String(k + 1), vencimento: ate(30 * (k + 1) - 2).toISOString().slice(0, 10), valor: Math.round((total / n.boletos) * 100) / 100, nossoNumero: `MOCK92000${k + 1}`, linhaDigitavel: linha, situacao: "AGUARDANDO_REGISTRO" }))
    : undefined;
  await p.notaAvulsa.create({
    data: {
      operacao: "VENDA", status: n.status, tipoPessoa: n.pj ? "J" : "F", documento: n.pj ? cnpj(200 + j) : cpf(200 + j), nome: n.nome,
      email: `nota${j}@exemplo.com`, telefone: "11900000000", ...end, condicaoPagamento: n.cond ?? null, valorTotal: total,
      formaCobranca: n.forma, parcelasMax: n.parc ?? 1, observacoes: "Caso de teste (simulacao)", createdById: by, createdAt: ate(-(6 - j)),
      ...(n.pix ? { pixCopiaECola: pix(50 + j, total), pagamentoIdExterno: `TESTENOTA${j}PIX`.padEnd(26, "0"), pagamentoExpiraEm: ate(1), cobrancaGeradaEm: ate(0) } : {}),
      ...(boletos ? { boletos } : {}),
      ...n.extra,
      itens: { create: n.itens.map(([produto, quantidade, valorUnitario], k) => ({ ordem: k + 1, produto, quantidade, valorUnitario })) },
      eventos: { create: { tipo: "TESTE", mensagem: "Caso de teste criado automaticamente", userId: by } },
    },
  });
}
console.log(`Casos de teste criados: ${vendas.length} vendas e ${notas.length} notas.`);
await p.$disconnect();

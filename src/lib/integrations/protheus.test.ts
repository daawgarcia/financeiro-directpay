import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

test("Protheus: token OAuth2, faturamento e erro com detalhes", async () => {
  const chamadas: string[] = [];
  const server = createServer((req, res) => {
    chamadas.push(`${req.method} ${req.url}`);
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url?.startsWith("/api/oauth2/v1/token")) {
        res.end(JSON.stringify({ access_token: "tk", expires_in: 3600 }));
      } else if (req.headers.authorization !== "Bearer tk") {
        res.statusCode = 401;
        res.end("{}");
      } else if (req.method === "POST") {
        const p = JSON.parse(body);
        if (p.cliente.codigoMunicipio !== "50308") {
          res.statusCode = 400;
          return res.end(JSON.stringify({ mensagem: "Dados invalidos", detalhes: [{ campo: "codigoMunicipio", mensagem: "invalido" }] }));
        }
        res.end(JSON.stringify({ status: "AUTORIZADA", pedido: "1", notaFiscal: { numero: "10", serie: "1" } }));
      } else {
        res.statusCode = 400;
        res.end(JSON.stringify({ mensagem: "Dados invalidos", detalhes: [{ campo: "cpf", mensagem: "obrigatorio" }] }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as AddressInfo).port;
  Object.assign(process.env, { PROTHEUS_MODE: "api", PROTHEUS_BASE_URL: `http://127.0.0.1:${port}/rest`.replace("/rest", ""), PROTHEUS_USER: "u", PROTHEUS_PASSWORD: "p" });
  const { faturarNoProtheus, consultarFaturamento } = await import("./protheus");

  const r = await faturarNoProtheus({
    idExterno: "abc", origem: "AVULSA", operacao: "VENDA",
    cliente: { tipoPessoa: "F", documento: "52998224725", nome: "Maria", cep: "01310100", logradouro: "Av", numero: "1", bairro: "B", cidade: "SP", uf: "SP", codigoMunicipio: "3550308" },
    itens: [{ produto: "P1", quantidade: 2, valorUnitario: 5 }],
  });
  assert.equal(r.status, "AUTORIZADA");
  assert.ok(chamadas.some((c) => c.startsWith("POST /ea/v1/directpay/faturamentos")));
  await assert.rejects(consultarFaturamento("abc"), /cpf: obrigatorio/);
  server.close();
});

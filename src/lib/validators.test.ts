import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidCpf, parseValor, pendenciasNf } from "./validators";
import { podeIr } from "./status";

test("valida CPF", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCpf("529.982.247-24"), false);
});

test("converte valor em reais", () => {
  assert.equal(parseValor("1.234,56"), 1234.56);
  assert.equal(parseValor("1234.56"), 1234.56);
  assert.ok(Number.isNaN(parseValor("")));
});

test("lista pendencias da NF", () => {
  const faltando = pendenciasNf({ pacienteCpf: "52998224725", cep: "01310100", logradouro: "Av Paulista", numero: "1000", bairro: "Bela Vista", cidade: "Sao Paulo", uf: "SP", codigoMunicipio: "3550308" });
  assert.deepEqual(faltando, []);
  assert.ok(pendenciasNf({}).includes("CPF valido"));
});

test("fluxo de status", () => {
  assert.equal(podeIr("PRE_VENDA", "LINK_GERADO"), true);
  assert.equal(podeIr("PRE_VENDA", "FATURADO"), false);
  assert.equal(podeIr("FATURADO", "CANCELADO"), false);
});

import { isValidCnpj } from "./validators";
test("valida CNPJ", () => {
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCnpj("11.222.333/0001-80"), false);
});
